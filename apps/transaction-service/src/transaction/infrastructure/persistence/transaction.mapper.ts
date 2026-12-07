import { Transaction } from '../../domain/transaction';
import type { TransactionOrmEntity } from './entities';
import { toStatusId, toTransactionStatus } from './transaction-status-id';

export type TransactionInsertRow = Omit<
  TransactionOrmEntity,
  'id' | 'transactionType' | 'transactionStatus'
>;

export function toDomain(entity: TransactionOrmEntity): Transaction {
  return Transaction.restore({
    transactionExternalId: entity.transactionExternalId,
    accountExternalIdDebit: entity.accountExternalIdDebit,
    accountExternalIdCredit: entity.accountExternalIdCredit,
    transactionTypeId: entity.transactionTypeId,
    transactionTypeName: entity.transactionType?.name,
    value: entity.value,
    status: toTransactionStatus(entity.transactionStatusId),
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  });
}

export function toPersistence(transaction: Transaction): TransactionInsertRow {
  return {
    transactionExternalId: transaction.transactionExternalId,
    accountExternalIdDebit: transaction.accountExternalIdDebit,
    accountExternalIdCredit: transaction.accountExternalIdCredit,
    transactionTypeId: transaction.transactionTypeId,
    transactionStatusId: toStatusId(transaction.status),
    value: transaction.value,
    createdAt: transaction.createdAt,
    updatedAt: transaction.updatedAt,
  };
}
