import type { FraudDecision } from '../../domain/fraud-decision';
import type { FraudEvaluator } from '../../domain/fraud-evaluator';
import type { ValidationResultPublisher } from '../ports/validation-result.publisher';
import type { EvaluateTransactionCommand } from './evaluate-transaction.command';

// If the same message arrives twice, the result is published twice and the
// transaction service ignores the second one.
export class EvaluateTransactionUseCase {
  constructor(
    private readonly evaluator: FraudEvaluator,
    private readonly results: ValidationResultPublisher,
  ) {}

  async execute({
    transactionExternalId,
    value,
  }: EvaluateTransactionCommand): Promise<FraudDecision> {
    const decision = this.evaluator.evaluate({ value });
    await this.results.publish({ transactionExternalId, decision });
    return decision;
  }
}
