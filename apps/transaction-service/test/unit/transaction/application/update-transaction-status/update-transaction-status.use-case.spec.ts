import { UnsupportedStatusError } from '../../../../../src/transaction/domain/errors';
import { Transaction } from '../../../../../src/transaction/domain/transaction';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { InMemoryTransactionCache } from '../../../../doubles/in-memory-transaction.cache';
import { InMemoryTransactionRepository } from '../../../../doubles/in-memory-transaction.repository';
import {
  StatusUpdateOutcome,
  UpdateTransactionStatusCommand,
} from '../../../../../src/transaction/application/update-transaction-status/update-transaction-status.command';
import { UpdateTransactionStatusUseCase } from '../../../../../src/transaction/application/update-transaction-status/update-transaction-status.use-case';

const MISSING_ID = 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21';

describe('UpdateTransactionStatusUseCase', () => {
  let transactions: InMemoryTransactionRepository;
  let cache: InMemoryTransactionCache;
  let useCase: UpdateTransactionStatusUseCase;
  let transactionExternalId: string;

  const command = (
    overrides: Partial<UpdateTransactionStatusCommand> = {},
  ): UpdateTransactionStatusCommand => ({
    transactionExternalId,
    status: TransactionStatus.APPROVED,
    eventId: '0a9b8c7d-6e5f-4a3b-8c1d-2e3f4a5b6c7d',
    ...overrides,
  });

  const currentStatus = async (): Promise<TransactionStatus | undefined> =>
    (await transactions.findByExternalId(transactionExternalId))?.status;

  beforeEach(async () => {
    transactions = new InMemoryTransactionRepository();
    cache = new InMemoryTransactionCache();
    useCase = new UpdateTransactionStatusUseCase(transactions, cache);
    const stored = await transactions.save(
      Transaction.create({
        accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
        accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        transactionTypeId: 1,
        value: 1500,
      }),
    );
    transactionExternalId = stored.transactionExternalId;
  });

  it('approves a pending transaction', async () => {
    const result = await useCase.execute(command());

    expect(result).toEqual({
      outcome: StatusUpdateOutcome.UPDATED,
      currentStatus: TransactionStatus.APPROVED,
    });
    expect(await currentStatus()).toBe(TransactionStatus.APPROVED);
  });

  it('rejects a pending transaction and records the reason, event id and time', async () => {
    const changedAt = new Date('2026-12-05T15:00:02.000Z');
    jest.useFakeTimers({ now: changedAt });

    try {
      const result = await useCase.execute(
        command({ status: TransactionStatus.REJECTED, reason: 'value exceeds limit of 1000' }),
      );

      expect(result.outcome).toBe(StatusUpdateOutcome.UPDATED);
      const stored = await transactions.findByExternalId(transactionExternalId);
      expect(stored?.status).toBe(TransactionStatus.REJECTED);
      expect(stored?.updatedAt).toEqual(changedAt);
      expect(transactions.history).toEqual([
        {
          transactionExternalId,
          from: TransactionStatus.PENDING,
          to: TransactionStatus.REJECTED,
          reason: 'value exceeds limit of 1000',
          eventId: '0a9b8c7d-6e5f-4a3b-8c1d-2e3f4a5b6c7d',
          changedAt,
        },
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ignores a redelivered event without raising an error', async () => {
    await useCase.execute(command());

    const result = await useCase.execute(command());

    expect(result).toEqual({
      outcome: StatusUpdateOutcome.ALREADY_FINAL,
      currentStatus: TransactionStatus.APPROVED,
    });
    expect(transactions.history).toHaveLength(1);
  });

  it('keeps the first final status when a conflicting event arrives later', async () => {
    await useCase.execute(command({ status: TransactionStatus.REJECTED }));

    const result = await useCase.execute(
      command({
        status: TransactionStatus.APPROVED,
        eventId: 'f1e2d3c4-b5a6-4978-8a6b-5c4d3e2f1a0b',
      }),
    );

    expect(result).toEqual({
      outcome: StatusUpdateOutcome.ALREADY_FINAL,
      currentStatus: TransactionStatus.REJECTED,
    });
    expect(await currentStatus()).toBe(TransactionStatus.REJECTED);
  });

  it('ignores an event for an unknown transaction without raising an error', async () => {
    const result = await useCase.execute(command({ transactionExternalId: MISSING_ID }));

    expect(result).toEqual({ outcome: StatusUpdateOutcome.NOT_FOUND });
  });

  it('removes the cached copy when the status changes', async () => {
    await useCase.execute(command());

    expect(cache.deleted).toEqual([transactionExternalId]);
  });

  it('leaves the cache alone when nothing changes', async () => {
    await useCase.execute(command());
    await useCase.execute(command());
    await useCase.execute(command({ transactionExternalId: MISSING_ID }));

    expect(cache.deleted).toEqual([transactionExternalId]);
  });

  it('skips the extra read when the update succeeds', async () => {
    const find = jest.spyOn(transactions, 'findByExternalId');

    await useCase.execute(command());

    expect(find).not.toHaveBeenCalled();
  });

  it.each([TransactionStatus.PENDING, 'cancelled'])(
    'refuses status %p as a malformed result, without touching the repository',
    async (status) => {
      const update = jest.spyOn(transactions, 'updateStatusIfPending');

      await expect(
        useCase.execute(command({ status: status as TransactionStatus })),
      ).rejects.toThrow(UnsupportedStatusError);
      expect(update).not.toHaveBeenCalled();
      expect(await currentStatus()).toBe(TransactionStatus.PENDING);
    },
  );
});
