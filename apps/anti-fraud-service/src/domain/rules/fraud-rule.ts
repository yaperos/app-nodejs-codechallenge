import type { TransactionToEvaluate } from '../transaction-to-evaluate.js';

export type RuleOutcome = { rejected: false } | { rejected: true; message: string };

/**
 * A fraud rule (Strategy pattern). Adding a rule means writing a class and registering it;
 * the evaluator does not change. Synchronous for now: it becomes async when a rule needs
 * I/O (e.g. a velocity rule that queries previous transactions).
 */
export interface FraudRule {
  readonly name: string;
  evaluate(transaction: TransactionToEvaluate): RuleOutcome;
}
