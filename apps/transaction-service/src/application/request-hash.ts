import { createHash } from 'node:crypto';
import { TRANSACTION_VALUE_DECIMALS, type NewTransaction } from '../domain/transaction.js';

/**
 * SHA-256 (hex) of the canonical form of a creation request, used to tell a retry of the
 * same request from a different request reusing an Idempotency-Key. Equivalent requests hash
 * the same: keys are sorted, UUIDs lower-cased and the value normalized to 2 decimals
 * (so 120 and 120.00 are the same request).
 */
export function requestHash(command: NewTransaction): string {
  const canonical = {
    account_external_id_credit: command.account_external_id_credit.toLowerCase(),
    account_external_id_debit: command.account_external_id_debit.toLowerCase(),
    transaction_type_id: command.transaction_type_id,
    value: command.value.toFixed(TRANSACTION_VALUE_DECIMALS),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
