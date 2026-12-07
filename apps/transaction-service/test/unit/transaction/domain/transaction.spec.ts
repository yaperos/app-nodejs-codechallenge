import {
  DomainError,
  InvalidStatusTransitionError,
  InvalidTransactionError,
} from '../../../../src/transaction/domain/errors';
import {
  CreateTransactionProps,
  MAX_TRANSACTION_VALUE,
  Transaction,
} from '../../../../src/transaction/domain/transaction';
import { TransactionStatus } from '../../../../src/transaction/domain/transaction-status';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const validInput = (overrides: Partial<CreateTransactionProps> = {}): CreateTransactionProps => ({
  accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
  accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  transactionTypeId: 1,
  value: 120,
  ...overrides,
});

describe('Transaction', () => {
  const createdAt = new Date('2026-12-05T15:00:00.000Z');

  beforeEach(() => {
    jest.useFakeTimers({ now: createdAt });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('create', () => {
    it('starts pending, with a fresh UUID v7 and the given data', () => {
      const tx = Transaction.create(validInput());

      expect(tx.transactionExternalId).toMatch(UUID_V7);
      expect(tx.status).toBe(TransactionStatus.PENDING);
      expect(tx.isFinal()).toBe(false);
      expect(tx).toMatchObject(validInput());
      expect(tx.transactionTypeName).toBeUndefined();
      expect(tx.createdAt).toEqual(createdAt);
      expect(tx.updatedAt).toEqual(createdAt);
    });

    it('assigns a different id to each transaction', () => {
      const ids = new Set(
        Array.from({ length: 50 }, () => Transaction.create(validInput()).transactionExternalId),
      );

      expect(ids.size).toBe(50);
    });

    it.each([0.01, 1000, 1000.5, 120.1, 0.29, MAX_TRANSACTION_VALUE])(
      'accepts value %p',
      (value) => {
        expect(Transaction.create(validInput({ value })).value).toBe(value);
      },
    );

    it.each([
      [0, 'greater than 0'],
      [-5, 'greater than 0'],
      [Number.NaN, 'greater than 0'],
      [Number.POSITIVE_INFINITY, 'greater than 0'],
      [0.001, '2 decimal places'],
      [10.123, '2 decimal places'],
      [1e-7, '2 decimal places'],
      [MAX_TRANSACTION_VALUE + 1, 'must not exceed'],
    ])('rejects value %p (%s)', (value, message) => {
      expect(() => Transaction.create(validInput({ value }))).toThrow(
        new RegExp(`value .*${message}`),
      );
      expect(() => Transaction.create(validInput({ value }))).toThrow(InvalidTransactionError);
    });

    it('rejects the same account on both sides', () => {
      const account = '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c';

      expect(() =>
        Transaction.create(
          validInput({ accountExternalIdDebit: account, accountExternalIdCredit: account }),
        ),
      ).toThrow('accountExternalIdDebit and accountExternalIdCredit must be different');
    });

    it('treats UUIDs that differ only in case as the same account', () => {
      const account = '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c';

      expect(() =>
        Transaction.create(
          validInput({
            accountExternalIdDebit: account,
            accountExternalIdCredit: account.toUpperCase(),
          }),
        ),
      ).toThrow(InvalidTransactionError);
    });

    it('keeps account ids in lowercase, the form the database returns', () => {
      const tx = Transaction.create(
        validInput({
          accountExternalIdDebit: '3F2B8C1A-6D4E-4F7A-9B0C-1D2E3F4A5B6C',
          accountExternalIdCredit: '9A8B7C6D-5E4F-4A3B-8C2D-1E0F9A8B7C6D',
        }),
      );

      expect(tx.accountExternalIdDebit).toBe('3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c');
      expect(tx.accountExternalIdCredit).toBe('9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d');
    });

    it.each(['accountExternalIdDebit', 'accountExternalIdCredit'] as const)(
      'rejects a %s that is not a UUID',
      (field) => {
        expect(() => Transaction.create(validInput({ [field]: 'not-a-uuid' }))).toThrow(
          `${field} must be a UUID`,
        );
      },
    );

    it.each([0, -1, 1.5, Number.NaN])('rejects transactionTypeId %p', (transactionTypeId) => {
      expect(() => Transaction.create(validInput({ transactionTypeId }))).toThrow(
        'transactionTypeId must be a positive integer',
      );
    });
  });

  describe('status transitions', () => {
    const later = new Date('2026-12-05T15:00:02.000Z');

    it('approves a pending transaction', () => {
      const tx = Transaction.create(validInput());
      jest.setSystemTime(later);

      tx.approve();

      expect(tx.status).toBe(TransactionStatus.APPROVED);
      expect(tx.isFinal()).toBe(true);
      expect(tx.updatedAt).toEqual(later);
      expect(tx.createdAt).toEqual(createdAt);
    });

    it('rejects a pending transaction', () => {
      const tx = Transaction.create(validInput());
      jest.setSystemTime(later);

      tx.reject();

      expect(tx.status).toBe(TransactionStatus.REJECTED);
      expect(tx.isFinal()).toBe(true);
      expect(tx.updatedAt).toEqual(later);
    });

    it.each([
      ['approve', 'approve', TransactionStatus.APPROVED],
      ['approve', 'reject', TransactionStatus.APPROVED],
      ['reject', 'approve', TransactionStatus.REJECTED],
      ['reject', 'reject', TransactionStatus.REJECTED],
    ] as const)('refuses to %s and then %s', (first, second, finalStatus) => {
      const tx = Transaction.create(validInput());
      tx[first]();
      const updatedAt = tx.updatedAt;
      jest.setSystemTime(later);

      expect(() => tx[second]()).toThrow(InvalidStatusTransitionError);
      expect(tx.status).toBe(finalStatus);
      expect(tx.updatedAt).toBe(updatedAt);
    });

    it('describes the refused transition in the error', () => {
      const tx = Transaction.create(validInput());
      tx.reject();

      let error: unknown;
      try {
        tx.approve();
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(DomainError);
      expect(error).toMatchObject({
        name: 'InvalidStatusTransitionError',
        code: 'INVALID_STATUS_TRANSITION',
        transactionExternalId: tx.transactionExternalId,
        from: TransactionStatus.REJECTED,
        to: TransactionStatus.APPROVED,
        message: `transaction ${tx.transactionExternalId} cannot change from rejected to approved`,
      });
    });
  });

  describe('restore', () => {
    it('rebuilds a stored transaction as is, without a new id', () => {
      const stored = {
        ...validInput({ value: 2500 }),
        transactionExternalId: 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21',
        transactionTypeName: 'IMMEDIATE',
        status: TransactionStatus.REJECTED,
        createdAt,
        updatedAt: new Date('2026-12-05T15:00:01.000Z'),
      };

      const tx = Transaction.restore(stored);

      expect(tx).toMatchObject(stored);
      expect(tx.isFinal()).toBe(true);
    });

    it('lets a restored pending transaction be approved', () => {
      const tx = Transaction.restore({
        ...validInput(),
        transactionExternalId: 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21',
        status: TransactionStatus.PENDING,
        createdAt,
        updatedAt: createdAt,
      });

      tx.approve();

      expect(tx.status).toBe(TransactionStatus.APPROVED);
    });
  });
});
