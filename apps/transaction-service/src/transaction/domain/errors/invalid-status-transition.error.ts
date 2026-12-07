import { TransactionStatus } from '../transaction-status';
import { DomainError } from './domain.error';

export class InvalidStatusTransitionError extends DomainError {
  override readonly code = 'INVALID_STATUS_TRANSITION';

  constructor(
    readonly transactionExternalId: string,
    readonly from: TransactionStatus,
    readonly to: TransactionStatus,
  ) {
    super(`transaction ${transactionExternalId} cannot change from ${from} to ${to}`);
  }
}
