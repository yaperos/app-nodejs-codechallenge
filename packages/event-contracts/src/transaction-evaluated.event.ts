/**
 * Verdict issued by anti-fraud-service. It is a decision, not a transaction status:
 * transaction-service owns the status and maps the decision to it.
 */
export type FraudDecision = 'approved' | 'rejected';

/**
 * Published by anti-fraud-service after evaluating a transaction.
 * Consumed by transaction-service.
 */
export interface TransactionEvaluatedEvent {
  /** UUIDv7 */
  transaction_external_id: string;
  decision: FraudDecision;
  rules_version: string;
  /** ISO 8601 */
  decided_at: string;
}
