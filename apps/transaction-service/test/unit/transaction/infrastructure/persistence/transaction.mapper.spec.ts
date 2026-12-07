import { Transaction } from '../../../../../src/transaction/domain/transaction';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { decimalTransformer } from '../../../../../src/transaction/infrastructure/persistence/entities/decimal.transformer';
import type { TransactionOrmEntity } from '../../../../../src/transaction/infrastructure/persistence/entities';
import {
  toDomain,
  toPersistence,
} from '../../../../../src/transaction/infrastructure/persistence/transaction.mapper';
import {
  TransactionStatusId,
  toStatusId,
  toTransactionStatus,
} from '../../../../../src/transaction/infrastructure/persistence/transaction-status-id';

const row = (overrides: Partial<TransactionOrmEntity> = {}): TransactionOrmEntity => ({
  id: '42',
  transactionExternalId: '01a24879-e9a3-7f3d-a3ea-912ea96973d7',
  accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
  accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  transactionTypeId: 2,
  transactionType: { id: 2, name: 'DEFERRED', createdAt: new Date() },
  transactionStatusId: TransactionStatusId.REJECTED,
  value: 1500.25,
  createdAt: new Date('2026-12-05T15:00:00.000Z'),
  updatedAt: new Date('2026-12-05T15:00:02.000Z'),
  ...overrides,
});

describe('transaction mapper', () => {
  it('builds the domain transaction from a row, status from its fixed id', () => {
    const tx = toDomain(row());

    expect(tx).toMatchObject({
      transactionExternalId: '01a24879-e9a3-7f3d-a3ea-912ea96973d7',
      accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
      accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      transactionTypeId: 2,
      transactionTypeName: 'DEFERRED',
      value: 1500.25,
      status: TransactionStatus.REJECTED,
      createdAt: new Date('2026-12-05T15:00:00.000Z'),
      updatedAt: new Date('2026-12-05T15:00:02.000Z'),
    });
  });

  it('leaves the type name empty when the type relation was not loaded', () => {
    expect(toDomain(row({ transactionType: undefined })).transactionTypeName).toBeUndefined();
  });

  it('writes every column from the domain, timestamps included, and never the internal id', () => {
    const tx = Transaction.create({
      accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
      accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      transactionTypeId: 1,
      value: 120,
    });

    expect(toPersistence(tx)).toEqual({
      transactionExternalId: tx.transactionExternalId,
      accountExternalIdDebit: tx.accountExternalIdDebit,
      accountExternalIdCredit: tx.accountExternalIdCredit,
      transactionTypeId: 1,
      transactionStatusId: TransactionStatusId.PENDING,
      value: 120,
      createdAt: tx.createdAt,
      updatedAt: tx.updatedAt,
    });
  });

  it('survives a round trip', () => {
    const original = toDomain(row());

    expect(toDomain({ ...row(), ...toPersistence(original) })).toEqual(original);
  });
});

describe('TransactionStatusId', () => {
  it.each([
    [TransactionStatus.PENDING, 1],
    [TransactionStatus.APPROVED, 2],
    [TransactionStatus.REJECTED, 3],
  ])('maps %s to id %i and back', (status, id) => {
    expect(toStatusId(status)).toBe(id);
    expect(toTransactionStatus(id)).toBe(status);
  });

  it('fails loudly on an id the code does not know', () => {
    expect(() => toTransactionStatus(4)).toThrow(
      'transaction_status_id 4 has no matching TransactionStatus',
    );
  });
});

describe('decimalTransformer', () => {
  it('turns the string pg returns for numeric into a number', () => {
    expect(decimalTransformer.from('1500.25')).toBe(1500.25);
    expect(decimalTransformer.from('999999999999.99')).toBe(999_999_999_999.99);
  });

  it('keeps null for a null column', () => {
    expect(decimalTransformer.from(null)).toBeNull();
  });

  it('passes numbers through on the way in', () => {
    expect(decimalTransformer.to(10.5)).toBe(10.5);
  });
});
