import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import { InvalidEventError } from '../../shared/invalid-event.error.js';
import { sleep } from '../../shared/sleep.js';
import {
  consumeMessages,
  fakeConfig,
  startKafka,
  type KafkaFixture,
} from '../../test/containers.js';
import { createdEventPayload } from '../../test/events.js';
import { DeadLetterPublisher } from './dead-letter.publisher.js';
import { KafkaEventPublisher } from './kafka-event-publisher.js';
import { KafkaSubscriber } from './kafka-subscriber.js';
import type { ConsumedMessage } from './message-processor.js';

const WAIT_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 200;

async function waitUntil(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error('Condition not met in time');
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

describe('Kafka adapters (Kafka)', () => {
  let kafka: KafkaFixture;
  let publisher: KafkaEventPublisher;

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    kafka = await startKafka();
    publisher = new KafkaEventPublisher(kafka.kafka);
  });

  afterAll(async () => {
    await publisher.onModuleDestroy();
    await kafka.container.stop();
    jest.restoreAllMocks();
  });

  it('publishes an event keyed by transaction id', async () => {
    const key = crypto.randomUUID();
    const payload = createdEventPayload({ transactionExternalId: key });

    await publisher.publish({ topic: TOPICS.TRANSACTION_CREATED, key, payload });

    const messages = await consumeMessages(kafka.kafka, TOPICS.TRANSACTION_CREATED, 1);
    expect(messages).toContainEqual(
      expect.objectContaining({
        key,
        value: JSON.stringify(payload),
      }),
    );
  });

  describe('consumer error policy', () => {
    const POISON_KEY = `poison-${crypto.randomUUID()}`;
    const TRANSIENT_KEY = `transient-${crypto.randomUUID()}`;
    const TRANSIENT_FAILURES = 2;

    let subscriber: KafkaSubscriber;
    let deadLetters: DeadLetterPublisher;
    const processed: string[] = [];
    let transientAttempts = 0;

    /** Poison messages break the contract; the transient one fails like a database outage. */
    function handler(message: ConsumedMessage): Promise<void> {
      if (message.key === POISON_KEY) {
        return Promise.reject(new InvalidEventError('Message value is not valid JSON'));
      }
      if (message.key === TRANSIENT_KEY && transientAttempts++ < TRANSIENT_FAILURES) {
        return Promise.reject(new Error('database is down'));
      }
      processed.push(message.key ?? '');
      return Promise.resolve();
    }

    beforeAll(async () => {
      deadLetters = new DeadLetterPublisher(kafka.kafka);
      subscriber = new KafkaSubscriber(
        kafka.kafka,
        fakeConfig({ KAFKA_GROUP_ID: `integration-${crypto.randomUUID()}` }),
        deadLetters,
      );

      const producer = kafka.kafka.producer();
      await producer.connect();
      await producer.send({
        topic: TOPICS.TRANSACTION_EVALUATED,
        messages: [
          { key: POISON_KEY, value: '{not json' },
          { key: TRANSIENT_KEY, value: '{"decision":"approved"}' },
        ],
      });
      await producer.disconnect();

      subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, handler);
      await waitUntil(() => processed.includes(TRANSIENT_KEY));
    });

    afterAll(async () => {
      await subscriber.onModuleDestroy();
      await deadLetters.onModuleDestroy();
    });

    it('moves a poison message, untouched, to the DLQ with the failure context', async () => {
      const dead = await consumeMessages(kafka.kafka, TOPICS.TRANSACTION_EVALUATED_DLQ, 1);

      expect(dead).toEqual([
        {
          key: POISON_KEY,
          value: '{not json',
          headers: expect.objectContaining({
            'x-original-topic': TOPICS.TRANSACTION_EVALUATED,
            'x-original-partition': '0',
            'x-error-type': 'InvalidEventError',
            'x-error-message': 'Message value is not valid JSON',
          }) as Record<string, string>,
        },
      ]);
    });

    it('retries a transient failure until it is processed, never sending it to the DLQ', async () => {
      expect(transientAttempts).toBe(TRANSIENT_FAILURES + 1);
      expect(processed).toContain(TRANSIENT_KEY);

      const dead = await consumeMessages(kafka.kafka, TOPICS.TRANSACTION_EVALUATED_DLQ, 2, 5_000);
      expect(dead.map((message) => message.key)).not.toContain(TRANSIENT_KEY);
    });
  });
});
