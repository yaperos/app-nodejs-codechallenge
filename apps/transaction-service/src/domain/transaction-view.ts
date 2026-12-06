/**
 * Read model of a transaction, with the catalog names resolved.
 * Plain serializable data (value as a decimal string, ISO date), so it can
 * also be cached as-is.
 */
export interface TransactionView {
  transactionExternalId: string;
  transactionTypeName: string;
  transactionStatusName: string;
  value: string;
  createdAt: string;
}
