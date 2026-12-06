import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import { ApplyFraudDecisionUseCase } from '../../application/apply-fraud-decision.use-case.js';
import { KafkaSubscriber } from '../../infrastructure/kafka/kafka-subscriber.js';
import { parseTransactionEvaluatedEvent } from './transaction-evaluated.parser.js';

/** Applies the anti-fraud decision to the transaction status. */
@Injectable()
export class TransactionEvaluatedHandler implements OnApplicationBootstrap {
  constructor(
    private readonly subscriber: KafkaSubscriber,
    private readonly applyFraudDecision: ApplyFraudDecisionUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.subscriber.subscribe(TOPICS.TRANSACTION_EVALUATED, (message) =>
      this.handle(message.value),
    );
  }

  async handle(raw: string | null): Promise<void> {
    const event = parseTransactionEvaluatedEvent(raw);
    await this.applyFraudDecision.execute({
      transaction_external_id: event.transaction_external_id,
      decision: event.decision,
    });
  }
}
