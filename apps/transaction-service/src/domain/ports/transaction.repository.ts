import type { Transaction } from '../transaction.js';
import type { TransactionStatusId } from '../transaction-status.js';
import type { TransactionView } from '../transaction-view.js';
import type { EventMessage } from './event-publisher.js';
import type { OutboxEventId } from './outbox.repository.js';

export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');

/** Idempotency data of a creation request (optional `Idempotency-Key` header). */
export interface IdempotencyRecord {
  key: string;
  /** SHA-256 of the canonical request, to detect a key reused with a different request. */
  requestHash: string;
}

export interface IdempotentTransactionRef {
  transactionExternalId: string;
  requestHash: string;
}

/** Another request stored the same Idempotency-Key first (concurrent requests). */
export class IdempotencyKeyTakenError extends Error {
  constructor(readonly key: string) {
    super('Idempotency-Key is already used by another transaction');
    this.name = 'IdempotencyKeyTakenError';
  }
}

export interface TransactionRepository {
  /**
   * Persists the transaction and its outbox event in a single database transaction:
   * either both are stored or neither is. Returns the id of the outbox row.
   * With an idempotency record, throws IdempotencyKeyTakenError if the key is already used.
   */
  saveWithOutboxEvent(
    transaction: Transaction,
    event: EventMessage,
    idempotency?: IdempotencyRecord,
  ): Promise<OutboxEventId>;

  findView(transactionExternalId: string): Promise<TransactionView | null>;

  findByIdempotencyKey(key: string): Promise<IdempotentTransactionRef | null>;

  /**
   * Moves a `pending` transaction to the given status and returns its updated view. Returns
   * null when nothing changed: the transaction does not exist or already has a final status
   * (a final status never changes again).
   */
  updateStatusIfPending(
    transactionExternalId: string,
    transactionStatusId: TransactionStatusId,
  ): Promise<TransactionView | null>;
}
