import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { TransactionCache } from '../domain/ports/transaction-cache.js';
import type { TransactionCatalog } from '../domain/ports/transaction-catalog.js';
import type { TransactionRepository } from '../domain/ports/transaction.repository.js';
import type { TransactionView } from '../domain/transaction-view.js';
import { GetTransactionUseCase } from './get-transaction.use-case.js';
import { CACHE_TTL_SECONDS } from './transaction-cache.policy.js';

const PENDING_VIEW: TransactionView = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  transaction_type_name: 'Transferencia',
  transaction_status_name: 'pending',
  value: '120.00',
  created_at: '2026-12-06T12:00:00.000Z',
};
const APPROVED_VIEW: TransactionView = { ...PENDING_VIEW, transaction_status_name: 'approved' };
const ID = PENDING_VIEW.transaction_external_id;

function setup(options: { stored?: TransactionView | null; cached?: TransactionView | null }) {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(),
    findView: jest.fn<TransactionRepository['findView']>(() =>
      Promise.resolve(options.stored ?? null),
    ),
    findByIdempotencyKey: jest.fn<TransactionRepository['findByIdempotencyKey']>(),
    updateStatusIfPending: jest.fn<TransactionRepository['updateStatusIfPending']>(),
  };
  const cache = {
    get: jest.fn<TransactionCache['get']>(() => Promise.resolve(options.cached ?? null)),
    setIfAbsent: jest.fn<TransactionCache['setIfAbsent']>(() => Promise.resolve()),
    refreshIfPresent: jest.fn<TransactionCache['refreshIfPresent']>(),
  };
  const catalog: TransactionCatalog = {
    findTypeName: () => 'Transferencia',
    statusName: () => 'pending',
  };
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return {
    repository,
    cache,
    warn,
    useCase: new GetTransactionUseCase(repository, cache, catalog),
  };
}

describe('GetTransactionUseCase', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns a cached transaction without querying the database', async () => {
    const { repository, useCase } = setup({ cached: APPROVED_VIEW });

    await expect(useCase.execute(ID)).resolves.toEqual(APPROVED_VIEW);
    expect(repository.findView).not.toHaveBeenCalled();
  });

  it('on a miss reads the database and caches a pending transaction with the short TTL', async () => {
    const { cache, useCase } = setup({ stored: PENDING_VIEW });

    await expect(useCase.execute(ID)).resolves.toEqual(PENDING_VIEW);
    expect(cache.setIfAbsent).toHaveBeenCalledWith(PENDING_VIEW, CACHE_TTL_SECONDS.pending);
  });

  it('caches a transaction with a final status with the long TTL', async () => {
    const { cache, useCase } = setup({ stored: APPROVED_VIEW });

    await useCase.execute(ID);

    expect(cache.setIfAbsent).toHaveBeenCalledWith(APPROVED_VIEW, CACHE_TTL_SECONDS.final);
  });

  it('returns null for an unknown transaction without caching anything', async () => {
    const { cache, useCase } = setup({ stored: null });

    await expect(useCase.execute(ID)).resolves.toBeNull();
    expect(cache.setIfAbsent).not.toHaveBeenCalled();
  });

  it('reads the database when the cache is unavailable', async () => {
    const { cache, warn, useCase } = setup({ stored: PENDING_VIEW });
    cache.get.mockRejectedValueOnce(new Error('Connection is closed.'));
    cache.setIfAbsent.mockRejectedValueOnce(new Error('Connection is closed.'));

    await expect(useCase.execute(ID)).resolves.toEqual(PENDING_VIEW);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  describe('cache stampede (single-flight)', () => {
    it('shares one database read and one cache fill among concurrent misses of a transaction', async () => {
      const { repository, cache, useCase } = setup({ stored: PENDING_VIEW });
      let completeRead: (view: TransactionView) => void = () => undefined;
      repository.findView.mockReturnValueOnce(
        new Promise((resolve) => {
          completeRead = resolve;
        }),
      );

      const requests = Array.from({ length: 100 }, () => useCase.execute(ID));
      // Let every request miss the cache before the database answers.
      await new Promise((resolve) => setImmediate(resolve));
      completeRead(PENDING_VIEW);

      await expect(Promise.all(requests)).resolves.toEqual(Array(100).fill(PENDING_VIEW));
      expect(cache.get).toHaveBeenCalledTimes(100);
      expect(repository.findView).toHaveBeenCalledTimes(1);
      expect(cache.setIfAbsent).toHaveBeenCalledTimes(1);
    });

    it('reads each transaction separately', async () => {
      const { repository, useCase } = setup({ stored: PENDING_VIEW });

      await Promise.all([useCase.execute(ID), useCase.execute(crypto.randomUUID())]);

      expect(repository.findView).toHaveBeenCalledTimes(2);
    });
  });
});
