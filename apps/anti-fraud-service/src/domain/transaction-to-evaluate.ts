import type { Decimal } from 'decimal.js';

export const VALUE_DECIMALS = 2;

/** The transaction as the anti-fraud rules see it. Money is an exact decimal. */
export interface TransactionToEvaluate {
  transaction_external_id: string;
  account_external_id_debit: string;
  account_external_id_credit: string;
  transaction_type_id: number;
  value: Decimal;
  created_at: string;
}

/** JSON copy of an evaluated transaction (money as a decimal string). */
export type AuditRecord = Record<string, string | number>;

/** Serializable copy of the evaluated input, stored with the decision for auditing. */
export function toAuditRecord(transaction: TransactionToEvaluate): AuditRecord {
  return {
    transaction_external_id: transaction.transaction_external_id,
    account_external_id_debit: transaction.account_external_id_debit,
    account_external_id_credit: transaction.account_external_id_credit,
    transaction_type_id: transaction.transaction_type_id,
    value: transaction.value.toFixed(VALUE_DECIMALS),
    created_at: transaction.created_at,
  };
}
