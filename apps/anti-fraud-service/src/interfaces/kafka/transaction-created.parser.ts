import type { TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import {
  InvalidEventError,
  parseJsonObject,
  readIsoDate,
  readPositiveInteger,
  readString,
  readUuid,
} from './event-parsing.js';

/** Positive decimal with up to 2 decimals, as a string (e.g. "1000.01"). */
const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

export function parseTransactionCreatedEvent(raw: string | null): TransactionCreatedEvent {
  const fields = parseJsonObject(raw);

  const value = readString(fields, 'value');
  if (!MONEY_PATTERN.test(value)) {
    throw new InvalidEventError('value must be a decimal string with up to 2 decimals');
  }

  return {
    transactionExternalId: readUuid(fields, 'transactionExternalId'),
    accountExternalIdDebit: readUuid(fields, 'accountExternalIdDebit'),
    accountExternalIdCredit: readUuid(fields, 'accountExternalIdCredit'),
    transactionTypeId: readPositiveInteger(fields, 'transactionTypeId'),
    value,
    createdAt: readIsoDate(fields, 'createdAt'),
  };
}
