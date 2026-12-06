import { DomainError } from './domain.error.js';

export class TransactionTypeNotFoundError extends DomainError {
  constructor(readonly transactionTypeId: number) {
    super(`Transaction type ${transactionTypeId} does not exist`);
  }
}

export class InvalidTransactionValueError extends DomainError {}

/** A transfer from an account to itself moves no money: it is rejected as invalid input. */
export class SameAccountTransferError extends DomainError {
  constructor() {
    super('The debit and credit accounts must be different');
  }
}

/** The Idempotency-Key was already used for a different request. */
export class IdempotencyKeyConflictError extends DomainError {
  constructor() {
    super('Idempotency-Key was already used with a different request');
  }
}
