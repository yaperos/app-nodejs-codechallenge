import { Inject, Injectable } from '@nestjs/common';
import { ClientKafka, KafkaContext } from '@nestjs/microservices';
import type { Topic } from '@app/contracts';
import { lastValueFrom } from 'rxjs';
import { KAFKA_PRODUCER } from './kafka-options';

// Sends messages that cannot be processed to a DLT so they don't block the partition.
@Injectable()
export class KafkaDeadLetterPublisher {
  constructor(@Inject(KAFKA_PRODUCER) private readonly kafka: ClientKafka) {}

  // Same key and value as the original message, plus headers with the source and the error.
  async publish(
    context: KafkaContext,
    deadLetterTopic: Topic,
    errorMessage: string,
    attempts = 1,
  ): Promise<void> {
    const message = context.getMessage();

    await lastValueFrom(
      this.kafka.emit(deadLetterTopic, {
        // already decoded by Nest, the producer encodes them again
        key: message.key,
        value: message.value,
        headers: {
          'x-original-topic': context.getTopic(),
          'x-original-partition': String(context.getPartition()),
          'x-original-offset': message.offset,
          'x-error-message': errorMessage,
          'x-failed-at': new Date().toISOString(),
          'x-attempts': String(attempts),
        },
      }),
    );
  }
}
