import { randomUUIDv7 } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { KAFKA_PRODUCER } from '@app/common';
import { Topics, TransactionStatus, type TransactionValidatedEvent } from '@app/contracts';
import { lastValueFrom } from 'rxjs';
import {
  type TransactionValidation,
  ValidationResultPublisher,
} from '../../application/ports/validation-result.publisher';

// The key is transactionExternalId so the messages of a transaction keep their order.
@Injectable()
export class KafkaValidationResultPublisher
  extends ValidationResultPublisher
  implements OnModuleInit
{
  constructor(@Inject(KAFKA_PRODUCER) private readonly kafka: ClientKafka) {
    super();
  }

  // Connect at startup to fail early if Kafka is down.
  async onModuleInit(): Promise<void> {
    await this.kafka.connect();
  }

  async publish({ transactionExternalId, decision }: TransactionValidation): Promise<void> {
    const event: TransactionValidatedEvent = {
      eventId: randomUUIDv7(),
      occurredAt: new Date().toISOString(),
      transactionExternalId,
      status: decision.status,
      // the rule name is only logged here
      ...(decision.status === TransactionStatus.REJECTED ? { reason: decision.reason } : {}),
    };

    await lastValueFrom(
      this.kafka.emit(Topics.TRANSACTION_VALIDATED, {
        key: transactionExternalId,
        value: event,
      }),
    );
  }
}
