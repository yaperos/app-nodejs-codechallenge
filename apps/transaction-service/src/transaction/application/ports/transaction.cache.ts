import { TransactionResult } from '../transaction.result';

// Read cache in front of the database. Implementations should not throw: when the cache
// fails, a get is a miss and a set or delete does nothing, so the request still works.
export abstract class TransactionCache {
  abstract get(transactionExternalId: string): Promise<TransactionResult | undefined>;

  abstract set(transaction: TransactionResult): Promise<void>;

  abstract delete(transactionExternalId: string): Promise<void>;
}
