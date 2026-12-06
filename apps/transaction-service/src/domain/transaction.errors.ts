import { DomainError } from './domain.error.js';

export class TransactionTypeNotFoundError extends DomainError {
  constructor(readonly transaction_type_id: number) {
    super(`Transaction type ${transaction_type_id} does not exist`);
  }
}

export class InvalidTransactionValueError extends DomainError {}
