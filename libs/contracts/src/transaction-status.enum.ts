// These values are sent in Kafka messages and API responses.
export enum TransactionStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export type ValidatedTransactionStatus = TransactionStatus.APPROVED | TransactionStatus.REJECTED;
