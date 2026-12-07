import type { Decimal } from 'decimal.js';
import { VALUE_DECIMALS, type TransactionToEvaluate } from '../transaction-to-evaluate.js';
import type { FraudRule, RuleOutcome } from './fraud-rule.js';

/** Rejects transactions whose value is strictly greater than the maximum amount. */
export class MaxAmountRule implements FraudRule {
  readonly name = 'max_amount';

  constructor(private readonly maxAmount: Decimal) {}

  evaluate(transaction: TransactionToEvaluate): RuleOutcome {
    // Decimal comparison: never compare money as floating-point numbers.
    if (transaction.value.gt(this.maxAmount)) {
      return {
        rejected: true,
        message: `Value ${transaction.value.toFixed(VALUE_DECIMALS)} exceeds the maximum amount of ${this.maxAmount.toFixed(VALUE_DECIMALS)}`,
      };
    }
    return { rejected: false };
  }
}
