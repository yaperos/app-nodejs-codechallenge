import { TransactionCache } from '../../src/transaction/application/ports/transaction.cache';
import { TransactionResult } from '../../src/transaction/application/transaction.result';

export class InMemoryTransactionCache extends TransactionCache {
  readonly entries = new Map<string, TransactionResult>();
  readonly deleted: string[] = [];

  get(transactionExternalId: string): Promise<TransactionResult | undefined> {
    return Promise.resolve(this.entries.get(transactionExternalId));
  }

  set(transaction: TransactionResult): Promise<void> {
    this.entries.set(transaction.transactionExternalId, transaction);
    return Promise.resolve();
  }

  delete(transactionExternalId: string): Promise<void> {
    this.deleted.push(transactionExternalId);
    this.entries.delete(transactionExternalId);
    return Promise.resolve();
  }
}
