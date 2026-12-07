import { Transaction } from '../domain/transaction';
import { TransactionStatus } from '../domain/transaction-status';

export interface TransactionResult {
  transactionExternalId: string;
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  transactionTypeId: number;
  transactionTypeName: string;
  value: number;
  status: TransactionStatus;
  createdAt: Date;
  updatedAt: Date;
}

export function toTransactionResult(
  transaction: Transaction,
  transactionTypeName: string,
): TransactionResult {
  return {
    transactionExternalId: transaction.transactionExternalId,
    accountExternalIdDebit: transaction.accountExternalIdDebit,
    accountExternalIdCredit: transaction.accountExternalIdCredit,
    transactionTypeId: transaction.transactionTypeId,
    transactionTypeName,
    value: transaction.value,
    status: transaction.status,
    createdAt: transaction.createdAt,
    updatedAt: transaction.updatedAt,
  };
}
