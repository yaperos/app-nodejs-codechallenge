import { Decimal } from 'decimal.js';
import type { CreateTransactionCommand } from '../../application/create-transaction.use-case.js';
import type { TransactionView } from '../../domain/transaction-view.js';
import type { CreateTransactionInput } from './dto/create-transaction.input.js';
import type { TransactionModel } from './models/transaction.model.js';

/** API contract (camelCase) → domain command (snake_case). */
export function toCreateTransactionCommand(
  input: CreateTransactionInput,
): CreateTransactionCommand {
  return {
    account_external_id_debit: input.accountExternalIdDebit,
    account_external_id_credit: input.accountExternalIdCredit,
    transaction_type_id: input.tranferTypeId,
    // From the number's text form ("1000.01"), so the decimal is exact.
    value: new Decimal(String(input.value)),
  };
}

/** Read model (snake_case) → API contract (camelCase). */
export function toTransactionModel(view: TransactionView): TransactionModel {
  return {
    transactionExternalId: view.transaction_external_id,
    transactionType: { name: view.transaction_type_name },
    transactionStatus: { name: view.transaction_status_name },
    value: new Decimal(view.value).toNumber(),
    createdAt: new Date(view.created_at),
  };
}
