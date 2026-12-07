import { InvalidMessageError, requireObject, requireUuid } from '@app/common';
import type { UpdateTransactionStatusCommand } from '../../application/update-transaction-status/update-transaction-status.command';
import type { TransactionStatus } from '../../domain/transaction-status';

// transaction_status_history.reason is varchar(255)
const MAX_REASON_LENGTH = 255;

// Checks what Postgres would reject (uuid columns, reason length),
// otherwise the message would fail on every retry.
export function toUpdateTransactionStatusCommand(message: unknown): UpdateTransactionStatusCommand {
  const payload = requireObject(message);
  const transactionExternalId = requireUuid(payload, 'transactionExternalId');
  const eventId = requireUuid(payload, 'eventId');

  const { status, reason } = payload;
  if (typeof status !== 'string') {
    throw new InvalidMessageError('status must be a string');
  }
  if (reason !== undefined && reason !== null && typeof reason !== 'string') {
    throw new InvalidMessageError('reason must be a string');
  }
  if (typeof reason === 'string' && reason.length > MAX_REASON_LENGTH) {
    throw new InvalidMessageError(`reason must not exceed ${MAX_REASON_LENGTH} characters`);
  }

  return {
    transactionExternalId,
    eventId,
    // the use case checks the status
    status: status as TransactionStatus,
    ...(typeof reason === 'string' ? { reason } : {}),
  };
}
