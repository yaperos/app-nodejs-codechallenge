import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule } from '@nestjs/microservices';
import { KAFKA_PRODUCER, KafkaDeadLetterPublisher, MessageRetrier } from '@app/common';
import type { AntiFraudServiceEnv } from '../config/env.validation';
import { EvaluateTransactionUseCase } from './application/evaluate-transaction/evaluate-transaction.use-case';
import { ValidationResultPublisher } from './application/ports/validation-result.publisher';
import { FraudEvaluator } from './domain/fraud-evaluator';
import { MaxAmountRule } from './domain/rules/max-amount.rule';
import { KafkaValidationResultPublisher } from './infrastructure/messaging/kafka-validation-result.publisher';
import { buildKafkaProducerOptions } from './infrastructure/messaging/kafka.config';
import { TransactionCreatedConsumer } from './infrastructure/messaging/transaction-created.consumer';

// The evaluator and the use case don't use Nest decorators, so they are created with factories.
// To add a new rule, add it to the evaluator list.
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: KAFKA_PRODUCER,
        inject: [ConfigService],
        useFactory: (config: ConfigService<AntiFraudServiceEnv, true>) =>
          buildKafkaProducerOptions({
            KAFKA_BROKERS: config.get('KAFKA_BROKERS', { infer: true }),
            KAFKA_CLIENT_ID_ANTI_FRAUD: config.get('KAFKA_CLIENT_ID_ANTI_FRAUD', { infer: true }),
          }),
      },
    ]),
  ],
  controllers: [TransactionCreatedConsumer],
  providers: [
    { provide: ValidationResultPublisher, useClass: KafkaValidationResultPublisher },
    KafkaDeadLetterPublisher,
    {
      provide: MessageRetrier,
      inject: [KafkaDeadLetterPublisher],
      useFactory: (deadLetters: KafkaDeadLetterPublisher) => new MessageRetrier(deadLetters),
    },
    {
      provide: FraudEvaluator,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AntiFraudServiceEnv, true>) =>
        new FraudEvaluator([
          new MaxAmountRule(config.get('ANTI_FRAUD_MAX_VALUE', { infer: true })),
        ]),
    },
    {
      provide: EvaluateTransactionUseCase,
      inject: [FraudEvaluator, ValidationResultPublisher],
      useFactory: (evaluator: FraudEvaluator, results: ValidationResultPublisher) =>
        new EvaluateTransactionUseCase(evaluator, results),
    },
  ],
})
export class AntiFraudModule {}
