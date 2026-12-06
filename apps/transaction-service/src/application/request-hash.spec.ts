import { Decimal } from 'decimal.js';
import type { NewTransaction } from '../domain/transaction.js';
import { requestHash } from './request-hash.js';

const REQUEST: NewTransaction = {
  accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transactionTypeId: 1,
  value: new Decimal('120'),
};

describe('requestHash', () => {
  it('is a SHA-256 hex digest', () => {
    expect(requestHash(REQUEST)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['the same value with trailing zeros', { value: new Decimal('120.00') }],
    [
      'upper-case UUIDs',
      {
        accountExternalIdDebit: REQUEST.accountExternalIdDebit.toUpperCase(),
        accountExternalIdCredit: REQUEST.accountExternalIdCredit.toUpperCase(),
      },
    ],
  ])('is the same for %s', (_case, changes) => {
    expect(requestHash({ ...REQUEST, ...changes })).toBe(requestHash(REQUEST));
  });

  it('does not depend on the order of the fields', () => {
    const reordered: NewTransaction = {
      value: REQUEST.value,
      transactionTypeId: REQUEST.transactionTypeId,
      accountExternalIdCredit: REQUEST.accountExternalIdCredit,
      accountExternalIdDebit: REQUEST.accountExternalIdDebit,
    };

    expect(requestHash(reordered)).toBe(requestHash(REQUEST));
  });

  it.each([
    ['another value', { value: new Decimal('120.01') }],
    ['another debit account', { accountExternalIdDebit: crypto.randomUUID() }],
    ['another credit account', { accountExternalIdCredit: crypto.randomUUID() }],
    ['another transaction type', { transactionTypeId: 2 }],
  ])('changes with %s', (_case, changes) => {
    expect(requestHash({ ...REQUEST, ...changes })).not.toBe(requestHash(REQUEST));
  });
});
