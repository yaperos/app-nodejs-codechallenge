import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Topic } from '@yape-transactions/event-contracts';
import { Kafka, type Consumer, type ConsumerCrashEvent } from 'kafkajs';
import type { EnvironmentVariables } from '../../config/environment.js';
import { errorMessage } from '../../shared/error-message.js';
import { isDeterministicError } from '../prisma/deterministic-error.js';
import { sleep } from '../../shared/sleep.js';
import { DeadLetterPublisher } from './dead-letter.publisher.js';
import { KAFKA_CLIENT } from './kafka.module.js';
import { MessageProcessor, type MessageHandler } from './message-processor.js';

/** Wait between attempts to start the consumer while Kafka is unavailable. */
const CONSUMER_START_RETRY_DELAY_MS = 5_000;

interface Subscription {
  topic: Topic;
  handler: MessageHandler;
}

/**
 * Consumes one topic with the service's consumer group. The offset of a message is committed
 * only after it is processed (see MessageProcessor for the error policy), so a crash means
 * the message is delivered again (handlers are idempotent).
 *
 * kafkajs restarts the consumer by itself after retriable errors. When it gives up (a crash
 * with `restart: false`), the process would stay alive and healthy without consuming, so the
 * subscriber replaces the consumer with a new one and subscribes again.
 */
@Injectable()
export class KafkaSubscriber implements OnModuleDestroy {
  private readonly logger = new Logger(KafkaSubscriber.name);
  private readonly kafka: Kafka;
  private readonly groupId: string;
  private consumer: Consumer;
  private subscription?: Subscription;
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
    this.kafka = kafka;
    this.groupId = config.get('KAFKA_GROUP_ID', { infer: true });
    this.consumer = this.createConsumer();
  }

  /**
   * Starts consuming in the background: the service does not wait for Kafka to be available.
   * One topic per subscriber.
   */
  subscribe(topic: Topic, handler: MessageHandler): void {
    if (this.subscription) {
      throw new Error(`Already subscribed to ${this.subscription.topic}`);
    }
    this.subscription = { topic, handler };
    void this.start(this.subscription);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await this.consumer.disconnect();
  }

  private createConsumer(): Consumer {
    const consumer = this.kafka.consumer({ groupId: this.groupId });
    consumer.on(consumer.events.CRASH, (event) => this.onCrash(consumer, event));
    return consumer;
  }

  private onCrash(consumer: Consumer, event: ConsumerCrashEvent): void {
    const { error, restart } = event.payload;
    this.logger.error({
      message: 'Kafka consumer crashed',
      error: error.message,
      willRestart: restart,
    });
    if (restart || this.stopping || consumer !== this.consumer || !this.subscription) {
      return;
    }
    void this.replaceConsumer(consumer, this.subscription);
  }

  private async replaceConsumer(crashed: Consumer, subscription: Subscription): Promise<void> {
    this.logger.warn({
      message: 'Replacing the crashed Kafka consumer',
      topic: subscription.topic,
    });
    await crashed.disconnect().catch((error: unknown) => {
      this.logger.warn({
        message: 'Could not disconnect the crashed consumer',
        error: errorMessage(error),
      });
    });
    this.consumer = this.createConsumer();
    await this.start(subscription);
  }

  private async start({ topic, handler }: Subscription): Promise<void> {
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
