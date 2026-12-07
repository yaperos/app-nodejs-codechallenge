import { IntegrationEvent } from './integration-event';

// Topic transaction.created, key transactionExternalId.
export interface TransactionCreatedEvent extends IntegrationEvent {
  transactionExternalId: string;
  value: number;
}
