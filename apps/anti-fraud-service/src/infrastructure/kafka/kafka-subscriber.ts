import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Topic } from '@yape-transactions/event-contracts';
import { Kafka, type Consumer } from 'kafkajs';
import type { EnvironmentVariables } from '../../config/environment.js';
import { errorMessage } from '../../shared/error-message.js';
import { sleep } from '../../shared/sleep.js';
import { KAFKA_CLIENT } from './kafka.module.js';

/** Wait between attempts to start the consumer while Kafka is unavailable. */
const CONSUMER_START_RETRY_DELAY_MS = 5_000;

export interface ConsumedMessage {
  topic: string;
  partition: number;
  offset: string;
  key: string | null;
  value: string | null;
}

export type MessageHandler = (message: ConsumedMessage) => Promise<void>;

/**
 * Consumes one topic with the service's consumer group. The offset of a message is committed
 * only after its handler succeeds, so a crash or an error means the message is delivered
 * again (handlers are idempotent).
 */
@Injectable()
export class KafkaSubscriber implements OnModuleDestroy {
  private readonly logger = new Logger(KafkaSubscriber.name);
  private readonly consumer: Consumer;
  private stopping = false;

  constructor(
    @Inject(KAFKA_CLIENT) kafka: Kafka,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.consumer = kafka.consumer({ groupId: config.get('KAFKA_GROUP_ID', { infer: true }) });
    this.consumer.on(this.consumer.events.CRASH, (event) => {
      this.logger.error({
        message: 'Kafka consumer crashed',
        error: event.payload.error.message,
        will_restart: event.payload.restart,
      });
    });
  }

  /** Starts consuming in the background: the service does not wait for Kafka to be available. */
  subscribe(topic: Topic, handler: MessageHandler): void {
    void this.start(topic, handler);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await this.consumer.disconnect();
  }

  private async start(topic: Topic, handler: MessageHandler): Promise<void> {
    while (!this.stopping) {
      try {
        await this.consumer.connect();
        // Only applies when the group has no committed offset yet: events published before
        // the group existed are not skipped.
        await this.consumer.subscribe({ topics: [topic], fromBeginning: true });
        await this.consumer.run({
          eachMessage: ({ topic: source_topic, partition, message }) =>
            this.process(handler, {
              topic: source_topic,
              partition,
              offset: message.offset,
              key: message.key?.toString() ?? null,
              value: message.value?.toString() ?? null,
            }),
        });
        this.logger.log(`Consuming ${topic}`);
        return;
      } catch (error) {
        this.logger.warn({
          message: 'Could not start the Kafka consumer; retrying',
          topic,
          error: errorMessage(error),
          retry_in_ms: CONSUMER_START_RETRY_DELAY_MS,
        });
        await sleep(CONSUMER_START_RETRY_DELAY_MS);
      }
    }
  }

  private async process(handler: MessageHandler, message: ConsumedMessage): Promise<void> {
    try {
      await handler(message);
    } catch (error) {
      // Rethrown: kafkajs retries the message and, if it keeps failing, restarts the consumer
      // from the last committed offset, so the message is not lost.
      this.logger.error({
        message: 'Failed to process a Kafka message',
        topic: message.topic,
        partition: message.partition,
        offset: message.offset,
        transaction_external_id: message.key,
        error: errorMessage(error),
      });
      throw error;
    }
  }
}
