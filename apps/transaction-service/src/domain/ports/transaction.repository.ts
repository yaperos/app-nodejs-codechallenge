import type { Transaction } from '../transaction.js';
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
}
