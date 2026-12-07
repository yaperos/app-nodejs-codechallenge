import { DomainError } from './domain.error';

export class InvalidTransactionError extends DomainError {
  override readonly code = 'INVALID_TRANSACTION';
}
