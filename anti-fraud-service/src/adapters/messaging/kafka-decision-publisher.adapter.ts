import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer } from 'kafkajs';
import { TRANSACTION_STATUS_UPDATED_TOPIC } from '../../application/transaction-events';
import type { TransactionStatusUpdatedEvent } from '../../application/transaction-events';
import type { TransactionStatusPublisherPort } from '../../application/ports/transaction-status-publisher.port';

@Injectable()
export class KafkaDecisionPublisherAdapter
  implements TransactionStatusPublisherPort, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(KafkaDecisionPublisherAdapter.name);
  private readonly producer: Producer;

  constructor(config: ConfigService) {
    const brokers = (config.get('KAFKA_BROKERS') ?? 'localhost:9092')
      .split(',')
      .map((broker: string) => broker.trim());
    this.producer = new Kafka({ clientId: 'anti-fraud-service', brokers }).producer();
  }

  async onModuleInit(): Promise<void> {
    for (let attempt = 1; attempt <= 30; attempt += 1) {
      try {
        await this.producer.connect();
        return;
      } catch (error) {
        if (attempt === 30) throw error;
        this.logger.warn(`Kafka not ready (attempt ${attempt}/30); retrying`);
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
  }

  async publish(event: TransactionStatusUpdatedEvent): Promise<void> {
    await this.producer.send({
      topic: TRANSACTION_STATUS_UPDATED_TOPIC,
      messages: [
        {
          key: event.transactionExternalId,
          value: JSON.stringify(event),
        },
      ],
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.disconnect();
  }
}
