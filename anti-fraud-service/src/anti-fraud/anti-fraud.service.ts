import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Consumer, Kafka } from 'kafkajs';
import { ValidateTransactionUseCase } from '../application/use-cases/validate-transaction.use-case';
import { TRANSACTION_CREATED_TOPIC } from '../application/transaction-events';
import type { TransactionCreatedEvent } from '../application/transaction-events';

@Injectable()
export class AntiFraudService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AntiFraudService.name);
  private readonly consumer: Consumer;

  constructor(
    config: ConfigService,
    private readonly validateTransaction: ValidateTransactionUseCase,
  ) {
    const brokers = (config.get('KAFKA_BROKERS') ?? 'localhost:9092')
      .split(',')
      .map((broker: string) => broker.trim());
    const kafka = new Kafka({ clientId: 'anti-fraud-service', brokers });
    this.consumer = kafka.consumer({ groupId: 'anti-fraud-consumer' });
  }

  async onModuleInit(): Promise<void> {
    await this.connectWithRetry();
    await this.consumer.subscribe({ topic: TRANSACTION_CREATED_TOPIC, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        let event: TransactionCreatedEvent;
        try {
          event = JSON.parse(message.value.toString()) as TransactionCreatedEvent;
        } catch {
          this.logger.error('Ignoring malformed transaction.created event');
          return;
        }
        if (!event.transactionExternalId || !Number.isFinite(Number(event.value))) {
          this.logger.error('Ignoring invalid transaction.created event');
          return;
        }

        const result = await this.validateTransaction.execute(event);
        this.logger.log(
          `Transaction ${event.transactionExternalId} ${result.status} by antifraud rule`,
        );
      },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.disconnect();
  }

  private async connectWithRetry(): Promise<void> {
    for (let attempt = 1; attempt <= 30; attempt += 1) {
      try {
        await this.consumer.connect();
        return;
      } catch (error) {
        if (attempt === 30) throw error;
        this.logger.warn(`Kafka not ready (attempt ${attempt}/30); retrying`);
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
  }
}
