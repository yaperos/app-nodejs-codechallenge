import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { TransactionCache } from '../domain/ports/transaction-cache.js';
import type { TransactionRepository } from '../domain/ports/transaction.repository.js';
import { TRANSACTION_STATUS_ID } from '../domain/transaction-status.js';
import type { TransactionView } from '../domain/transaction-view.js';
import { ApplyFraudDecisionUseCase } from './apply-fraud-decision.use-case.js';
import { CACHE_TTL_SECONDS } from './transaction-cache.policy.js';

const TRANSACTION_ID = '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e';
const APPROVED_VIEW: TransactionView = {
  transaction_external_id: TRANSACTION_ID,
  transaction_type_name: 'Transferencia',
  transaction_status_name: 'approved',
  value: '120.00',
  created_at: '2026-12-06T12:00:00.000Z',
};

function setup(updated: boolean) {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(),
    findView: jest.fn<TransactionRepository['findView']>(() => Promise.resolve(APPROVED_VIEW)),
    findByIdempotencyKey: jest.fn<TransactionRepository['findByIdempotencyKey']>(),
    updateStatusIfPending: jest.fn<TransactionRepository['updateStatusIfPending']>(() =>
      Promise.resolve(updated),
    ),
  };
  const cache = {
    get: jest.fn<TransactionCache['get']>(),
    setIfAbsent: jest.fn<TransactionCache['setIfAbsent']>(),
    refreshIfPresent: jest.fn<TransactionCache['refreshIfPresent']>(() => Promise.resolve()),
  };
  const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return {
    repository,
    cache,
    log,
    warn,
    useCase: new ApplyFraudDecisionUseCase(repository, cache),
  };
}

describe('ApplyFraudDecisionUseCase', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['approved', TRANSACTION_STATUS_ID.APPROVED],
    ['rejected', TRANSACTION_STATUS_ID.REJECTED],
  ] as const)('maps an %s decision to its status', async (decision, status_id) => {
    const { repository, useCase } = setup(true);

    await useCase.execute({ transaction_external_id: TRANSACTION_ID, decision });

    expect(repository.updateStatusIfPending).toHaveBeenCalledWith(TRANSACTION_ID, status_id);
  });

  it('refreshes the cached entry (if any) with the new status and the long TTL', async () => {
    const { cache, useCase } = setup(true);

    await useCase.execute({ transaction_external_id: TRANSACTION_ID, decision: 'approved' });

    expect(cache.refreshIfPresent).toHaveBeenCalledWith(APPROVED_VIEW, CACHE_TTL_SECONDS.final);
  });

  it('does not fail nor touch the cache when nothing is updated', async () => {
    const { cache, log, useCase } = setup(false);

    await expect(
      useCase.execute({ transaction_external_id: TRANSACTION_ID, decision: 'approved' }),
    ).resolves.toBeUndefined();
    expect(cache.refreshIfPresent).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ transaction_external_id: TRANSACTION_ID }),
    );
  });

  it('does not fail when the cache cannot be refreshed: the status is already stored', async () => {
    const { cache, warn, useCase } = setup(true);
    cache.refreshIfPresent.mockRejectedValueOnce(new Error('Connection is closed.'));

    await expect(
      useCase.execute({ transaction_external_id: TRANSACTION_ID, decision: 'rejected' }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ transaction_external_id: TRANSACTION_ID }),
    );
  });
});
