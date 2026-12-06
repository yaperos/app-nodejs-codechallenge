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
  transactionExternalId: TRANSACTION_ID,
  transactionTypeName: 'Transferencia',
  transactionStatusName: 'approved',
  value: '120.00',
  createdAt: '2026-12-06T12:00:00.000Z',
};

function setup(updated: boolean) {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(),
    findView: jest.fn<TransactionRepository['findView']>(),
    findByIdempotencyKey: jest.fn<TransactionRepository['findByIdempotencyKey']>(),
    updateStatusIfPending: jest.fn<TransactionRepository['updateStatusIfPending']>(() =>
      Promise.resolve(updated ? APPROVED_VIEW : null),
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
  ] as const)('maps an %s decision to its status', async (decision, statusId) => {
    const { repository, useCase } = setup(true);

    await useCase.execute({ transactionExternalId: TRANSACTION_ID, decision });

    expect(repository.updateStatusIfPending).toHaveBeenCalledWith(TRANSACTION_ID, statusId);
  });

  it('refreshes the cached entry (if any) with the updated view and the long TTL, without another read', async () => {
    const { repository, cache, useCase } = setup(true);

    await useCase.execute({ transactionExternalId: TRANSACTION_ID, decision: 'approved' });

    expect(cache.refreshIfPresent).toHaveBeenCalledWith(APPROVED_VIEW, CACHE_TTL_SECONDS.final);
    expect(repository.findView).not.toHaveBeenCalled();
  });

  it('does not fail nor touch the cache when nothing is updated, and warns about it', async () => {
    const { cache, warn, useCase } = setup(false);

    await expect(
      useCase.execute({ transactionExternalId: TRANSACTION_ID, decision: 'approved' }),
    ).resolves.toBeUndefined();
    expect(cache.refreshIfPresent).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ transactionExternalId: TRANSACTION_ID }),
    );
  });

  it('does not fail when the cache cannot be refreshed: the status is already stored', async () => {
    const { cache, warn, useCase } = setup(true);
    cache.refreshIfPresent.mockRejectedValueOnce(new Error('Connection is closed.'));

    await expect(
      useCase.execute({ transactionExternalId: TRANSACTION_ID, decision: 'rejected' }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ transactionExternalId: TRANSACTION_ID }),
    );
  });
});
