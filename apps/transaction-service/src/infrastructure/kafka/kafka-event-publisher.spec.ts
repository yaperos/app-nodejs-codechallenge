import { jest } from '@jest/globals';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { Kafka, Producer } from 'kafkajs';
import { createdEventPayload } from '../../test/events.js';
import { KafkaEventPublisher } from './kafka-event-publisher.js';

function setup() {
  const producer = {
    connect: jest.fn(() => Promise.resolve()),
    send: jest.fn<Producer['send']>(() => Promise.resolve([])),
    sendBatch: jest.fn<Producer['sendBatch']>(() => Promise.resolve([])),
    disconnect: jest.fn(() => Promise.resolve()),
  };
  const kafka = { producer: () => producer } as unknown as Kafka;
  return { producer, publisher: new KafkaEventPublisher(kafka) };
}

describe('KafkaEventPublisher', () => {
  it('publishes a message keyed by transaction id, waiting for all replicas', async () => {
    const { producer, publisher } = setup();

    const payload = createdEventPayload();

    await publisher.publish({ topic: TOPICS.TRANSACTION_CREATED, key: 'id-1', payload });

    expect(producer.send).toHaveBeenCalledWith({
      topic: TOPICS.TRANSACTION_CREATED,
      acks: -1,
      messages: [{ key: 'id-1', value: JSON.stringify(payload) }],
    });
  });

  it('publishes a batch in a single request, grouping the messages by topic', async () => {
    const { producer, publisher } = setup();

    const first = createdEventPayload({ value: '1.00' });
    const second = createdEventPayload({ value: '2.00' });

    await publisher.publishBatch([
      { topic: TOPICS.TRANSACTION_CREATED, key: 'id-1', payload: first },
      { topic: TOPICS.TRANSACTION_CREATED, key: 'id-2', payload: second },
    ]);

    expect(producer.sendBatch).toHaveBeenCalledTimes(1);
    expect(producer.sendBatch).toHaveBeenCalledWith({
      acks: -1,
      topicMessages: [
        {
          topic: TOPICS.TRANSACTION_CREATED,
          messages: [
            { key: 'id-1', value: JSON.stringify(first) },
            { key: 'id-2', value: JSON.stringify(second) },
          ],
        },
      ],
    });
  });

  it('does nothing for an empty batch', async () => {
    const { producer, publisher } = setup();

    await publisher.publishBatch([]);

    expect(producer.connect).not.toHaveBeenCalled();
    expect(producer.sendBatch).not.toHaveBeenCalled();
  });
});
