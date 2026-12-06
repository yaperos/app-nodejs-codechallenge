export const TRANSACTION_CREATED_TOPIC = 'transaction.created';
export const TRANSACTION_STATUS_UPDATED_TOPIC = 'transaction.status-updated';

export interface TransactionCreatedEvent {
  transactionExternalId: string;
  value: number;
  createdAt: string;
}

export interface TransactionStatusUpdatedEvent {
  transactionExternalId: string;
  status: 'approved' | 'rejected';
  decidedAt: string;
}
