import type { Decimal } from 'decimal.js';

export const VALUE_DECIMALS = 2;

/** The transaction as the anti-fraud rules see it. Money is an exact decimal. */
export interface TransactionToEvaluate {
  transactionExternalId: string;
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  transactionTypeId: number;
  value: Decimal;
  createdAt: string;
}

/** JSON copy of an evaluated transaction (money as a decimal string). */
export type AuditRecord = Record<string, string | number>;

/** Serializable copy of the evaluated input, stored with the decision for auditing. */
export function toAuditRecord(transaction: TransactionToEvaluate): AuditRecord {
  return {
    transactionExternalId: transaction.transactionExternalId,
    accountExternalIdDebit: transaction.accountExternalIdDebit,
    accountExternalIdCredit: transaction.accountExternalIdCredit,
    transactionTypeId: transaction.transactionTypeId,
    value: transaction.value.toFixed(VALUE_DECIMALS),
    createdAt: transaction.createdAt,
  };
}
