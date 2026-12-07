import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Kafka, Partitioners, type Producer } from 'kafkajs';
import { KAFKA_CLIENT } from './kafka.module.js';
import type { ConsumedMessage, DeadLetterSink } from './message-processor.js';

/** Every consumed topic has a dead-letter topic with this suffix (see event-contracts TOPICS). */
const DEAD_LETTER_SUFFIX = '.dlq';
const ACKS_ALL_REPLICAS = -1;

/**
 * Copies a message that cannot be processed, untouched (its value may not even be valid JSON), to the
 * dead-letter topic. The headers keep the context needed to diagnose it and to re-inject it
 * into the original topic once the cause is fixed.
 */
@Injectable()
export class DeadLetterPublisher implements DeadLetterSink, OnModuleDestroy {
  private readonly producer: Producer;
  private connection?: Promise<void>;

  constructor(@Inject(KAFKA_CLIENT) kafka: Kafka) {
    this.producer = kafka.producer({
      idempotent: true,
      maxInFlightRequests: 1,
      createPartitioner: Partitioners.DefaultPartitioner,
    });
  }

  async publish(message: ConsumedMessage, error: Error, attempts: number): Promise<void> {
    await this.connect();
    await this.producer.send({
      topic: `${message.topic}${DEAD_LETTER_SUFFIX}`,
      acks: ACKS_ALL_REPLICAS,
      messages: [
        {
          key: message.key,
          value: message.value,
          headers: {
            'x-original-topic': message.topic,
            'x-original-partition': String(message.partition),
            'x-original-offset': message.offset,
            'x-error-type': error.name,
            'x-error-message': error.message,
            'x-attempts': String(attempts),
            'x-failed-at': new Date().toISOString(),
          },
        },
      ],
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.disconnect();
  }

  private connect(): Promise<void> {
    this.connection ??= this.producer.connect().catch((error: unknown) => {
      this.connection = undefined;
      throw error;
    });
    return this.connection;
  }
}
