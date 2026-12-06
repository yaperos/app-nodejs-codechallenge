/**
 * Published by transaction-service (through the outbox) when a transaction is created
 * with `pending` status. Consumed by anti-fraud-service.
 */
export interface TransactionCreatedEvent {
  /** UUIDv7 */
  transactionExternalId: string;
  /** UUID */
  accountExternalIdDebit: string;
  /** UUID */
  accountExternalIdCredit: string;
  transactionTypeId: number;
  /** Decimal as a string (e.g. "1000.01") so no precision is lost. */
  value: string;
  /** ISO 8601 */
  createdAt: string;
}
