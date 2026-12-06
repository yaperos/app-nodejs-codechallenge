import { Module } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { EvaluateTransactionUseCase } from './application/evaluate-transaction.use-case.js';
import { FRAUD_EVALUATOR, FraudEvaluator } from './domain/fraud-evaluator.js';
import { EVENT_PUBLISHER } from './domain/ports/event-publisher.js';
import { FRAUD_DECISION_REPOSITORY } from './domain/ports/fraud-decision.repository.js';
import { MaxAmountRule } from './domain/rules/max-amount.rule.js';
import { MAX_TRANSACTION_AMOUNT, RULES_VERSION } from './domain/rules/rules.config.js';
import { DeadLetterPublisher } from './infrastructure/kafka/dead-letter.publisher.js';
import { KafkaEventPublisher } from './infrastructure/kafka/kafka-event-publisher.js';
import { KafkaSubscriber } from './infrastructure/kafka/kafka-subscriber.js';
import { PrismaFraudDecisionRepository } from './infrastructure/prisma/prisma-fraud-decision.repository.js';
import { TransactionCreatedHandler } from './interfaces/kafka/transaction-created.handler.js';

/** Wires the ports (domain) to their adapters (infrastructure) and registers the rules. */
@Module({
  providers: [
    {
      provide: FRAUD_EVALUATOR,
      useFactory: (): FraudEvaluator =>
        new FraudEvaluator([new MaxAmountRule(new Decimal(MAX_TRANSACTION_AMOUNT))], RULES_VERSION),
    },
    { provide: FRAUD_DECISION_REPOSITORY, useClass: PrismaFraudDecisionRepository },
    { provide: EVENT_PUBLISHER, useClass: KafkaEventPublisher },
    EvaluateTransactionUseCase,
    DeadLetterPublisher,
    KafkaSubscriber,
    TransactionCreatedHandler,
  ],
})
export class FraudEvaluationModule {}
