import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer } from 'kafkajs';
import { EventPublisherPort, OutboxMessage } from '../../application/ports/event-publisher.port';

@Injectable()
export class KafkaEventPublisherAdapter
  implements EventPublisherPort, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(KafkaEventPublisherAdapter.name);
  private readonly producer: Producer;

  constructor(config: ConfigService) {
    const brokers = (config.get('KAFKA_BROKERS') ?? 'localhost:9092')
      .split(',')
      .map((broker: string) => broker.trim());
    this.producer = new Kafka({ clientId: 'transactions-service', brokers }).producer();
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

  async publish(message: OutboxMessage): Promise<void> {
    await this.producer.send({
      topic: message.topic,
      messages: [{ key: message.messageKey, value: JSON.stringify(message.payload) }],
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.disconnect();
  }
}
