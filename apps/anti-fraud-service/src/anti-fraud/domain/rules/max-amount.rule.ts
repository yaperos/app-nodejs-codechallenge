import { APPROVED, type FraudDecision, rejected } from '../fraud-decision';
import type { FraudRule, TransactionUnderReview } from '../fraud-rule';

// A value equal to the limit is approved.
export class MaxAmountRule implements FraudRule {
  readonly name = 'max-amount';

  constructor(private readonly maxValue: number) {
    if (!Number.isFinite(maxValue) || maxValue <= 0) {
      throw new RangeError(`maxValue must be a positive number, got ${maxValue}`);
    }
  }

  evaluate({ value }: TransactionUnderReview): FraudDecision {
    return value > this.maxValue
      ? rejected(this.name, `value exceeds limit of ${this.maxValue}`)
      : APPROVED;
  }
}
