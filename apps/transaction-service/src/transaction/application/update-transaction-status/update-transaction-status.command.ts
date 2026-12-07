import { TransactionStatus } from '../../domain/transaction-status';

export interface UpdateTransactionStatusCommand {
  transactionExternalId: string;
  // checked in the use case
  status: TransactionStatus;
  // used to ignore duplicated messages
  eventId: string;
  reason?: string;
}

export const StatusUpdateOutcome = {
  UPDATED: 'updated',
  NOT_FOUND: 'not-found',
  // duplicated or late message
  ALREADY_FINAL: 'already-final',
} as const;

export type StatusUpdateOutcome = (typeof StatusUpdateOutcome)[keyof typeof StatusUpdateOutcome];

export interface UpdateTransactionStatusResult {
  outcome: StatusUpdateOutcome;
  currentStatus?: TransactionStatus;
}
