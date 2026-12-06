import { jest } from '@jest/globals';
import type { Kafka, Producer } from 'kafkajs';
import { InvalidEventError } from '../../shared/invalid-event.error.js';
import { DeadLetterPublisher } from './dead-letter.publisher.js';

describe('DeadLetterPublisher', () => {
  it('copies the original message to the .dlq topic with the failure context in headers', async () => {
    const producer = {
      connect: jest.fn(() => Promise.resolve()),
      send: jest.fn<Producer['send']>(() => Promise.resolve([])),
      disconnect: jest.fn(() => Promise.resolve()),
    };
    const kafka = { producer: () => producer } as unknown as Kafka;
    const publisher = new DeadLetterPublisher(kafka);

    await publisher.publish(
      {
        topic: 'anti-fraud.transaction-evaluated',
        partition: 1,
        offset: '7',
        key: 'some-key',
        value: '{not json',
      },
      new InvalidEventError('Message value is not valid JSON'),
      1,
    );

    expect(producer.send).toHaveBeenCalledWith({
      topic: 'anti-fraud.transaction-evaluated.dlq',
      acks: -1,
      messages: [
        {
          key: 'some-key',
          value: '{not json',
          headers: {
            'x-original-topic': 'anti-fraud.transaction-evaluated',
            'x-original-partition': '1',
            'x-original-offset': '7',
            'x-error-type': 'InvalidEventError',
            'x-error-message': 'Message value is not valid JSON',
            'x-attempts': '1',
            'x-failed-at': expect.any(String) as string,
          },
        },
      ],
    });
  });
});
