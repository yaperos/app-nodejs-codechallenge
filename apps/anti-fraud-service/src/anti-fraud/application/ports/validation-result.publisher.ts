import type { FraudDecision } from '../../domain/fraud-decision';

export interface TransactionValidation {
  readonly transactionExternalId: string;
  readonly decision: FraudDecision;
}

// Abstract class so it can be used as the injection token.
export abstract class ValidationResultPublisher {
  abstract publish(validation: TransactionValidation): Promise<void>;
}
