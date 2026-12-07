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
/**
 * Attempts given to an error that retrying cannot fix before its message goes to the DLQ
 * (about 7.5 s of backoff): a few, in case it was misclassified.
 */
export const MAX_DETERMINISTIC_ATTEMPTS = 5;

export interface ConsumedMessage {
  topic: string;
  partition: number;
  offset: string;
  key: string | null;
  value: string | null;
}

export type MessageHandler = (message: ConsumedMessage) => Promise<void>;

export interface DeadLetterSink {
  publish(message: ConsumedMessage, error: Error, attempts: number): Promise<void>;
}

/** Tells the errors that retrying can never fix (see isDeterministicError). */
export type DeterministicErrorCheck = (error: unknown) => error is Error;

export interface ProcessingContext {
  heartbeat: () => Promise<void>;
  isStopping: () => boolean;
}

/**
 * Error policy of the consumers. Returning means the message is done and its offset can be
 * committed; throwing means it is not, and Kafka delivers it again.
 *
 * - Poison message (InvalidEventError): retrying will never fix it, so it goes to the
 *   dead-letter queue at once and does not block the partition.
 * - Deterministic error (the data violates a database rule, or a bug): the message is valid but
 *   fails the same way every time. After MAX_DETERMINISTIC_ATTEMPTS it goes to the DLQ, so one
 *   message does not hold back every transaction of its partition.
 * - Any other error (database or Kafka down, timeout, unknown): retried with exponential backoff
 *   and no attempt limit. Blocking the partition is correct here: the next messages would fail
 *   the same way, and once the infrastructure is back nothing has been lost. Sending them to the
 *   DLQ would leave transactions pending.
 *
 * If publishing to the DLQ fails, the message is retried like any other error: it is never lost.
 */
export class MessageProcessor {
  private readonly logger = new Logger(MessageProcessor.name);

  constructor(
    private readonly deadLetters: DeadLetterSink,
    private readonly isDeterministic: DeterministicErrorCheck,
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
        await this.handleOnce(message, handler, attempt);
        return;
      } catch (error) {
        // On shutdown the offset stays uncommitted: the message is processed again on restart.
        if (context.isStopping()) {
          throw error;
        }
        this.logger.error({
          message: 'Failed to process a Kafka message; retrying',
          ...this.describe(message),
          attempt,
          retryInMs: delayMs,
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

  /** Runs the handler once; returns when the message is done (processed or dead-lettered). */
  private async handleOnce(
    message: ConsumedMessage,
    handler: MessageHandler,
    attempt: number,
  ): Promise<void> {
    try {
      await handler(message);
    } catch (error) {
      if (error instanceof InvalidEventError) {
        await this.deadLetters.publish(message, error, attempt);
        this.logger.warn({
          message: 'Invalid message sent to the dead-letter queue',
          ...this.describe(message),
          error: error.message,
        });
        return;
      }
      if (attempt >= MAX_DETERMINISTIC_ATTEMPTS && this.isDeterministic(error)) {
        await this.deadLetters.publish(message, error, attempt);
        this.logger.error({
          message: 'Message failed the same way on every attempt; sent to the dead-letter queue',
          ...this.describe(message),
          attempts: attempt,
          error: error.message,
          deadLettered: true,
        });
        return;
      }
      throw error;
    }
  }

  private describe(message: ConsumedMessage) {
    return {
      topic: message.topic,
      partition: message.partition,
      offset: message.offset,
      transactionExternalId: message.key,
    };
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
