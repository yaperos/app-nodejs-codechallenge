import { Logger } from '@nestjs/common';
import { Topics } from '@app/contracts';
import type { KafkaDeadLetterPublisher } from '../../src/kafka/kafka-dead-letter.publisher';
import { InvalidMessageError } from '../../src/kafka/message-payload';
import {
  MessageRetrier,
  RETRY_DELAYS_MS,
  type MessageRetryOptions,
} from '../../src/kafka/message-retrier';
import { kafkaContext } from '../doubles/kafka-context';

const OPTIONS: MessageRetryOptions = {
  deadLetterTopic: Topics.TRANSACTION_CREATED_DLT,
  isPermanent: (error) => error instanceof InvalidMessageError,
};

describe('MessageRetrier', () => {
  let deadLetters: { publish: jest.Mock };
  let waits: number[];
  let retrier: MessageRetrier;
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;

  const context = kafkaContext('{}', Topics.TRANSACTION_CREATED);

  beforeEach(() => {
    deadLetters = { publish: jest.fn().mockResolvedValue(undefined) };
    waits = [];
    retrier = new MessageRetrier(
      deadLetters as unknown as KafkaDeadLetterPublisher,
      RETRY_DELAYS_MS,
      (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    );
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('waits 1 s, 2 s and 4 s between attempts', () => {
    expect(RETRY_DELAYS_MS).toEqual([1000, 2000, 4000]);
  });

  it('runs the work once when it succeeds', async () => {
    const work = jest.fn().mockResolvedValue(undefined);

    await retrier.run(context, OPTIONS, work);

    expect(work).toHaveBeenCalledTimes(1);
    expect(waits).toEqual([]);
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('retries a failure and stops as soon as an attempt succeeds', async () => {
    const work = jest
      .fn()
      .mockRejectedValueOnce(new Error('connection terminated'))
      .mockRejectedValueOnce(new Error('connection terminated'))
      .mockResolvedValue(undefined);

    await retrier.run(context, OPTIONS, work);

    expect(work).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([1000, 2000]);
    expect(deadLetters.publish).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      `Attempt 1 on ${Topics.TRANSACTION_CREATED} failed (partition 2, offset 42), retrying in 1000 ms: connection terminated`,
    );
  });

  it('sends a heartbeat after each wait so the consumer stays in the group', async () => {
    const heartbeat = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(context, 'getHeartbeat').mockReturnValue(heartbeat);
    const work = jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(undefined);

    await retrier.run(context, OPTIONS, work);

    expect(heartbeat).toHaveBeenCalledTimes(1);
  });

  it('moves the message to the DLT after the last retry, with the number of attempts', async () => {
    const failure = new Error('connection terminated');
    const work = jest.fn().mockRejectedValue(failure);

    await retrier.run(context, OPTIONS, work);

    expect(work).toHaveBeenCalledTimes(4);
    expect(waits).toEqual([1000, 2000, 4000]);
    expect(deadLetters.publish).toHaveBeenCalledWith(
      context,
      Topics.TRANSACTION_CREATED_DLT,
      'connection terminated',
      4,
    );
    expect(error).toHaveBeenCalledWith(
      `Message moved to ${Topics.TRANSACTION_CREATED_DLT} after 4 attempts (partition 2, offset 42): connection terminated`,
      failure.stack,
    );
  });

  it('moves a permanent error to the DLT at once, without retrying', async () => {
    const work = jest
      .fn()
      .mockRejectedValue(new InvalidMessageError('payload must be a JSON object'));

    await retrier.run(context, OPTIONS, work);

    expect(work).toHaveBeenCalledTimes(1);
    expect(waits).toEqual([]);
    expect(deadLetters.publish).toHaveBeenCalledWith(
      context,
      Topics.TRANSACTION_CREATED_DLT,
      'payload must be a JSON object',
      1,
    );
    expect(warn).toHaveBeenCalledWith(
      `Message moved to ${Topics.TRANSACTION_CREATED_DLT} (partition 2, offset 42): payload must be a JSON object`,
    );
  });

  it('throws when the DLT cannot be written, so Kafka delivers the message again', async () => {
    deadLetters.publish.mockRejectedValue(new Error('broker unavailable'));
    const work = jest.fn().mockRejectedValue(new InvalidMessageError('bad'));

    await expect(retrier.run(context, OPTIONS, work)).rejects.toThrow('broker unavailable');
  });

  it.each([
    ['a value that is not an error', 'boom', 'boom'],
    [
      'an AggregateError without message, as pg throws when it cannot connect',
      new AggregateError([
        new Error('connect ECONNREFUSED ::1:5432'),
        new Error('connect ECONNREFUSED 127.0.0.1:5432'),
      ]),
      'connect ECONNREFUSED ::1:5432; connect ECONNREFUSED 127.0.0.1:5432',
    ],
    ['an error without message', new TypeError(), 'TypeError'],
  ])('reports %s with a readable message', async (_, thrown, expected) => {
    const work = jest.fn().mockRejectedValue(thrown);

    await retrier.run(context, OPTIONS, work);

    expect(deadLetters.publish).toHaveBeenCalledWith(
      context,
      Topics.TRANSACTION_CREATED_DLT,
      expected,
      4,
    );
  });

  it('waits for real when no sleep function is given', async () => {
    jest.useFakeTimers();
    try {
      const real = new MessageRetrier(deadLetters as unknown as KafkaDeadLetterPublisher, [500]);
      const work = jest
        .fn()
        .mockRejectedValueOnce(new Error('timeout'))
        .mockResolvedValue(undefined);

      const running = real.run(context, OPTIONS, work);
      await jest.advanceTimersByTimeAsync(499);
      expect(work).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      await running;

      expect(work).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
