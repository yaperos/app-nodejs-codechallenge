import { DomainError } from './domain.error';

export class TransactionNotFoundError extends DomainError {
  override readonly code = 'TRANSACTION_NOT_FOUND';

  constructor(readonly transactionExternalId: string) {
    super(`transaction ${transactionExternalId} does not exist`);
  }
}
