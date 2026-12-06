import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { InvalidEventError } from '../../shared/invalid-event.error.js';
import {
  CONSUMER_RETRY_MAX_DELAY_MS,
  HEARTBEAT_INTERVAL_MS,
  MessageProcessor,
  type ConsumedMessage,
  type DeadLetterSink,
  type MessageHandler,
} from './message-processor.js';

const MESSAGE: ConsumedMessage = {
  topic: 'anti-fraud.transaction-evaluated',
  partition: 2,
  offset: '41',
  key: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  value: '{"decision":"approved"}',
};

function setup(options: { stopping?: () => boolean } = {}) {
  const deadLetters = { publish: jest.fn<DeadLetterSink['publish']>(() => Promise.resolve()) };
  const sleeps: number[] = [];
  const sleep = (milliseconds: number): Promise<void> => {
    sleeps.push(milliseconds);
    return Promise.resolve();
  };
  const context = {
    heartbeat: jest.fn(() => Promise.resolve()),
    isStopping: options.stopping ?? (() => false),
  };
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return { deadLetters, sleeps, context, processor: new MessageProcessor(deadLetters, sleep) };
}

/** A handler that fails `failures` times before succeeding. */
function failingHandler(failures: number, error: () => Error) {
  let remaining = failures;
  return jest.fn<MessageHandler>(() =>
    remaining-- > 0 ? Promise.reject(error()) : Promise.resolve(),
  );
}

describe('MessageProcessor', () => {
  afterEach(() => jest.restoreAllMocks());

  it('processes a message once when the handler succeeds', async () => {
    const { deadLetters, context, processor } = setup();
    const handler = failingHandler(0, () => new Error('unused'));

    await processor.process(MESSAGE, handler, context);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('sends a poison message to the DLQ without retrying it', async () => {
    const { deadLetters, sleeps, processor, context } = setup();
    const poison = new InvalidEventError('Message value is not valid JSON');
    const handler = jest.fn<MessageHandler>(() => Promise.reject(poison));

    await expect(processor.process(MESSAGE, handler, context)).resolves.toBeUndefined();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(deadLetters.publish).toHaveBeenCalledWith(MESSAGE, poison);
    expect(sleeps).toEqual([]);
  });

  it('retries infrastructure errors with exponential backoff and never sends them to the DLQ', async () => {
    const { deadLetters, sleeps, context, processor } = setup();
    const handler = failingHandler(3, () => new Error('database is down'));

    await processor.process(MESSAGE, handler, context);

    expect(handler).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([500, 1_000, 2_000]);
    expect(context.heartbeat).toHaveBeenCalledTimes(3);
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('caps the backoff and keeps heartbeating during long waits', async () => {
    const { sleeps, context, processor } = setup();
    const handler = failingHandler(9, () => new Error('database is down'));

    await processor.process(MESSAGE, handler, context);

    // 500 → 1 s → 2 s → 4 s → 8 s → 16 s → 30 s (capped) → 30 s → 30 s, in heartbeat-sized steps.
    expect(Math.max(...sleeps)).toBe(HEARTBEAT_INTERVAL_MS);
    const totalWaitMs = sleeps.reduce((total, step) => total + step, 0);
    expect(totalWaitMs).toBe(
      500 + 1_000 + 2_000 + 4_000 + 8_000 + 16_000 + 3 * CONSUMER_RETRY_MAX_DELAY_MS,
    );
  });

  it('stops retrying on shutdown, leaving the message uncommitted', async () => {
    let stopping = false;
    const { deadLetters, processor, context } = setup({ stopping: () => stopping });
    const handler = jest.fn<MessageHandler>(() => {
      stopping = true;
      return Promise.reject(new Error('database is down'));
    });

    await expect(processor.process(MESSAGE, handler, context)).rejects.toThrow('database is down');

    expect(handler).toHaveBeenCalledTimes(1);
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('retries a poison message when the DLQ itself is unavailable, so it is never lost', async () => {
    const { deadLetters, processor, context } = setup();
    deadLetters.publish.mockRejectedValueOnce(new Error('broker not available'));
    const handler = jest.fn<MessageHandler>(() =>
      Promise.reject(new InvalidEventError('Message has no value')),
    );

    await processor.process(MESSAGE, handler, context);

    expect(deadLetters.publish).toHaveBeenCalledTimes(2);
  });

  it('propagates a failing heartbeat (e.g. a rebalance), leaving the message uncommitted', async () => {
    const { processor, context } = setup();
    context.heartbeat.mockRejectedValueOnce(new Error('rebalance in progress'));
    const handler = failingHandler(1, () => new Error('database is down'));

    await expect(processor.process(MESSAGE, handler, context)).rejects.toThrow(
      'rebalance in progress',
    );
  });
});
