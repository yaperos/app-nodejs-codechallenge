export const OUTBOX_REPOSITORY = Symbol('OUTBOX_REPOSITORY');

export type OutboxEventId = bigint;

export interface OutboxRepository {
  /** Removes a published event. Deleting a row that no longer exists is not an error. */
  delete(id: OutboxEventId): Promise<void>;
}
