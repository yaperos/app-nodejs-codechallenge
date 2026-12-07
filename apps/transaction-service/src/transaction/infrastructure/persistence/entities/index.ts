import { TransactionStatusHistoryOrmEntity } from './transaction-status-history.orm-entity';
import { TransactionStatusOrmEntity } from './transaction-status.orm-entity';
import { TransactionTypeOrmEntity } from './transaction-type.orm-entity';
import { TransactionOrmEntity } from './transaction.orm-entity';

export {
  TransactionOrmEntity,
  TransactionStatusHistoryOrmEntity,
  TransactionStatusOrmEntity,
  TransactionTypeOrmEntity,
};

// Listed by hand because globs don't work the same in ts-jest and in the build.
export const TRANSACTION_ENTITIES = [
  TransactionTypeOrmEntity,
  TransactionStatusOrmEntity,
  TransactionOrmEntity,
  TransactionStatusHistoryOrmEntity,
];
