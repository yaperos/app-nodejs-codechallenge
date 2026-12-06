import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer } from 'kafkajs';
import { TransactionStatus } from '../domain/transaction';
import { UpdateTransactionStatusUseCase } from '../application/use-cases/update-transaction-status.use-case';
import {
  TransactionStatusUpdatedEvent,
  TRANSACTION_STATUS_UPDATED_TOPIC,
} from './kafka-topics';

@Injectable()
export class TransactionStatusConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TransactionStatusConsumerService.name);
  private readonly consumer: Consumer;

  constructor(
    private readonly updateTransactionStatus: UpdateTransactionStatusUseCase,
    config: ConfigService,
  ) {
    const brokers = (config.get('KAFKA_BROKERS') ?? 'localhost:9092')
      .split(',')
      .map((broker: string) => broker.trim());
    this.consumer = new Kafka({ clientId: 'transactions-service', brokers }).consumer({
      groupId: 'transactions-status-consumer',
    });
  }

  async onModuleInit(): Promise<void> {
    await this.connectWithRetry();
    await this.consumer.subscribe({ topic: TRANSACTION_STATUS_UPDATED_TOPIC, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        const event = JSON.parse(message.value.toString()) as TransactionStatusUpdatedEvent;
        if (!event.transactionExternalId || !['approved', 'rejected'].includes(event.status)) {
          this.logger.warn('Ignoring an invalid transaction status event');
          return;
        }
        await this.updateTransactionStatus.execute(
          event.transactionExternalId,
          event.status as TransactionStatus,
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
