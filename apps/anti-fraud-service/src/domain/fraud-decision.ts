import type { TransactionEvaluatedEvent } from '@yape-transactions/event-contracts';
import type { AuditRecord } from './transaction-to-evaluate.js';

/**
 * The verdict of the anti-fraud service. It is not a transaction status: the transaction
 * service owns the status and maps the decision to it.
 */
export const DECISION = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
} as const;

export type Decision = (typeof DECISION)[keyof typeof DECISION];

/** A rule that rejected the transaction, and why. */
export interface FraudReason {
  rule: string;
  message: string;
}

export interface FraudDecisionProps {
  transaction_external_id: string;
  decision: Decision;
  reasons: FraudReason[];
  rules_version: string;
  evaluated_payload: AuditRecord;
  decided_at: Date;
}

/** Immutable: there is exactly one decision per transaction. */
export class FraudDecision {
  readonly transaction_external_id: string;
  readonly decision: Decision;
  readonly reasons: FraudReason[];
  readonly rules_version: string;
  readonly evaluated_payload: AuditRecord;
  readonly decided_at: Date;

  constructor(props: FraudDecisionProps) {
    this.transaction_external_id = props.transaction_external_id;
    this.decision = props.decision;
    this.reasons = props.reasons;
    this.rules_version = props.rules_version;
    this.evaluated_payload = props.evaluated_payload;
    this.decided_at = props.decided_at;
  }

  toEvaluatedEvent(): TransactionEvaluatedEvent {
    return {
      transaction_external_id: this.transaction_external_id,
      decision: this.decision,
      rules_version: this.rules_version,
      decided_at: this.decided_at.toISOString(),
    };
  }
}
