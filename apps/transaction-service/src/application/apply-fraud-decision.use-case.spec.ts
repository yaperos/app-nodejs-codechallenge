import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { TransactionRepository } from '../domain/ports/transaction.repository.js';
import { TRANSACTION_STATUS_ID } from '../domain/transaction-status.js';
import { ApplyFraudDecisionUseCase } from './apply-fraud-decision.use-case.js';

const TRANSACTION_ID = '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e';

function setup(updated: boolean) {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(),
    findView: jest.fn<TransactionRepository['findView']>(),
    updateStatusIfPending: jest.fn<TransactionRepository['updateStatusIfPending']>(() =>
      Promise.resolve(updated),
    ),
  };
  const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  return { repository, log, useCase: new ApplyFraudDecisionUseCase(repository) };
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

  it('does not fail when nothing is updated (duplicate decision or final status)', async () => {
    const { log, useCase } = setup(false);

    await expect(
      useCase.execute({ transaction_external_id: TRANSACTION_ID, decision: 'approved' }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ transaction_external_id: TRANSACTION_ID }),
    );
  });
});
