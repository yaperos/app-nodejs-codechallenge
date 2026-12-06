/**
 * Published by transaction-service (through the outbox) when a transaction is created
 * with `pending` status. Consumed by anti-fraud-service.
 */
export interface TransactionCreatedEvent {
  /** UUIDv7 */
  transaction_external_id: string;
  /** UUID */
  account_external_id_debit: string;
  /** UUID */
  account_external_id_credit: string;
  transaction_type_id: number;
  /** Decimal as a string (e.g. "1000.01") so no precision is lost. */
  value: string;
  /** ISO 8601 */
  created_at: string;
}
