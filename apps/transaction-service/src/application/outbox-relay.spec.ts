import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { EventPublisher } from '../domain/ports/event-publisher.js';
import type { OutboxRepository } from '../domain/ports/outbox.repository.js';
import { createdEventPayload } from '../test/events.js';
import {
  OutboxRelay,
  RELAY_BATCH_SIZE,
  RELAY_INTERVAL_MS,
  RELAY_MAX_INTERVAL_MS,
  RELAY_MIN_AGE_MS,
} from './outbox-relay.js';

type ProcessPendingBatch = OutboxRepository['processPendingBatch'];

function setup(processPendingBatch: ProcessPendingBatch) {
  const outbox = {
    deleteMany: jest.fn<OutboxRepository['deleteMany']>(),
    processPendingBatch: jest.fn<ProcessPendingBatch>(processPendingBatch),
  };
  const publisher = {
    publish: jest.fn<EventPublisher['publish']>(),
    publishBatch: jest.fn<EventPublisher['publishBatch']>(() => Promise.resolve()),
  };
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  return { outbox, publisher, warn, relay: new OutboxRelay(outbox, publisher) };
}

describe('OutboxRelay', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('publishPending', () => {
    it('keeps processing while batches come full, until the backlog is empty', async () => {
      const counts = [RELAY_BATCH_SIZE, RELAY_BATCH_SIZE, 3];
      const { outbox, relay } = setup(() => Promise.resolve(counts.shift() ?? 0));

      await expect(relay.publishPending()).resolves.toBe(2 * RELAY_BATCH_SIZE + 3);
      expect(outbox.processPendingBatch).toHaveBeenCalledTimes(3);
      expect(outbox.processPendingBatch).toHaveBeenCalledWith(
        { minAgeMs: RELAY_MIN_AGE_MS, limit: RELAY_BATCH_SIZE },
        expect.any(Function),
      );
    });

    it('publishes each locked batch through the event publisher', async () => {
      const events = [
        { id: 1n, topic: 'transaction.created' as const, key: 'k', payload: createdEventPayload() },
      ];
      const { publisher, relay } = setup(async (_options, publish) => {
        await publish(events);
        return events.length;
      });

      await relay.publishPending();

      expect(publisher.publishBatch).toHaveBeenCalledWith(events);
    });
  });

  describe('scheduling', () => {
    it('runs a cycle every RELAY_INTERVAL_MS', async () => {
      jest.useFakeTimers();
      const { outbox, relay } = setup(() => Promise.resolve(0));

      relay.onApplicationBootstrap();
      await jest.advanceTimersByTimeAsync(RELAY_INTERVAL_MS);
      await jest.advanceTimersByTimeAsync(RELAY_INTERVAL_MS);

      expect(outbox.processPendingBatch).toHaveBeenCalledTimes(2);
      await relay.onModuleDestroy();
    });

    it('doubles the interval after failures up to the maximum, and resets it after a success', async () => {
      jest.useFakeTimers();
      let failing = true;
      const { outbox, warn, relay } = setup(() =>
        failing ? Promise.reject(new Error('broker not available')) : Promise.resolve(0),
      );

      relay.onApplicationBootstrap();
      // Cycles at 2 s, then +4 s, +8 s, +16 s, +30 s (capped), +30 s.
      const expectedDelays = [2_000, 4_000, 8_000, 16_000, 30_000, 30_000];
      for (const delay of expectedDelays) {
        const calls = outbox.processPendingBatch.mock.calls.length;
        await jest.advanceTimersByTimeAsync(delay - 1);
        expect(outbox.processPendingBatch).toHaveBeenCalledTimes(calls);
        await jest.advanceTimersByTimeAsync(1);
        expect(outbox.processPendingBatch).toHaveBeenCalledTimes(calls + 1);
      }
      expect(warn).toHaveBeenLastCalledWith(
        expect.objectContaining({ nextAttemptInMs: RELAY_MAX_INTERVAL_MS }),
      );

      failing = false;
      await jest.advanceTimersByTimeAsync(RELAY_MAX_INTERVAL_MS);
      const calls = outbox.processPendingBatch.mock.calls.length;
      await jest.advanceTimersByTimeAsync(RELAY_INTERVAL_MS);
      expect(outbox.processPendingBatch).toHaveBeenCalledTimes(calls + 1);

      await relay.onModuleDestroy();
    });

    it('stops scheduling cycles once the module is destroyed', async () => {
      jest.useFakeTimers();
      const { outbox, relay } = setup(() => Promise.resolve(0));

      relay.onApplicationBootstrap();
      await relay.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(RELAY_MAX_INTERVAL_MS);

      expect(outbox.processPendingBatch).not.toHaveBeenCalled();
    });
  });
});
