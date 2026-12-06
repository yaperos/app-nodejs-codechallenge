import { NotFoundException } from '@nestjs/common';
import { CreateTransactionUseCase } from './create-transaction.use-case';
import { GetTransactionUseCase } from './get-transaction.use-case';
import { UpdateTransactionStatusUseCase } from './update-transaction-status.use-case';
import { Transaction, TransactionStatus } from '../../domain/transaction';
import type { TransactionRepositoryPort } from '../../ports/transaction-repository.port';
import type { TransactionCachePort } from '../../ports/transaction-cache.port';

describe('Transaction use cases', () => {
  let repository: jest.Mocked<TransactionRepositoryPort>;
  let cache: jest.Mocked<TransactionCachePort>;

  beforeEach(() => {
    repository = {
      createWithOutbox: jest.fn().mockResolvedValue(undefined),
      findByExternalId: jest.fn(),
      updateStatusIfPending: jest.fn().mockResolvedValue(undefined),
    };
    cache = {
      getFinal: jest.fn().mockResolvedValue(null),
      setFinal: jest.fn().mockResolvedValue(undefined),
    };
  });

  it('creates a pending transaction and atomically queues its created event', async () => {
    const useCase = new CreateTransactionUseCase(repository);
    const result = await useCase.execute({
      accountExternalIdDebit: 'a50deaa8-8ee3-47d3-9f02-2016b44b5691',
      accountExternalIdCredit: 'c5fef584-d9dc-43f8-9f11-67533248db22',
      tranferTypeId: 1,
      value: 120,
    });

    expect(result.transactionExternalId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(result.status).toBe(TransactionStatus.PENDING);
    expect(repository.createWithOutbox).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionExternalId: result.transactionExternalId,
        value: 120,
        status: TransactionStatus.PENDING,
      }),
      expect.objectContaining({
        transactionExternalId: result.transactionExternalId,
        value: 120,
        createdAt: expect.any(String),
      }),
    );
  });

  it('assigns the Metropolitan recharge name to transfer type 4', async () => {
    const useCase = new CreateTransactionUseCase(repository);
    const result = await useCase.execute({
      accountExternalIdDebit: 'a50deaa8-8ee3-47d3-9f02-2016b44b5691',
      accountExternalIdCredit: 'c5fef584-d9dc-43f8-9f11-67533248db22',
      tranferTypeId: 4,
      value: 12,
    });

    expect(result.transactionTypeName).toBe('Recarga de Metropolitano');
  });

  it('returns a transaction found by its external id', async () => {
    const transaction: Transaction = {
      transactionExternalId: '3c30ea61-da4a-4751-8ae5-bf470c469365',
      accountExternalIdDebit: 'a50deaa8-8ee3-47d3-9f02-2016b44b5691',
      accountExternalIdCredit: 'c5fef584-d9dc-43f8-9f11-67533248db22',
      transferTypeId: 1,
      transactionTypeName: 'transfer',
      value: 120,
      status: TransactionStatus.APPROVED,
      createdAt: new Date('2026-12-06T00:00:00.000Z'),
    };
    repository.findByExternalId.mockResolvedValue(transaction);

    await expect(new GetTransactionUseCase(repository, cache).execute(transaction.transactionExternalId))
      .resolves.toBe(transaction);
    expect(cache.setFinal).toHaveBeenCalledWith(transaction);
  });

  it('returns final transactions from cache without querying PostgreSQL', async () => {
    const transaction: Transaction = {
      transactionExternalId: '3c30ea61-da4a-4751-8ae5-bf470c469365',
      accountExternalIdDebit: 'a50deaa8-8ee3-47d3-9f02-2016b44b5691',
      accountExternalIdCredit: 'c5fef584-d9dc-43f8-9f11-67533248db22',
      transferTypeId: 1,
      transactionTypeName: 'Yapeo',
      value: 120,
      status: TransactionStatus.APPROVED,
      createdAt: new Date('2026-12-06T00:00:00.000Z'),
    };
    cache.getFinal.mockResolvedValue(transaction);

    await expect(new GetTransactionUseCase(repository, cache).execute(transaction.transactionExternalId))
      .resolves.toBe(transaction);
    expect(repository.findByExternalId).not.toHaveBeenCalled();
  });

  it('does not cache pending transactions', async () => {
    const transaction: Transaction = {
      transactionExternalId: '3c30ea61-da4a-4751-8ae5-bf470c469365',
      accountExternalIdDebit: 'a50deaa8-8ee3-47d3-9f02-2016b44b5691',
      accountExternalIdCredit: 'c5fef584-d9dc-43f8-9f11-67533248db22',
      transferTypeId: 1,
      transactionTypeName: 'Yapeo',
      value: 120,
      status: TransactionStatus.PENDING,
      createdAt: new Date('2026-12-06T00:00:00.000Z'),
    };
    repository.findByExternalId.mockResolvedValue(transaction);

    await new GetTransactionUseCase(repository, cache).execute(transaction.transactionExternalId);

    expect(cache.setFinal).not.toHaveBeenCalled();
  });

  it('throws not found when the external id does not exist', async () => {
    repository.findByExternalId.mockResolvedValue(null);

    await expect(new GetTransactionUseCase(repository, cache).execute('missing-id'))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('delegates status changes to the repository port', async () => {
    const transaction: Transaction = {
      transactionExternalId: '3c30ea61-da4a-4751-8ae5-bf470c469365',
      accountExternalIdDebit: 'a50deaa8-8ee3-47d3-9f02-2016b44b5691',
      accountExternalIdCredit: 'c5fef584-d9dc-43f8-9f11-67533248db22',
      transferTypeId: 1,
      transactionTypeName: 'Yapeo',
      value: 120,
      status: TransactionStatus.REJECTED,
      createdAt: new Date('2026-12-06T00:00:00.000Z'),
    };
    repository.findByExternalId.mockResolvedValue(transaction);

    const useCase = new UpdateTransactionStatusUseCase(repository, cache);
    await useCase.execute('3c30ea61-da4a-4751-8ae5-bf470c469365', TransactionStatus.REJECTED);

    expect(repository.updateStatusIfPending).toHaveBeenCalledWith(
      '3c30ea61-da4a-4751-8ae5-bf470c469365',
      TransactionStatus.REJECTED,
    );
    expect(cache.setFinal).toHaveBeenCalledWith(transaction);
  });
});
