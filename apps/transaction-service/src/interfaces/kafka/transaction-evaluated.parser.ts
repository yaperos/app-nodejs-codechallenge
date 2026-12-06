import type { FraudDecision, TransactionEvaluatedEvent } from '@yape-transactions/event-contracts';
import {
  InvalidEventError,
  parseJsonObject,
  readIsoDate,
  readString,
  readUuid,
} from './event-parsing.js';

const DECISIONS: readonly FraudDecision[] = ['approved', 'rejected'];

function isFraudDecision(value: string): value is FraudDecision {
  return (DECISIONS as readonly string[]).includes(value);
}

export function parseTransactionEvaluatedEvent(raw: string | null): TransactionEvaluatedEvent {
  const fields = parseJsonObject(raw);

  const decision = readString(fields, 'decision');
  if (!isFraudDecision(decision)) {
    throw new InvalidEventError(`decision must be one of: ${DECISIONS.join(', ')}`);
  }

  return {
    transaction_external_id: readUuid(fields, 'transaction_external_id'),
    decision,
    rules_version: readString(fields, 'rules_version'),
    decided_at: readIsoDate(fields, 'decided_at'),
  };
}
