import { DECISION, FraudDecision } from './fraud-decision.js';

describe('FraudDecision', () => {
  it('describes itself as a transaction-evaluated event', () => {
    const decision = new FraudDecision({
      transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
      decision: DECISION.REJECTED,
      reasons: [{ rule: 'max_amount', message: 'too high' }],
      rules_version: '1.0.0',
      evaluated_payload: { value: '1500.00' },
      decided_at: new Date('2026-12-06T12:00:00.000Z'),
    });

    expect(decision.toEvaluatedEvent()).toEqual({
      transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
      decision: 'rejected',
      rules_version: '1.0.0',
      decided_at: '2026-12-06T12:00:00.000Z',
    });
  });
});
