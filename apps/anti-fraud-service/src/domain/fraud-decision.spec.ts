import { DECISION, FraudDecision } from './fraud-decision.js';

describe('FraudDecision', () => {
  it('describes itself as a transaction-evaluated event', () => {
    const decision = new FraudDecision({
      transactionExternalId: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
      decision: DECISION.REJECTED,
      reasons: [{ rule: 'max_amount', message: 'too high' }],
      rulesVersion: '1.0.0',
      evaluatedPayload: { value: '1500.00' },
      decidedAt: new Date('2026-12-06T12:00:00.000Z'),
    });

    expect(decision.toEvaluatedEvent()).toEqual({
      transactionExternalId: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
      decision: 'rejected',
      rulesVersion: '1.0.0',
      decidedAt: '2026-12-06T12:00:00.000Z',
    });
  });
});
