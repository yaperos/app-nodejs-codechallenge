import type { TransactionStatusId } from '../transaction-status.js';

export const TRANSACTION_CATALOG = Symbol('TRANSACTION_CATALOG');

/** Transaction types and statuses. Small and almost static, so they are kept in memory. */
export interface TransactionCatalog {
  findTypeName(transaction_type_id: number): string | undefined;
  statusName(transaction_status_id: TransactionStatusId): string;
}
