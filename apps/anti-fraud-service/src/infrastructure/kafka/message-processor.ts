import { Logger } from '@nestjs/common';
import { errorMessage } from '../../shared/error-message.js';
import { InvalidEventError } from '../../shared/invalid-event.error.js';
import { sleep as defaultSleep } from '../../shared/sleep.js';

export const CONSUMER_RETRY_INITIAL_DELAY_MS = 500;
export const CONSUMER_RETRY_MAX_DELAY_MS = 30_000;
/**
 * While waiting to retry, the consumer heartbeats at this interval, well below the session
 * timeout (30 s by default); otherwise the broker would expel it from the group.
 */
export const HEARTBEAT_INTERVAL_MS = 3_000;

export interface ConsumedMessage {
  topic: string;
  partition: number;
  offset: string;
  key: string | null;
  value: string | null;
}

export type MessageHandler = (message: ConsumedMessage) => Promise<void>;

export interface DeadLetterSink {
  publish(message: ConsumedMessage, error: Error): Promise<void>;
}

export interface ProcessingContext {
  heartbeat: () => Promise<void>;
  isStopping: () => boolean;
}

/**
 * Error policy of the consumers. Returning means the message is done and its offset can be
 * committed; throwing means it is not, and Kafka delivers it again.
 *
 * - Poison message (InvalidEventError): retrying will never fix it, so it goes to the
 *   dead-letter queue and does not block the partition.
 * - Any other error (database or Kafka down, timeout, or even a bug): the message is valid,
 *   so it is retried with exponential backoff and no attempt limit. Blocking the partition is
 *   correct here: the next messages would fail the same way, and once the infrastructure is
 *   back nothing has been lost. Sending them to the DLQ would leave transactions pending forever.
 */
export class MessageProcessor {
  private readonly logger = new Logger(MessageProcessor.name);

  constructor(
    private readonly deadLetters: DeadLetterSink,
    private readonly sleep: (milliseconds: number) => Promise<void> = defaultSleep,
  ) {}

  async process(
    message: ConsumedMessage,
    handler: MessageHandler,
    context: ProcessingContext,
  ): Promise<void> {
    let delayMs = CONSUMER_RETRY_INITIAL_DELAY_MS;

    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.handleOnce(message, handler);
        return;
      } catch (error) {
        // On shutdown the offset stays uncommitted: the message is processed again on restart.
        if (context.isStopping()) {
          throw error;
        }
        this.logger.error({
          message: 'Failed to process a Kafka message; retrying',
          topic: message.topic,
          partition: message.partition,
          offset: message.offset,
          transaction_external_id: message.key,
          attempt,
          retry_in_ms: delayMs,
          error: errorMessage(error),
        });

        await this.waitWithHeartbeat(delayMs, context);
        if (context.isStopping()) {
          throw error;
        }
        delayMs = Math.min(delayMs * 2, CONSUMER_RETRY_MAX_DELAY_MS);
      }
    }
  }

  /** A poison message is moved to the DLQ; if that fails, the error is retried like any other. */
  private async handleOnce(message: ConsumedMessage, handler: MessageHandler): Promise<void> {
    try {
      await handler(message);
    } catch (error) {
      if (!(error instanceof InvalidEventError)) {
        throw error;
      }
      await this.deadLetters.publish(message, error);
      this.logger.warn({
        message: 'Invalid message sent to the dead-letter queue',
        topic: message.topic,
        partition: message.partition,
        offset: message.offset,
        transaction_external_id: message.key,
        error: error.message,
      });
    }
  }

  /** Sleeps in heartbeat-sized steps. A failing heartbeat (e.g. a rebalance) is thrown. */
  private async waitWithHeartbeat(totalMs: number, context: ProcessingContext): Promise<void> {
    let remainingMs = totalMs;
    while (remainingMs > 0 && !context.isStopping()) {
      const stepMs = Math.min(remainingMs, HEARTBEAT_INTERVAL_MS);
      await this.sleep(stepMs);
      remainingMs -= stepMs;
      await context.heartbeat();
    }
  }
}
