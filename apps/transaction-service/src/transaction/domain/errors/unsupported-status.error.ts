import { DomainError } from './domain.error';

export class UnsupportedStatusError extends DomainError {
  override readonly code = 'UNSUPPORTED_STATUS';

  constructor(readonly status: string) {
    super(`status ${status} is not a valid validation result (expected approved or rejected)`);
  }
}
