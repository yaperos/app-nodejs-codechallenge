import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Kafka, Partitioners, type Message, type Producer } from 'kafkajs';
import type { EventMessage, EventPublisher } from '../../domain/ports/event-publisher.js';
import { KAFKA_CLIENT } from './kafka.module.js';

/** Wait for every in-sync replica to acknowledge (required by the idempotent producer). */
const ACKS_ALL_REPLICAS = -1;

/**
 * Idempotent producer: the broker discards duplicates caused by the producer's own retries.
 * Duplicates from other sources (e.g. a lost ack) are absorbed by idempotent consumers.
 */
@Injectable()
export class KafkaEventPublisher implements EventPublisher, OnModuleDestroy {
  private readonly producer: Producer;
  private connection?: Promise<void>;

  constructor(@Inject(KAFKA_CLIENT) kafka: Kafka) {
    this.producer = kafka.producer({
      idempotent: true,
      maxInFlightRequests: 1,
      createPartitioner: Partitioners.DefaultPartitioner,
    });
  }

  async publish(message: EventMessage): Promise<void> {
    await this.connect();
    await this.producer.send({
      topic: message.topic,
      acks: ACKS_ALL_REPLICAS,
      messages: [{ key: message.key, value: JSON.stringify(message.payload) }],
    });
  }

  async publishBatch(messages: readonly EventMessage[]): Promise<void> {
    if (messages.length === 0) {
      return;
    }

    const messagesByTopic = new Map<string, Message[]>();
    for (const message of messages) {
      const topicMessages = messagesByTopic.get(message.topic) ?? [];
      topicMessages.push({ key: message.key, value: JSON.stringify(message.payload) });
      messagesByTopic.set(message.topic, topicMessages);
    }

    await this.connect();
    await this.producer.sendBatch({
      acks: ACKS_ALL_REPLICAS,
      topicMessages: [...messagesByTopic].map(([topic, topicMessages]) => ({
        topic,
        messages: topicMessages,
      })),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.disconnect();
  }

  /** Connects lazily, so the service starts even if Kafka is down; retried after a failure. */
  private connect(): Promise<void> {
    this.connection ??= this.producer.connect().catch((error: unknown) => {
      this.connection = undefined;
      throw error;
    });
    return this.connection;
  }
}
