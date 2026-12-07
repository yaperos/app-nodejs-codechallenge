import { TransactionStatus } from '@app/contracts';
import { APPROVED, type FraudDecision } from './fraud-decision';
import type { FraudRule, TransactionUnderReview } from './fraud-rule';

// Approved only if every rule approves.
export class FraudEvaluator {
  private readonly rules: readonly FraudRule[];

  constructor(rules: readonly FraudRule[]) {
    if (rules.length === 0) {
      throw new RangeError('FraudEvaluator needs at least one rule');
    }
    this.rules = [...rules];
  }

  // Returns the first rejection, only one reason is saved.
  evaluate(transaction: TransactionUnderReview): FraudDecision {
    for (const rule of this.rules) {
      const decision = rule.evaluate(transaction);
      if (decision.status === TransactionStatus.REJECTED) {
        return decision;
      }
    }
    return APPROVED;
  }
}
