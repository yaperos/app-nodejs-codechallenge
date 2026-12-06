import type { OutboxMessage } from './event-publisher.port';

export const OUTBOX_REPOSITORY = Symbol('OUTBOX_REPOSITORY');

export interface OutboxRepositoryPort {
  publishPendingBatch(publish: (message: OutboxMessage) => Promise<void>): Promise<void>;
}
