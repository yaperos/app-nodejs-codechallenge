/**
 * Read model of a transaction, with the catalog names resolved.
 * Plain serializable data (snake_case, value as a decimal string, ISO date), so it can
 * also be cached as-is.
 */
export interface TransactionView {
  transaction_external_id: string;
  transaction_type_name: string;
  transaction_status_name: string;
  value: string;
  created_at: string;
}
