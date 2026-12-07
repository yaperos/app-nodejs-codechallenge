import type { TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import {
  InvalidEventError,
  type EventFields,
  parseJsonObject,
  readIsoDate,
  readPositiveInteger,
  readString,
  readUuid,
} from './event-parsing.js';

/**
 * The amount as transaction-service writes it: a decimal string with up to 2 decimals and an
 * optional sign (e.g. "1000.01"). Only the shape is checked; business rules on the amount are
 * validated by the system that originates the transaction.
 */
const AMOUNT_PATTERN = /^-?\d+(\.\d{1,2})?$/;

function readAmount(fields: EventFields): string {
  const value = readString(fields, 'value');
  if (!AMOUNT_PATTERN.test(value)) {
    throw new InvalidEventError('value must be a decimal string with up to 2 decimals');
  }
  return value;
}

export function parseTransactionCreatedEvent(raw: string | null): TransactionCreatedEvent {
  const fields = parseJsonObject(raw);
  const value = readAmount(fields);

  return {
    transactionExternalId: readUuid(fields, 'transactionExternalId'),
    accountExternalIdDebit: readUuid(fields, 'accountExternalIdDebit'),
    accountExternalIdCredit: readUuid(fields, 'accountExternalIdCredit'),
    transactionTypeId: readPositiveInteger(fields, 'transactionTypeId'),
    value,
    createdAt: readIsoDate(fields, 'createdAt'),
  };
}
