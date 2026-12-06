import type { Transaction } from '../../domain/transaction';

export const TRANSACTION_CACHE = Symbol('TRANSACTION_CACHE');

export interface TransactionCachePort {
  getFinal(transactionExternalId: string): Promise<Transaction | null>;
  setFinal(transaction: Transaction): Promise<void>;
}
