import { Decimal } from 'decimal.js';
import { Transaction, type NewTransaction } from './transaction.js';
import { InvalidTransactionValueError } from './transaction.errors.js';
import { TRANSACTION_STATUS_ID } from './transaction-status.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function newTransaction(value: string): NewTransaction {
  return {
    account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
    account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    transaction_type_id: 1,
    value: new Decimal(value),
  };
}

describe('Transaction', () => {
  describe('create', () => {
    it('is born pending with a generated UUIDv7 and the creation time', () => {
      const before = Date.now();
      const transaction = Transaction.create(newTransaction('120'));

      expect(transaction.transaction_external_id).toMatch(UUID_V7);
      expect(transaction.transaction_status_id).toBe(TRANSACTION_STATUS_ID.PENDING);
      expect(transaction.created_at.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('generates a different id for each transaction', () => {
      const first = Transaction.create(newTransaction('1'));
      const second = Transaction.create(newTransaction('1'));

      expect(first.transaction_external_id).not.toBe(second.transaction_external_id);
    });

    it.each(['0.01', '1000', '1000.01', '999999999999.99'])('accepts %s', (value) => {
      expect(() => Transaction.create(newTransaction(value))).not.toThrow();
    });

    it.each([
      ['zero', '0'],
      ['a negative value', '-5'],
      ['more than 2 decimals', '1.135'],
      ['a value above the maximum', '1000000000000'],
    ])('rejects %s', (_case, value) => {
      expect(() => Transaction.create(newTransaction(value))).toThrow(InvalidTransactionValueError);
    });
  });

  describe('toCreatedEvent', () => {
    it('describes the transaction with the value as a 2-decimal string and an ISO date', () => {
      const transaction = Transaction.create(newTransaction('1000.1'));

      expect(transaction.toCreatedEvent()).toEqual({
        transaction_external_id: transaction.transaction_external_id,
        account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
        account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        transaction_type_id: 1,
        value: '1000.10',
        created_at: transaction.created_at.toISOString(),
      });
    });
  });
});
