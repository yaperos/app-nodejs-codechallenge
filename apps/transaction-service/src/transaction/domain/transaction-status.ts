import { TransactionStatus, type ValidatedTransactionStatus } from '@app/contracts';

export { TransactionStatus, type ValidatedTransactionStatus };

const VALIDATED_STATUSES: ReadonlySet<string> = new Set<ValidatedTransactionStatus>([
  TransactionStatus.APPROVED,
  TransactionStatus.REJECTED,
]);

export function isValidatedStatus(status: string): status is ValidatedTransactionStatus {
  return VALIDATED_STATUSES.has(status);
}
