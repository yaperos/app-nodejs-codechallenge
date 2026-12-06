import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { EventPublisher } from '../domain/ports/event-publisher.js';
import type { OutboxEvent, OutboxRepository } from '../domain/ports/outbox.repository.js';
import { OutboxPublisher, PUBLISH_NOW_TIMEOUT_MS } from './outbox-publisher.js';

const EVENT: OutboxEvent = {
  id: 42n,
  topic: TOPICS.TRANSACTION_CREATED,
  key: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  payload: { value: '120.00' },
};

function setup() {
  const publisher = {
    publish: jest.fn<EventPublisher['publish']>(() => Promise.resolve()),
    publishBatch: jest.fn<EventPublisher['publishBatch']>(),
  };
  const outbox = {
    delete: jest.fn<OutboxRepository['delete']>(() => Promise.resolve()),
    processPendingBatch: jest.fn<OutboxRepository['processPendingBatch']>(),
  };
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return { publisher, outbox, warn, outboxPublisher: new OutboxPublisher(publisher, outbox) };
}

describe('OutboxPublisher', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('publishes the event and deletes its outbox row', async () => {
    const { publisher, outbox, outboxPublisher } = setup();

    await outboxPublisher.tryPublishNow(EVENT);

    expect(publisher.publish).toHaveBeenCalledWith(EVENT);
    expect(outbox.delete).toHaveBeenCalledWith(EVENT.id);
  });

  it('keeps the outbox row and does not throw when publishing fails', async () => {
    const { publisher, outbox, warn, outboxPublisher } = setup();
    publisher.publish.mockRejectedValueOnce(new Error('broker not available'));

    await expect(outboxPublisher.tryPublishNow(EVENT)).resolves.toBeUndefined();

    expect(outbox.delete).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_external_id: EVENT.key,
        error: 'broker not available',
      }),
    );
  });

  it('returns after the timeout and finishes the publish in the background', async () => {
    jest.useFakeTimers();
    const { publisher, outbox, warn, outboxPublisher } = setup();
    let completePublish: () => void = () => undefined;
    publisher.publish.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        completePublish = resolve;
      }),
    );

    const request = outboxPublisher.tryPublishNow(EVENT);
    await jest.advanceTimersByTimeAsync(PUBLISH_NOW_TIMEOUT_MS);
    await request;

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ transaction_external_id: EVENT.key }),
    );
    expect(outbox.delete).not.toHaveBeenCalled();

    completePublish();
    await jest.advanceTimersByTimeAsync(0);

    expect(outbox.delete).toHaveBeenCalledWith(EVENT.id);
  });
});
