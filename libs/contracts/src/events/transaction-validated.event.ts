import { ValidatedTransactionStatus } from '../transaction-status.enum';
import { IntegrationEvent } from './integration-event';

// Topic transaction.validated, key transactionExternalId.
export interface TransactionValidatedEvent extends IntegrationEvent {
  transactionExternalId: string;
  status: ValidatedTransactionStatus;
  // only when rejected
  reason?: string;
}
