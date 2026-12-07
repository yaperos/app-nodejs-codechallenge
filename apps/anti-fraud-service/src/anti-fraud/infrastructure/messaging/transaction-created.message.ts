import { InvalidMessageError, requireObject, requireUuid } from '@app/common';
import type { EvaluateTransactionCommand } from '../../application/evaluate-transaction/evaluate-transaction.command';

export interface TransactionCreatedMessage {
  readonly eventId: string;
  readonly command: EvaluateTransactionCommand;
}

// Only the fields used by the check are validated.
export function toTransactionCreatedMessage(message: unknown): TransactionCreatedMessage {
  const payload = requireObject(message);
  const transactionExternalId = requireUuid(payload, 'transactionExternalId');
  const eventId = requireUuid(payload, 'eventId');

  const { value } = payload;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new InvalidMessageError('value must be a positive number');
  }

  return { eventId, command: { transactionExternalId, value } };
}
