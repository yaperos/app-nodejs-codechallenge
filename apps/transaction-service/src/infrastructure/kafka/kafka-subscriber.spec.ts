import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { Kafka } from 'kafkajs';
import { fakeConfig } from '../../test/config.js';
import type { DeadLetterPublisher } from './dead-letter.publisher.js';
import { KafkaSubscriber } from './kafka-subscriber.js';

const PARTITIONS_CONCURRENCY = 12;

describe('KafkaSubscriber', () => {
  afterEach(() => jest.restoreAllMocks());

  it('consumes as many partitions in parallel as configured, from the beginning for a new group', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const consumer = {
      events: { CRASH: 'consumer.crash' },
      on: jest.fn(),
      connect: jest.fn(() => Promise.resolve()),
      subscribe: jest.fn(() => Promise.resolve()),
      run: jest.fn(() => Promise.resolve()),
      disconnect: jest.fn(() => Promise.resolve()),
    };
    const kafka = { consumer: () => consumer } as unknown as Kafka;
    const subscriber = new KafkaSubscriber(
      kafka,
      fakeConfig({
        KAFKA_GROUP_ID: 'transaction-service',
        KAFKA_PARTITIONS_CONCURRENCY: PARTITIONS_CONCURRENCY,
      }),
      {} as DeadLetterPublisher,
    );

    subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, () => Promise.resolve());
    await new Promise((resolve) => setImmediate(resolve));

    expect(consumer.subscribe).toHaveBeenCalledWith({
      topics: [TOPICS.TRANSACTION_EVALUATED],
      fromBeginning: true,
    });
    expect(consumer.run).toHaveBeenCalledWith(
      expect.objectContaining({ partitionsConsumedConcurrently: PARTITIONS_CONCURRENCY }),
    );
    await subscriber.onModuleDestroy();
  });
});
