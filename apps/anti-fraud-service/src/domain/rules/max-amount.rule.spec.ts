import { Decimal } from 'decimal.js';
import type { TransactionToEvaluate } from '../transaction-to-evaluate.js';
import { MaxAmountRule } from './max-amount.rule.js';
import { MAX_TRANSACTION_AMOUNT } from './rules.config.js';

function transaction(value: string): TransactionToEvaluate {
  return {
    transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
    account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
    account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    transaction_type_id: 1,
    value: new Decimal(value),
    created_at: '2026-12-06T12:00:00.000Z',
  };
}

describe('MaxAmountRule', () => {
  const rule = new MaxAmountRule(new Decimal(MAX_TRANSACTION_AMOUNT));

  it.each(['0.01', '999.99', '1000', '1000.00'])('approves %s', (value) => {
    expect(rule.evaluate(transaction(value))).toEqual({ rejected: false });
  });

  it.each(['1000.01', '1500', '999999999999.99'])('rejects %s', (value) => {
    expect(rule.evaluate(transaction(value))).toEqual({
      rejected: true,
      message: expect.stringContaining('exceeds the maximum amount of 1000.00') as string,
    });
  });
});
