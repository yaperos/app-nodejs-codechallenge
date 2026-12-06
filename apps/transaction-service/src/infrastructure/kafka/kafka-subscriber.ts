import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Topic } from '@yape-transactions/event-contracts';
import { Kafka, type Consumer } from 'kafkajs';
import type { EnvironmentVariables } from '../../config/environment.js';
import { errorMessage } from '../../shared/error-message.js';
import { isDeterministicError } from '../prisma/deterministic-error.js';
import { sleep } from '../../shared/sleep.js';
import { DeadLetterPublisher } from './dead-letter.publisher.js';
import { KAFKA_CLIENT } from './kafka.module.js';
import { MessageProcessor, type MessageHandler } from './message-processor.js';

/** Wait between attempts to start the consumer while Kafka is unavailable. */
const CONSUMER_START_RETRY_DELAY_MS = 5_000;

/**
 * Consumes one topic with the service's consumer group. The offset of a message is committed
 * only after it is processed (see MessageProcessor for the error policy), so a crash means
 * the message is delivered again (handlers are idempotent).
 */
@Injectable()
export class KafkaSubscriber implements OnModuleDestroy {
  private readonly logger = new Logger(KafkaSubscriber.name);
  private readonly consumer: Consumer;
  private readonly processor: MessageProcessor;
  /**
   * Partitions processed in parallel by this instance (KAFKA_PARTITIONS_CONCURRENCY). Messages of
   * a partition are still processed one at a time and in order, so the events of a transaction
   * (same key, same partition) stay ordered, and a message being retried only blocks its own
   * partition.
   */
  private readonly partitionsConcurrency: number;
  private stopping = false;

  constructor(
    @Inject(KAFKA_CLIENT) kafka: Kafka,
    config: ConfigService<EnvironmentVariables, true>,
    deadLetters: DeadLetterPublisher,
  ) {
    this.processor = new MessageProcessor(deadLetters, isDeterministicError);
    this.partitionsConcurrency = config.get('KAFKA_PARTITIONS_CONCURRENCY', { infer: true });
    this.consumer = kafka.consumer({ groupId: config.get('KAFKA_GROUP_ID', { infer: true }) });
    this.consumer.on(this.consumer.events.CRASH, (event) => {
      this.logger.error({
        message: 'Kafka consumer crashed',
        error: event.payload.error.message,
        willRestart: event.payload.restart,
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
          partitionsConsumedConcurrently: this.partitionsConcurrency,
          eachMessage: (payload) =>
            this.processor.process(
              {
                topic: payload.topic,
                partition: payload.partition,
                offset: payload.message.offset,
                key: payload.message.key?.toString() ?? null,
                value: payload.message.value?.toString() ?? null,
              },
              handler,
              { heartbeat: () => payload.heartbeat(), isStopping: () => this.stopping },
            ),
        });
        this.logger.log(`Consuming ${topic}`);
        return;
      } catch (error) {
        this.logger.warn({
          message: 'Could not start the Kafka consumer; retrying',
          topic,
          error: errorMessage(error),
          retryInMs: CONSUMER_START_RETRY_DELAY_MS,
        });
        await sleep(CONSUMER_START_RETRY_DELAY_MS);
      }
    }
  }
}
