import type { Transaction } from '../transaction.js';
import type { TransactionStatusId } from '../transaction-status.js';
import type { TransactionView } from '../transaction-view.js';
import type { EventMessage } from './event-publisher.js';
import type { OutboxEventId } from './outbox.repository.js';

export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');

export interface TransactionRepository {
  /**
   * Persists the transaction and its outbox event in a single database transaction:
   * either both are stored or neither is. Returns the id of the outbox row.
   */
  saveWithOutboxEvent(transaction: Transaction, event: EventMessage): Promise<OutboxEventId>;

  findView(transaction_external_id: string): Promise<TransactionView | null>;

  /**
   * Moves a `pending` transaction to the given status. Returns false when nothing changed:
   * the transaction does not exist or already has a final status (a final status never
   * changes again).
   */
  updateStatusIfPending(
    transaction_external_id: string,
    transaction_status_id: TransactionStatusId,
  ): Promise<boolean>;
}
