import type { FraudDecision } from '../fraud-decision.js';

export const FRAUD_DECISION_REPOSITORY = Symbol('FRAUD_DECISION_REPOSITORY');

export interface FraudDecisionRepository {
  findByTransactionId(transaction_external_id: string): Promise<FraudDecision | null>;

  /**
   * Stores the decision only if the transaction has none yet, and returns the decision that
   * is stored. If another instance won the race, its decision is returned instead.
   */
  saveIfAbsent(decision: FraudDecision): Promise<FraudDecision>;
}
