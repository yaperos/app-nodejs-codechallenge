import type { EventMessage } from './event-publisher.js';

export const OUTBOX_REPOSITORY = Symbol('OUTBOX_REPOSITORY');

export type OutboxEventId = bigint;

/** An event stored in the outbox, waiting to be published. */
export interface OutboxEvent extends EventMessage {
  id: OutboxEventId;
}

export interface PendingBatchOptions {
  /** Only events older than this are taken, so the relay does not race the immediate publish. */
  min_age_ms: number;
  limit: number;
}

export interface OutboxRepository {
  /** Removes published events. Ids whose rows no longer exist are ignored. */
  deleteMany(ids: readonly OutboxEventId[]): Promise<void>;

  /**
   * In a single database transaction: locks up to `limit` pending events (skipping the rows
   * other instances have locked), passes them to `publish` and deletes them once published.
   * If `publish` fails, the transaction is rolled back and the events stay in the outbox.
   * Returns how many events were published.
   */
  processPendingBatch(
    options: PendingBatchOptions,
    publish: (events: OutboxEvent[]) => Promise<void>,
  ): Promise<number>;
}
