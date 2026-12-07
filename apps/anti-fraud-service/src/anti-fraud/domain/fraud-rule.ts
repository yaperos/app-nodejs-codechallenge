import type { FraudDecision } from './fraud-decision';

export interface TransactionUnderReview {
  readonly value: number;
}

export interface FraudRule {
  readonly name: string;
  evaluate(transaction: TransactionUnderReview): FraudDecision;
}
