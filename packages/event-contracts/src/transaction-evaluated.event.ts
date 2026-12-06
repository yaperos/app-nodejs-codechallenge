/**
 * Verdict issued by anti-fraud-service. It is a decision, not a transaction status:
 * transaction-service owns the status and maps the decision to it.
 */
export type FraudDecision = 'approved' | 'rejected';

/**
 * Published by anti-fraud-service after evaluating a transaction.
 * Consumed by transaction-service. A type (not an interface) so it is plain JSON data.
 */
export type TransactionEvaluatedEvent = {
  /** UUIDv7 */
  transactionExternalId: string;
  decision: FraudDecision;
  rulesVersion: string;
  /** ISO 8601 */
  decidedAt: string;
};
