import type { TransactionView } from '../domain/transaction-view.js';

/**
 * Pending transactions are the ones clients poll, and they change soon: a short TTL bounds
 * the race inherent to cache-aside (a reader reads `pending`, the decision is applied, then
 * the reader caches `pending`), so a stale entry lives at most 5 s. Final statuses never
 * change again and can be cached for long.
 */
export const CACHE_TTL_SECONDS = {
  pending: 5,
  final: 3_600,
} as const;

export function ttlFor(view: TransactionView, pendingStatusName: string): number {
  return view.transaction_status_name === pendingStatusName
    ? CACHE_TTL_SECONDS.pending
    : CACHE_TTL_SECONDS.final;
}
