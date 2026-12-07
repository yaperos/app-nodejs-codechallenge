import { randomUUIDv7 } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { KAFKA_PRODUCER } from '@app/common';
import { Topics, type TransactionCreatedEvent } from '@app/contracts';
import { lastValueFrom } from 'rxjs';
import { TransactionEventPublisher } from '../../domain/ports/transaction-event.publisher';
import { Transaction } from '../../domain/transaction';

// The key is transactionExternalId so the events of a transaction keep their order.
@Injectable()
export class KafkaTransactionEventPublisher
  extends TransactionEventPublisher
  implements OnModuleInit
{
  private readonly logger = new Logger(KafkaTransactionEventPublisher.name);

  constructor(@Inject(KAFKA_PRODUCER) private readonly kafka: ClientKafka) {
    super();
  }

  // Connect at startup to fail early if Kafka is down.
  async onModuleInit(): Promise<void> {
    await this.kafka.connect();
  }

  async publishCreated(transaction: Transaction): Promise<void> {
    const event: TransactionCreatedEvent = {
      eventId: randomUUIDv7(),
      occurredAt: new Date().toISOString(),
      transactionExternalId: transaction.transactionExternalId,
      value: transaction.value,
    };

    try {
      await lastValueFrom(
        this.kafka.emit(Topics.TRANSACTION_CREATED, {
          key: event.transactionExternalId,
          value: event,
        }),
      );
    } catch (error) {
      // Nothing sends the event again yet, so the transaction stays pending.
      const { message, stack } = error as Error;
      this.logger.error(
        `Could not publish ${Topics.TRANSACTION_CREATED} for transaction ${event.transactionExternalId}, it stays pending: ${message}`,
        stack,
      );
    }
  }
}
