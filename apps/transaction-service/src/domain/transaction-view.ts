import { TRANSACTION_VALUE_DECIMALS } from './transaction.js';

/**
 * Read model of a transaction, with the catalog names resolved.
 * Plain serializable data (value as a decimal string, ISO date), so it can
 * also be cached as-is.
 */
export interface TransactionView {
  transactionExternalId: string;
  transactionTypeName: string;
  transactionStatusName: string;
  value: string;
  createdAt: string;
}

/** What a view is built from: a new Transaction or a stored row. */
export interface TransactionViewSource {
  transactionExternalId: string;
  /** Any decimal (decimal.js or Prisma's) */
  value: { toFixed(decimalPlaces: number): string };
  createdAt: Date;
}

/** The single place where the view is built, so every response formats it the same way. */
export function toTransactionView(
  source: TransactionViewSource,
  names: { typeName: string; statusName: string },
): TransactionView {
  return {
    transactionExternalId: source.transactionExternalId,
    transactionTypeName: names.typeName,
    transactionStatusName: names.statusName,
    value: source.value.toFixed(TRANSACTION_VALUE_DECIMALS),
    createdAt: source.createdAt.toISOString(),
  };
}
