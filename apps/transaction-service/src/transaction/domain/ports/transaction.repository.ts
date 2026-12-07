import { Transaction } from '../transaction';
import { ValidatedTransactionStatus } from '../transaction-status';

export interface StatusChangeMeta {
  // a repeated eventId is ignored
  eventId: string;
  reason?: string;
  changedAt: Date;
}

// Abstract class so it can be used as the injection token.
export abstract class TransactionRepository {
  abstract save(transaction: Transaction): Promise<Transaction>;

  abstract findByExternalId(transactionExternalId: string): Promise<Transaction | null>;

  // Only updates pending transactions. Returns false if nothing changed
  // (not found, already final or eventId already applied).
  abstract updateStatusIfPending(
    transactionExternalId: string,
    status: ValidatedTransactionStatus,
    meta: StatusChangeMeta,
  ): Promise<boolean>;
}
