import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { Kafka } from 'kafkajs';
import { fakeConfig } from '../../test/config.js';
import type { DeadLetterPublisher } from './dead-letter.publisher.js';
import { KafkaSubscriber } from './kafka-subscriber.js';

const PARTITIONS_CONCURRENCY = 12;
const CRASH = 'consumer.crash';

type CrashListener = (event: { payload: { error: Error; restart: boolean } }) => void;

function fakeConsumer() {
  let crashListener: CrashListener = () => undefined;
  return {
    events: { CRASH },
    on: jest.fn((_event: string, listener: CrashListener) => {
      crashListener = listener;
    }),
    connect: jest.fn(() => Promise.resolve()),
    subscribe: jest.fn(() => Promise.resolve()),
    run: jest.fn(() => Promise.resolve()),
    disconnect: jest.fn(() => Promise.resolve()),
    crash: (restart: boolean) => crashListener({ payload: { error: new Error('boom'), restart } }),
  };
}

function setup() {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const consumers: ReturnType<typeof fakeConsumer>[] = [];
  const kafka = {
    consumer: () => {
      const consumer = fakeConsumer();
      consumers.push(consumer);
      return consumer;
    },
  } as unknown as Kafka;
  const subscriber = new KafkaSubscriber(
    kafka,
    fakeConfig({
      KAFKA_GROUP_ID: 'transaction-service',
      KAFKA_PARTITIONS_CONCURRENCY: PARTITIONS_CONCURRENCY,
    }),
    {} as DeadLetterPublisher,
  );
  return { consumers, subscriber };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('KafkaSubscriber', () => {
  afterEach(() => jest.restoreAllMocks());

  it('consumes as many partitions in parallel as configured, from the beginning for a new group', async () => {
    const { consumers, subscriber } = setup();

    subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, () => Promise.resolve());
    await flush();

    expect(consumers[0]?.subscribe).toHaveBeenCalledWith({
      topics: [TOPICS.TRANSACTION_EVALUATED],
      fromBeginning: true,
    });
    expect(consumers[0]?.run).toHaveBeenCalledWith(
      expect.objectContaining({ partitionsConsumedConcurrently: PARTITIONS_CONCURRENCY }),
    );
    await subscriber.onModuleDestroy();
  });

  it('replaces the consumer and subscribes again when kafkajs gives up after a crash', async () => {
    const { consumers, subscriber } = setup();
    subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, () => Promise.resolve());
    await flush();

    consumers[0]?.crash(false);
    await flush();

    expect(consumers).toHaveLength(2);
    expect(consumers[0]?.disconnect).toHaveBeenCalled();
    expect(consumers[1]?.subscribe).toHaveBeenCalledWith({
      topics: [TOPICS.TRANSACTION_EVALUATED],
      fromBeginning: true,
    });
    expect(consumers[1]?.run).toHaveBeenCalled();
    await subscriber.onModuleDestroy();
  });

  it('leaves the restart to kafkajs when it restarts the consumer itself', async () => {
    const { consumers, subscriber } = setup();
    subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, () => Promise.resolve());
    await flush();

    consumers[0]?.crash(true);
    await flush();

    expect(consumers).toHaveLength(1);
    expect(consumers[0]?.disconnect).not.toHaveBeenCalled();
    await subscriber.onModuleDestroy();
  });

  it('does not replace the consumer while shutting down', async () => {
    const { consumers, subscriber } = setup();
    subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, () => Promise.resolve());
    await flush();
    await subscriber.onModuleDestroy();

    consumers[0]?.crash(false);
    await flush();

    expect(consumers).toHaveLength(1);
  });

  it('accepts a single subscription', () => {
    const { subscriber } = setup();
    subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, () => Promise.resolve());

    expect(() => subscriber.subscribe(TOPICS.TRANSACTION_CREATED, () => Promise.resolve())).toThrow(
      'Already subscribed',
    );
  });
});
