import { Decimal } from 'decimal.js';
import type { CreateTransactionCommand } from '../../application/create-transaction.use-case.js';
import type { TransactionView } from '../../domain/transaction-view.js';
import type { CreateTransactionInput } from './dto/create-transaction.input.js';
import type { TransactionModel } from './models/transaction.model.js';

/** API contract → application command (the contract names the type `tranferTypeId`). */
export function toCreateTransactionCommand(
  input: CreateTransactionInput,
): CreateTransactionCommand {
  return {
    accountExternalIdDebit: input.accountExternalIdDebit,
    accountExternalIdCredit: input.accountExternalIdCredit,
    transactionTypeId: input.tranferTypeId,
    // From the number's text form ("1000.01"), so the decimal is exact.
    value: new Decimal(String(input.value)),
  };
}

/** Read model → API contract (nested type and status, value as a number, Date). */
export function toTransactionModel(view: TransactionView): TransactionModel {
  return {
    transactionExternalId: view.transactionExternalId,
    transactionType: { name: view.transactionTypeName },
    transactionStatus: { name: view.transactionStatusName },
    value: new Decimal(view.value).toNumber(),
    createdAt: new Date(view.createdAt),
  };
}
