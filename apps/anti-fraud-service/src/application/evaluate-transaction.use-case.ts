import { Inject, Injectable, Logger } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { FraudDecision } from '../domain/fraud-decision.js';
import { FRAUD_EVALUATOR, FraudEvaluator } from '../domain/fraud-evaluator.js';
import { EVENT_PUBLISHER, type EventPublisher } from '../domain/ports/event-publisher.js';
import {
  FRAUD_DECISION_REPOSITORY,
  type FraudDecisionRepository,
} from '../domain/ports/fraud-decision.repository.js';
import type { TransactionToEvaluate } from '../domain/transaction-to-evaluate.js';

@Injectable()
export class EvaluateTransactionUseCase {
  private readonly logger = new Logger(EvaluateTransactionUseCase.name);

  constructor(
    @Inject(FRAUD_DECISION_REPOSITORY) private readonly decisions: FraudDecisionRepository,
    @Inject(FRAUD_EVALUATOR) private readonly evaluator: FraudEvaluator,
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
  ) {}

  /**
   * Decides once per transaction and always publishes the decision. A redelivered message
   * re-emits the stored decision instead of being ignored: if an instance stored the decision
   * and crashed before publishing it, ignoring the duplicate would leave the transaction
   * pending forever.
   */
  async execute(transaction: TransactionToEvaluate): Promise<FraudDecision> {
    const decision = await this.resolveDecision(transaction);

    await this.publisher.publish({
      topic: TOPICS.TRANSACTION_EVALUATED,
      key: decision.transaction_external_id,
      payload: decision.toEvaluatedEvent(),
    });

    return decision;
  }

  private async resolveDecision(transaction: TransactionToEvaluate): Promise<FraudDecision> {
    // An optimization: the guarantee of a single decision is the primary key (saveIfAbsent).
    const existing = await this.decisions.findByTransactionId(transaction.transaction_external_id);
    if (existing) {
      this.logger.log({
        message: 'Transaction already evaluated; re-emitting its decision',
        transaction_external_id: existing.transaction_external_id,
        decision: existing.decision,
      });
      return existing;
    }

    const decision = await this.decisions.saveIfAbsent(this.evaluator.evaluate(transaction));
    this.logger.log({
      message: 'Transaction evaluated',
      transaction_external_id: decision.transaction_external_id,
      decision: decision.decision,
      reasons: decision.reasons,
      rules_version: decision.rules_version,
    });
    return decision;
  }
}
