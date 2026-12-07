import { DomainError } from './domain.error';

export class TransactionTypeNotFoundError extends DomainError {
  override readonly code = 'TRANSACTION_TYPE_NOT_FOUND';

  constructor(readonly transactionTypeId: number) {
    // the API field is tranferTypeId
    super(`transfer type ${transactionTypeId} does not exist`);
  }
}
