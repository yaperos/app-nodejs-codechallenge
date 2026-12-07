import { TransactionStatus } from '../../domain/transaction-status';

// Same ids as in scripts/database.sql. Keep them in sync by hand.
export const TransactionStatusId = {
  PENDING: 1,
  APPROVED: 2,
  REJECTED: 3,
} as const satisfies Record<keyof typeof TransactionStatus, number>;

const ID_BY_STATUS: Readonly<Record<TransactionStatus, number>> = {
  [TransactionStatus.PENDING]: TransactionStatusId.PENDING,
  [TransactionStatus.APPROVED]: TransactionStatusId.APPROVED,
  [TransactionStatus.REJECTED]: TransactionStatusId.REJECTED,
};

const STATUS_BY_ID: ReadonlyMap<number, TransactionStatus> = new Map(
  Object.entries(ID_BY_STATUS).map(([status, id]) => [id, status as TransactionStatus]),
);

export function toStatusId(status: TransactionStatus): number {
  return ID_BY_STATUS[status];
}

export function toTransactionStatus(statusId: number): TransactionStatus {
  const status = STATUS_BY_ID.get(statusId);
  if (status === undefined) {
    // only if a new status is added to the table
    throw new Error(`transaction_status_id ${statusId} has no matching TransactionStatus`);
  }
  return status;
}
