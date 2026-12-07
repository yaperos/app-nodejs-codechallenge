import { setTimeout as wait } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import type { KafkaContext } from '@nestjs/microservices';
import type { Topic } from '@app/contracts';
import type { KafkaDeadLetterPublisher } from './kafka-dead-letter.publisher';

// Wait before each retry: the first attempt plus 3 retries.
export const RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

export interface MessageRetryOptions {
  deadLetterTopic: Topic;
  // Errors that would fail the same way again, like an invalid payload. They are not retried.
  isPermanent: (error: unknown) => boolean;
}

// Retries a failed message with exponential backoff. When it still fails, or the error is
// permanent, the message goes to the DLT and the offset is committed.
// If the DLT can't be written the error is thrown, so Kafka delivers the message again.
export class MessageRetrier {
  private readonly logger = new Logger(MessageRetrier.name);

  constructor(
    private readonly deadLetters: KafkaDeadLetterPublisher,
    private readonly delaysMs: readonly number[] = RETRY_DELAYS_MS,
    private readonly sleep: (ms: number) => Promise<unknown> = wait,
  ) {}

  async run(
    context: KafkaContext,
    options: MessageRetryOptions,
    work: () => Promise<void>,
  ): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await work();
        return;
      } catch (error) {
        const delay = this.delaysMs[attempt - 1];
        if (options.isPermanent(error) || delay === undefined) {
          await this.sendToDeadLetter(context, options, error, attempt);
          return;
        }
        this.logger.warn(
          `Attempt ${attempt} on ${context.getTopic()} failed ${where(context)}, retrying in ${delay} ms: ${messageOf(error)}`,
        );
        await this.sleep(delay);
        // so the broker doesn't think the consumer is dead while it waits
        await context.getHeartbeat()();
      }
    }
  }

  private async sendToDeadLetter(
    context: KafkaContext,
    { deadLetterTopic, isPermanent }: MessageRetryOptions,
    error: unknown,
    attempts: number,
  ): Promise<void> {
    const message = messageOf(error);
    await this.deadLetters.publish(context, deadLetterTopic, message, attempts);

    if (isPermanent(error)) {
      this.logger.warn(`Message moved to ${deadLetterTopic} ${where(context)}: ${message}`);
      return;
    }
    this.logger.error(
      `Message moved to ${deadLetterTopic} after ${attempts} attempts ${where(context)}: ${message}`,
      error instanceof Error ? error.stack : undefined,
    );
  }
}

function where(context: KafkaContext): string {
  return `(partition ${context.getPartition()}, offset ${context.getMessage().offset})`;
}

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  // pg throws an AggregateError without message when it can't connect
  const inner = error instanceof AggregateError ? error.errors.map(messageOf).join('; ') : '';
  return error.message || inner || error.name;
}
