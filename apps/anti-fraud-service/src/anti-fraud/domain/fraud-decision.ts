import { TransactionStatus } from '@app/contracts';

export interface Approval {
  readonly status: TransactionStatus.APPROVED;
}

export interface Rejection {
  readonly status: TransactionStatus.REJECTED;
  readonly rule: string;
  readonly reason: string;
}

export type FraudDecision = Approval | Rejection;

export const APPROVED: Approval = Object.freeze({ status: TransactionStatus.APPROVED });

export function rejected(rule: string, reason: string): Rejection {
  return { status: TransactionStatus.REJECTED, rule, reason };
}
