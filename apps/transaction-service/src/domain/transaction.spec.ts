import { Decimal } from 'decimal.js';
import { Transaction, type NewTransaction } from './transaction.js';
import { InvalidTransactionValueError } from './transaction.errors.js';
import { TRANSACTION_STATUS_ID } from './transaction-status.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function newTransaction(value: string): NewTransaction {
  return {
    accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
    accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    transactionTypeId: 1,
    value: new Decimal(value),
  };
}

describe('Transaction', () => {
  describe('create', () => {
    it('is born pending with a generated UUIDv7 and the creation time', () => {
      const before = Date.now();
      const transaction = Transaction.create(newTransaction('120'));

      expect(transaction.transactionExternalId).toMatch(UUID_V7);
      expect(transaction.transactionStatusId).toBe(TRANSACTION_STATUS_ID.PENDING);
      expect(transaction.createdAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('generates a different id for each transaction', () => {
      const first = Transaction.create(newTransaction('1'));
      const second = Transaction.create(newTransaction('1'));

      expect(first.transactionExternalId).not.toBe(second.transactionExternalId);
    });

    // Business rules (e.g. a positive value) are validated by the originating system.
    it.each(['0', '-5', '0.01', '1000', '1000.01', '999999999999.99', '-999999999999.99'])(
      'accepts %s',
      (value) => {
        expect(() => Transaction.create(newTransaction(value))).not.toThrow();
      },
    );

    it.each([
      ['more than 2 decimals', '1.135'],
      ['a value above the storage range', '1000000000000'],
      ['a value below the storage range', '-1000000000000'],
    ])('rejects %s, which does not fit NUMERIC(14,2)', (_case, value) => {
      expect(() => Transaction.create(newTransaction(value))).toThrow(InvalidTransactionValueError);
    });
  });

  describe('toCreatedEvent', () => {
    it('describes the transaction with the value as a 2-decimal string and an ISO date', () => {
      const transaction = Transaction.create(newTransaction('1000.1'));

      expect(transaction.toCreatedEvent()).toEqual({
        transactionExternalId: transaction.transactionExternalId,
        accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
        accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        transactionTypeId: 1,
        value: '1000.10',
        createdAt: transaction.createdAt.toISOString(),
      });
    });
  });
});
