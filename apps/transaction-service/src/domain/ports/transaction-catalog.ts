import type { TransactionStatusId } from '../transaction-status.js';

export const TRANSACTION_CATALOG = Symbol('TRANSACTION_CATALOG');

/** Transaction types and statuses. Small and almost static, so they are kept in memory. */
export interface TransactionCatalog {
  findTypeName(transactionTypeId: number): string | undefined;
  statusName(transactionStatusId: TransactionStatusId): string;
}
