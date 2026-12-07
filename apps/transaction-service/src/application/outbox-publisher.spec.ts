import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { EventPublisher } from '../domain/ports/event-publisher.js';
import type { OutboxEvent, OutboxRepository } from '../domain/ports/outbox.repository.js';
import { createdEventPayload } from '../test/events.js';
import {
  MAX_BUFFERED_EVENTS,
  OutboxPublisher,
  PUBLISH_BATCH_SIZE,
  PUBLISH_LINGER_MS,
  SHUTDOWN_FLUSH_TIMEOUT_MS,
} from './outbox-publisher.js';

function event(id: number): OutboxEvent {
  return {
    id: BigInt(id),
    topic: TOPICS.TRANSACTION_CREATED,
    key: `transaction-${id}`,
    payload: createdEventPayload(),
  };
}

function events(count: number, firstId = 1): OutboxEvent[] {
  return Array.from({ length: count }, (_, index) => event(firstId + index));
}

function setup() {
  const publisher = {
    publish: jest.fn<EventPublisher['publish']>(),
    publishBatch: jest.fn<EventPublisher['publishBatch']>(() => Promise.resolve()),
  };
  const outbox = {
    deleteMany: jest.fn<OutboxRepository['deleteMany']>(() => Promise.resolve()),
    processPendingBatch: jest.fn<OutboxRepository['processPendingBatch']>(),
  };
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return { publisher, outbox, warn, outboxPublisher: new OutboxPublisher(publisher, outbox) };
}

describe('OutboxPublisher (micro-batches)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('returns immediately and groups the events enqueued during the linger in one batch', async () => {
    const { publisher, outbox, outboxPublisher } = setup();
    const batch = events(3);

    batch.forEach((item) => outboxPublisher.enqueue(item));
    expect(publisher.publishBatch).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    expect(publisher.publishBatch).toHaveBeenCalledTimes(1);
    expect(publisher.publishBatch).toHaveBeenCalledWith(batch);
    expect(outbox.deleteMany).toHaveBeenCalledWith([1n, 2n, 3n]);
  });

  it(`splits more than ${PUBLISH_BATCH_SIZE} events into several batches`, async () => {
    const { publisher, outboxPublisher } = setup();

    events(PUBLISH_BATCH_SIZE * 2 + 200).forEach((item) => outboxPublisher.enqueue(item));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    expect(publisher.publishBatch.mock.calls.map(([batch]) => batch.length)).toEqual([
      PUBLISH_BATCH_SIZE,
      PUBLISH_BATCH_SIZE,
      200,
    ]);
  });

  it('keeps a single batch in flight; events arriving meanwhile go in the next batch', async () => {
    const { publisher, outboxPublisher } = setup();
    let completeFirst: () => void = () => undefined;
    publisher.publishBatch.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        completeFirst = resolve;
      }),
    );

    outboxPublisher.enqueue(event(1));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);
    outboxPublisher.enqueue(event(2));
    outboxPublisher.enqueue(event(3));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS * 10);

    expect(publisher.publishBatch).toHaveBeenCalledTimes(1);

    completeFirst();
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    expect(publisher.publishBatch).toHaveBeenCalledTimes(2);
    expect(publisher.publishBatch).toHaveBeenLastCalledWith([event(2), event(3)]);
  });

  it('keeps the rows of a failed batch in the outbox (for the relay) and keeps going', async () => {
    const { publisher, outbox, warn, outboxPublisher } = setup();
    publisher.publishBatch.mockRejectedValueOnce(new Error('broker not available'));

    outboxPublisher.enqueue(event(1));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    expect(outbox.deleteMany).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('publish failed') as string,
        events: 1,
        error: 'broker not available',
      }),
    );

    outboxPublisher.enqueue(event(2));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);
    expect(outbox.deleteMany).toHaveBeenCalledWith([2n]);
  });

  it('warns that the relay will publish again a batch that was published but not deleted', async () => {
    const { outbox, warn, outboxPublisher } = setup();
    outbox.deleteMany.mockRejectedValueOnce(new Error('lock timeout'));

    outboxPublisher.enqueue(event(1));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('published but not deleted') as string,
        events: 1,
        error: 'lock timeout',
      }),
    );
  });

  it('does not buffer more than the limit; the extra events stay in the outbox', async () => {
    const { publisher, warn, outboxPublisher } = setup();

    events(MAX_BUFFERED_EVENTS + 1).forEach((item) => outboxPublisher.enqueue(item));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    const published = publisher.publishBatch.mock.calls.reduce(
      (total, [batch]) => total + batch.length,
      0,
    );
    expect(published).toBe(MAX_BUFFERED_EVENTS);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ maxBufferedEvents: MAX_BUFFERED_EVENTS }),
    );
  });

  it('flushes the buffered events on shutdown and then stops accepting new ones', async () => {
    const { publisher, outboxPublisher } = setup();
    outboxPublisher.enqueue(event(1));

    await outboxPublisher.onModuleDestroy();
    outboxPublisher.enqueue(event(2));
    await jest.advanceTimersByTimeAsync(PUBLISH_LINGER_MS);

    expect(publisher.publishBatch).toHaveBeenCalledTimes(1);
    expect(publisher.publishBatch).toHaveBeenCalledWith([event(1)]);
  });

  it('bounds the shutdown flush in time when Kafka does not answer', async () => {
    const { publisher, warn, outboxPublisher } = setup();
    publisher.publishBatch.mockReturnValueOnce(new Promise(() => undefined));
    outboxPublisher.enqueue(event(1));

    const shutdown = outboxPublisher.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(SHUTDOWN_FLUSH_TIMEOUT_MS);

    await expect(shutdown).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('Shutdown flush') as string }),
    );
  });
});
