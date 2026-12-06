import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AntiFraudService } from './anti-fraud/anti-fraud.service';
import { ValidateTransactionUseCase } from './application/use-cases/validate-transaction.use-case';
import { TRANSACTION_STATUS_PUBLISHER } from './application/ports/transaction-status-publisher.port';
import { KafkaDecisionPublisherAdapter } from './adapters/messaging/kafka-decision-publisher.adapter';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [
    KafkaDecisionPublisherAdapter,
    { provide: TRANSACTION_STATUS_PUBLISHER, useExisting: KafkaDecisionPublisherAdapter },
    ValidateTransactionUseCase,
    AntiFraudService,
  ],
})
export class AppModule {}
