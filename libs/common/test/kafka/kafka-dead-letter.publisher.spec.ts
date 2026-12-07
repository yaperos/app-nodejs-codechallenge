import type { ClientKafka } from '@nestjs/microservices';
import { Topics } from '@app/contracts';
import { of, throwError } from 'rxjs';
import { KafkaDeadLetterPublisher } from '../../src/kafka/kafka-dead-letter.publisher';
import { kafkaContext } from '../doubles/kafka-context';

describe('KafkaDeadLetterPublisher', () => {
  let kafka: { emit: jest.Mock };
  let publisher: KafkaDeadLetterPublisher;

  beforeEach(() => {
    kafka = { emit: jest.fn().mockReturnValue(of([])) };
    publisher = new KafkaDeadLetterPublisher(kafka as unknown as ClientKafka);
  });

  it('publishes the original key and payload with where it came from and why it failed', async () => {
    const failedAt = new Date('2026-12-05T15:00:03.000Z');
    jest.useFakeTimers({ now: failedAt });

    try {
      await publisher.publish(
        kafkaContext('{oops'),
        Topics.TRANSACTION_VALIDATED_DLT,
        'payload must be a JSON object',
      );
    } finally {
      jest.useRealTimers();
    }

    expect(kafka.emit).toHaveBeenCalledWith(Topics.TRANSACTION_VALIDATED_DLT, {
      key: '01a2494a-93e9-7837-a0be-977f7a750646',
      value: '{oops',
      headers: {
        'x-original-topic': Topics.TRANSACTION_VALIDATED,
        'x-original-partition': '2',
        'x-original-offset': '42',
        'x-error-message': 'payload must be a JSON object',
        'x-failed-at': failedAt.toISOString(),
        'x-attempts': '1',
      },
    });
  });

  it('records how many times the message was attempted', async () => {
    await publisher.publish(kafkaContext({}), Topics.TRANSACTION_VALIDATED_DLT, 'timeout', 4);

    expect(kafka.emit).toHaveBeenCalledWith(
      Topics.TRANSACTION_VALIDATED_DLT,
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-attempts': '4' }),
      }),
    );
  });

  it('rejects when the send fails, so the message is not committed', async () => {
    kafka.emit.mockReturnValue(throwError(() => new Error('broker unavailable')));

    await expect(
      publisher.publish(kafkaContext({}), Topics.TRANSACTION_VALIDATED_DLT, 'bad'),
    ).rejects.toThrow('broker unavailable');
  });
});
