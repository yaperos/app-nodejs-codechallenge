import { TransactionNotFoundError } from '../../../../../src/transaction/domain/errors';
import { Transaction } from '../../../../../src/transaction/domain/transaction';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { InMemoryTransactionCache } from '../../../../doubles/in-memory-transaction.cache';
import { InMemoryTransactionRepository } from '../../../../doubles/in-memory-transaction.repository';
import { GetTransactionUseCase } from '../../../../../src/transaction/application/get-transaction/get-transaction.use-case';

const MISSING_ID = 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21';

describe('GetTransactionUseCase', () => {
  let transactions: InMemoryTransactionRepository;
  let cache: InMemoryTransactionCache;
  let useCase: GetTransactionUseCase;
  let stored: Transaction;

  beforeEach(async () => {
    transactions = new InMemoryTransactionRepository();
    cache = new InMemoryTransactionCache();
    useCase = new GetTransactionUseCase(transactions, cache);
    stored = await transactions.save(
      Transaction.create({
        accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
        accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        transactionTypeId: 1,
        value: 120,
      }),
    );
  });

  it('returns the transaction with its type name and current status', async () => {
    await transactions.updateStatusIfPending(
      stored.transactionExternalId,
      TransactionStatus.APPROVED,
      { eventId: '0a9b8c7d-6e5f-4a3b-8c1d-2e3f4a5b6c7d', changedAt: new Date() },
    );

    const result = await useCase.execute({ transactionExternalId: stored.transactionExternalId });

    expect(result).toEqual({
      transactionExternalId: stored.transactionExternalId,
      accountExternalIdDebit: stored.accountExternalIdDebit,
      accountExternalIdCredit: stored.accountExternalIdCredit,
      transactionTypeId: 1,
      transactionTypeName: 'IMMEDIATE',
      value: 120,
      status: TransactionStatus.APPROVED,
      createdAt: stored.createdAt,
      updatedAt: expect.any(Date),
    });
  });

  it('fails with TransactionNotFoundError for an unknown id, and caches nothing', async () => {
    await expect(useCase.execute({ transactionExternalId: MISSING_ID })).rejects.toThrow(
      new TransactionNotFoundError(MISSING_ID),
    );
    expect(cache.entries.size).toBe(0);
  });

  it('puts what it reads from the database in the cache', async () => {
    const result = await useCase.execute({ transactionExternalId: stored.transactionExternalId });

    expect(cache.entries.get(stored.transactionExternalId)).toEqual(result);
  });

  it('answers from the cache without reading the database', async () => {
    const first = await useCase.execute({ transactionExternalId: stored.transactionExternalId });
    const find = jest.spyOn(transactions, 'findByExternalId');

    const second = await useCase.execute({ transactionExternalId: stored.transactionExternalId });

    expect(second).toEqual(first);
    expect(find).not.toHaveBeenCalled();
  });

  it('reads the database when the cache has nothing, as when Redis is down', async () => {
    jest.spyOn(cache, 'get').mockResolvedValue(undefined);
    const find = jest.spyOn(transactions, 'findByExternalId');

    await useCase.execute({ transactionExternalId: stored.transactionExternalId });
    await useCase.execute({ transactionExternalId: stored.transactionExternalId });

    expect(find).toHaveBeenCalledTimes(2);
  });

  it('treats a transaction loaded without its type name as an adapter bug', async () => {
    jest.spyOn(transactions, 'findByExternalId').mockResolvedValue(
      Transaction.restore({
        accountExternalIdDebit: stored.accountExternalIdDebit,
        accountExternalIdCredit: stored.accountExternalIdCredit,
        transactionTypeId: 1,
        value: 120,
        transactionExternalId: stored.transactionExternalId,
        status: TransactionStatus.PENDING,
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      }),
    );

    const failure = useCase.execute({ transactionExternalId: stored.transactionExternalId });

    await expect(failure).rejects.toThrow('was loaded without its type name');
    await expect(failure).rejects.not.toBeInstanceOf(TransactionNotFoundError);
  });
});
