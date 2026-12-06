import { DECISION, FraudDecision, type FraudReason } from './fraud-decision.js';
import type { FraudRule } from './rules/fraud-rule.js';
import { toAuditRecord, type TransactionToEvaluate } from './transaction-to-evaluate.js';

export const FRAUD_EVALUATOR = Symbol('FRAUD_EVALUATOR');

/** Runs every rule: the transaction is rejected if any rule rejects it. */
export class FraudEvaluator {
  constructor(
    private readonly rules: readonly FraudRule[],
    private readonly rulesVersion: string,
  ) {}

  evaluate(transaction: TransactionToEvaluate): FraudDecision {
    const reasons: FraudReason[] = [];
    for (const rule of this.rules) {
      const outcome = rule.evaluate(transaction);
      if (outcome.rejected) {
        reasons.push({ rule: rule.name, message: outcome.message });
      }
    }

    return new FraudDecision({
      transactionExternalId: transaction.transactionExternalId,
      decision: reasons.length > 0 ? DECISION.REJECTED : DECISION.APPROVED,
      reasons,
      rulesVersion: this.rulesVersion,
      evaluatedPayload: toAuditRecord(transaction),
      decidedAt: new Date(),
    });
  }
}
