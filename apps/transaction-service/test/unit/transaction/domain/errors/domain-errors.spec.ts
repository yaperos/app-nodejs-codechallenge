import {
  DomainError,
  InvalidTransactionError,
  TransactionNotFoundError,
  TransactionTypeNotFoundError,
  UnsupportedStatusError,
} from '../../../../../src/transaction/domain/errors';

describe('domain errors', () => {
  it.each([
    [
      new TransactionNotFoundError('b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21'),
      'TransactionNotFoundError',
      'TRANSACTION_NOT_FOUND',
      'transaction b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21 does not exist',
    ],
    [
      new TransactionTypeNotFoundError(9),
      'TransactionTypeNotFoundError',
      'TRANSACTION_TYPE_NOT_FOUND',
      'transfer type 9 does not exist',
    ],
    [
      new InvalidTransactionError('value must be a number greater than 0'),
      'InvalidTransactionError',
      'INVALID_TRANSACTION',
      'value must be a number greater than 0',
    ],
    [
      new UnsupportedStatusError('pending'),
      'UnsupportedStatusError',
      'UNSUPPORTED_STATUS',
      'status pending is not a valid validation result (expected approved or rejected)',
    ],
  ])('%s exposes name, code and message', (error, name, code, message) => {
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name, code, message });
  });
});
