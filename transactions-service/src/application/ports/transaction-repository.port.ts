import type { Transaction, TransactionStatus } from '../../domain/transaction';
import type { TransactionCreatedEvent } from '../events/transaction-events';

export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');

export interface TransactionRepositoryPort {
  createWithOutbox(transaction: Transaction, event: TransactionCreatedEvent): Promise<void>;
  findByExternalId(transactionExternalId: string): Promise<Transaction | null>;
  updateStatusIfPending(
    transactionExternalId: string,
    status: TransactionStatus,
  ): Promise<void>;
}
