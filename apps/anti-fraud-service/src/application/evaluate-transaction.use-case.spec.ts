import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import { DECISION, FraudDecision, type Decision } from '../domain/fraud-decision.js';
import type { FraudEvaluator } from '../domain/fraud-evaluator.js';
import type { EventPublisher } from '../domain/ports/event-publisher.js';
import type { FraudDecisionRepository } from '../domain/ports/fraud-decision.repository.js';
import type { TransactionToEvaluate } from '../domain/transaction-to-evaluate.js';
import { EvaluateTransactionUseCase } from './evaluate-transaction.use-case.js';

const TRANSACTION: TransactionToEvaluate = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transaction_type_id: 1,
  value: new Decimal('120'),
  created_at: '2026-12-06T12:00:00.000Z',
};

function decision(verdict: Decision, rules_version = '1.0.0'): FraudDecision {
  return new FraudDecision({
    transaction_external_id: TRANSACTION.transaction_external_id,
    decision: verdict,
    reasons: [],
    rules_version,
    evaluated_payload: {},
    decided_at: new Date('2026-12-06T12:00:01.000Z'),
  });
}

function setup(options: { existing?: FraudDecision; stored?: FraudDecision } = {}) {
  const evaluated = decision(DECISION.APPROVED);
  const repository = {
    findByTransactionId: jest.fn<FraudDecisionRepository['findByTransactionId']>(() =>
      Promise.resolve(options.existing ?? null),
    ),
    saveIfAbsent: jest.fn<FraudDecisionRepository['saveIfAbsent']>((candidate) =>
      Promise.resolve(options.stored ?? candidate),
    ),
  };
  const evaluator = { evaluate: jest.fn(() => evaluated) };
  const publisher = { publish: jest.fn<EventPublisher['publish']>(() => Promise.resolve()) };
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

  const useCase = new EvaluateTransactionUseCase(
    repository,
    evaluator as unknown as FraudEvaluator,
    publisher,
  );
  return { repository, evaluator, publisher, evaluated, useCase };
}

describe('EvaluateTransactionUseCase', () => {
  afterEach(() => jest.restoreAllMocks());

  it('evaluates a new transaction, stores the decision and publishes it', async () => {
    const { repository, evaluator, publisher, evaluated, useCase } = setup();

    await expect(useCase.execute(TRANSACTION)).resolves.toBe(evaluated);

    expect(evaluator.evaluate).toHaveBeenCalledWith(TRANSACTION);
    expect(repository.saveIfAbsent).toHaveBeenCalledWith(evaluated);
    expect(publisher.publish).toHaveBeenCalledWith({
      topic: TOPICS.TRANSACTION_EVALUATED,
      key: TRANSACTION.transaction_external_id,
      payload: evaluated.toEvaluatedEvent(),
    });
  });

  it('does not re-evaluate an already decided transaction and re-emits its decision', async () => {
    const existing = decision(DECISION.REJECTED, '0.9.0');
    const { repository, evaluator, publisher, useCase } = setup({ existing });

    await expect(useCase.execute(TRANSACTION)).resolves.toBe(existing);

    expect(evaluator.evaluate).not.toHaveBeenCalled();
    expect(repository.saveIfAbsent).not.toHaveBeenCalled();
    expect(publisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ payload: existing.toEvaluatedEvent() }),
    );
  });

  it('publishes the decision of the instance that won a concurrent evaluation', async () => {
    const winner = decision(DECISION.REJECTED);
    const { publisher, useCase } = setup({ stored: winner });

    await expect(useCase.execute(TRANSACTION)).resolves.toBe(winner);

    expect(publisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ payload: winner.toEvaluatedEvent() }),
    );
  });
});
