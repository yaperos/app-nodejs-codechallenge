import {
  StatusChangeMeta,
  TransactionRepository,
} from '../../src/transaction/domain/ports/transaction.repository';
import { Transaction, TransactionProps } from '../../src/transaction/domain/transaction';
import {
  TransactionStatus,
  ValidatedTransactionStatus,
} from '../../src/transaction/domain/transaction-status';
import { TransactionType } from '../../src/transaction/domain/transaction-type';
import { SEEDED_TRANSACTION_TYPES } from './in-memory-transaction-type.repository';

export interface StatusHistoryEntry {
  transactionExternalId: string;
  from: TransactionStatus;
  to: TransactionStatus;
  reason?: string;
  eventId: string;
  changedAt: Date;
}

// Works like the TypeORM repository: only pending transactions and new eventIds are updated.
export class InMemoryTransactionRepository extends TransactionRepository {
  private readonly rows = new Map<string, TransactionProps>();
  private readonly appliedEventIds = new Set<string>();
  readonly history: StatusHistoryEntry[] = [];

  constructor(private readonly types: TransactionType[] = SEEDED_TRANSACTION_TYPES) {
    super();
  }

  save(transaction: Transaction): Promise<Transaction> {
    const props = this.toProps(transaction);
    this.rows.set(props.transactionExternalId, props);
    return Promise.resolve(Transaction.restore({ ...props }));
  }

  findByExternalId(transactionExternalId: string): Promise<Transaction | null> {
    const props = this.rows.get(transactionExternalId);
    return Promise.resolve(props ? Transaction.restore({ ...props }) : null);
  }

  updateStatusIfPending(
    transactionExternalId: string,
    status: ValidatedTransactionStatus,
    meta: StatusChangeMeta,
  ): Promise<boolean> {
    const props = this.rows.get(transactionExternalId);
    if (!props || props.status !== TransactionStatus.PENDING) {
      return Promise.resolve(false);
    }
    if (this.appliedEventIds.has(meta.eventId)) {
      return Promise.resolve(false);
    }

    this.appliedEventIds.add(meta.eventId);
    this.rows.set(transactionExternalId, { ...props, status, updatedAt: meta.changedAt });
    this.history.push({
      transactionExternalId,
      from: props.status,
      to: status,
      reason: meta.reason,
      eventId: meta.eventId,
      changedAt: meta.changedAt,
    });
    return Promise.resolve(true);
  }

  private toProps(transaction: Transaction): TransactionProps {
    return {
      transactionExternalId: transaction.transactionExternalId,
      accountExternalIdDebit: transaction.accountExternalIdDebit,
      accountExternalIdCredit: transaction.accountExternalIdCredit,
      transactionTypeId: transaction.transactionTypeId,
      transactionTypeName: this.types.find((type) => type.id === transaction.transactionTypeId)
        ?.name,
      value: transaction.value,
      status: transaction.status,
      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
    };
  }
}
