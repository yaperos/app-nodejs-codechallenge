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
    transaction_external_id: readUuid(fields, 'transaction_external_id'),
    account_external_id_debit: readUuid(fields, 'account_external_id_debit'),
    account_external_id_credit: readUuid(fields, 'account_external_id_credit'),
    transaction_type_id: readPositiveInteger(fields, 'transaction_type_id'),
    value,
    created_at: readIsoDate(fields, 'created_at'),
  };
}
