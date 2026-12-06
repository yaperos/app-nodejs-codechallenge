import { DomainError } from './domain.error.js';

export class TransactionTypeNotFoundError extends DomainError {
  constructor(readonly transactionTypeId: number) {
    super(`Transaction type ${transactionTypeId} does not exist`);
  }
}

export class InvalidTransactionValueError extends DomainError {}

/** The Idempotency-Key was already used for a different request. */
export class IdempotencyKeyConflictError extends DomainError {
  constructor() {
    super('Idempotency-Key was already used with a different request');
  }
}
