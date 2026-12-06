import type { TransactionStatusUpdatedEvent } from '../transaction-events';

export const TRANSACTION_STATUS_PUBLISHER = Symbol('TRANSACTION_STATUS_PUBLISHER');

export interface TransactionStatusPublisherPort {
  publish(event: TransactionStatusUpdatedEvent): Promise<void>;
}
