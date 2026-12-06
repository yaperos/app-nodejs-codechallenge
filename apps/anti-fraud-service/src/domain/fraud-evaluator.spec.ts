import { Decimal } from 'decimal.js';
import { DECISION } from './fraud-decision.js';
import { FraudEvaluator } from './fraud-evaluator.js';
import type { FraudRule } from './rules/fraud-rule.js';
import type { TransactionToEvaluate } from './transaction-to-evaluate.js';

const TRANSACTION: TransactionToEvaluate = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transaction_type_id: 1,
  value: new Decimal('1500'),
  created_at: '2026-12-06T12:00:00.000Z',
};

const approving: FraudRule = { name: 'always_approves', evaluate: () => ({ rejected: false }) };
const rejecting: FraudRule = {
  name: 'always_rejects',
  evaluate: () => ({ rejected: true, message: 'rejected by test' }),
};

describe('FraudEvaluator', () => {
  it('approves when every rule approves, with no reasons', () => {
    const decision = new FraudEvaluator([approving, approving], '1.0.0').evaluate(TRANSACTION);

    expect(decision.decision).toBe(DECISION.APPROVED);
    expect(decision.reasons).toEqual([]);
  });

  it('rejects when any rule rejects, keeping only the rejecting rules as reasons', () => {
    const decision = new FraudEvaluator([approving, rejecting], '1.0.0').evaluate(TRANSACTION);

    expect(decision.decision).toBe(DECISION.REJECTED);
    expect(decision.reasons).toEqual([{ rule: 'always_rejects', message: 'rejected by test' }]);
  });

  it('records the rules version and an auditable copy of the evaluated transaction', () => {
    const decision = new FraudEvaluator([approving], '2.3.0').evaluate(TRANSACTION);

    expect(decision.transaction_external_id).toBe(TRANSACTION.transaction_external_id);
    expect(decision.rules_version).toBe('2.3.0');
    expect(decision.evaluated_payload).toEqual({
      transaction_external_id: TRANSACTION.transaction_external_id,
      account_external_id_debit: TRANSACTION.account_external_id_debit,
      account_external_id_credit: TRANSACTION.account_external_id_credit,
      transaction_type_id: 1,
      value: '1500.00',
      created_at: TRANSACTION.created_at,
    });
  });
});
