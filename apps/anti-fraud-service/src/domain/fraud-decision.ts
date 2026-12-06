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
  transactionExternalId: string;
  decision: Decision;
  reasons: FraudReason[];
  rulesVersion: string;
  evaluatedPayload: AuditRecord;
  decidedAt: Date;
}

/** Immutable: there is exactly one decision per transaction. */
export class FraudDecision {
  readonly transactionExternalId: string;
  readonly decision: Decision;
  readonly reasons: FraudReason[];
  readonly rulesVersion: string;
  readonly evaluatedPayload: AuditRecord;
  readonly decidedAt: Date;

  constructor(props: FraudDecisionProps) {
    this.transactionExternalId = props.transactionExternalId;
    this.decision = props.decision;
    this.reasons = props.reasons;
    this.rulesVersion = props.rulesVersion;
    this.evaluatedPayload = props.evaluatedPayload;
    this.decidedAt = props.decidedAt;
  }

  toEvaluatedEvent(): TransactionEvaluatedEvent {
    return {
      transactionExternalId: this.transactionExternalId,
      decision: this.decision,
      rulesVersion: this.rulesVersion,
      decidedAt: this.decidedAt.toISOString(),
    };
  }
}
