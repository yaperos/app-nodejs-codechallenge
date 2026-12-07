/**
 * Ids of the `transaction_statuses` catalog (rows inserted by the initial migration).
 * The names shown to clients come from the catalog itself.
 */
export const TRANSACTION_STATUS_ID = {
  PENDING: 1,
  APPROVED: 2,
  REJECTED: 3,
} as const;

export type TransactionStatusId =
  (typeof TRANSACTION_STATUS_ID)[keyof typeof TRANSACTION_STATUS_ID];
