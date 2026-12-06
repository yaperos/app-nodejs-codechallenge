import type { TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import { VALUE_DECIMALS } from '../../domain/transaction-to-evaluate.js';
import {
  InvalidEventError,
  type EventFields,
  parseJsonObject,
  readIsoDate,
  readPositiveInteger,
  readString,
  readUuid,
} from './event-parsing.js';

/** Plain decimal notation, as transaction-service writes amounts: no sign, no exponent. */
const DECIMAL_NOTATION = /^\d+(\.\d+)?$/;

/** An amount as a decimal string (e.g. "1000.01"): greater than 0, with up to 2 decimals. */
function readAmount(fields: EventFields): string {
  const value = readString(fields, 'value');
  if (!DECIMAL_NOTATION.test(value)) {
    throw new InvalidEventError('value must be a decimal string, e.g. "1000.01"');
  }
  const amount = new Decimal(value);
  if (amount.lte(0)) {
    throw new InvalidEventError('value must be greater than 0');
  }
  if (amount.decimalPlaces() > VALUE_DECIMALS) {
    throw new InvalidEventError(`value must have at most ${VALUE_DECIMALS} decimals`);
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
