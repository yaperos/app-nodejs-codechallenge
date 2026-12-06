export type FraudDecision = 'approved' | 'rejected';

export function decideTransaction(value: number): FraudDecision {
  return value > 1000 ? 'rejected' : 'approved';
}
