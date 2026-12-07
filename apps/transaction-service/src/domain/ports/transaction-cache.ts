import type { TransactionView } from '../transaction-view.js';

export const TRANSACTION_CACHE = Symbol('TRANSACTION_CACHE');

/**
 * Cache of transaction read models (cache-aside). Implementations throw on failure; callers
 * decide how to degrade, because the cache is never critical.
 */
export interface TransactionCache {
  get(transactionExternalId: string): Promise<TransactionView | null>;

  /** Fills the cache only if the key is absent, so it never overwrites a newer status. */
  setIfAbsent(view: TransactionView, ttlSeconds: number): Promise<void>;

  /** Updates the key only if it exists, so transactions nobody queried are never cached. */
  refreshIfPresent(view: TransactionView, ttlSeconds: number): Promise<void>;
}
