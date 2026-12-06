import { Module } from '@nestjs/common';
import { CreateTransactionUseCase } from './application/create-transaction.use-case.js';
import { GetTransactionUseCase } from './application/get-transaction.use-case.js';
import { OutboxPublisher } from './application/outbox-publisher.js';
import { EVENT_PUBLISHER } from './domain/ports/event-publisher.js';
import { OUTBOX_REPOSITORY } from './domain/ports/outbox.repository.js';
import { TRANSACTION_CATALOG } from './domain/ports/transaction-catalog.js';
import { TRANSACTION_REPOSITORY } from './domain/ports/transaction.repository.js';
import { KafkaEventPublisher } from './infrastructure/kafka/kafka-event-publisher.js';
import { PrismaOutboxRepository } from './infrastructure/prisma/prisma-outbox.repository.js';
import { PrismaTransactionCatalog } from './infrastructure/prisma/prisma-transaction.catalog.js';
import { PrismaTransactionRepository } from './infrastructure/prisma/prisma-transaction.repository.js';
import { TransactionResolver } from './interfaces/graphql/transaction.resolver.js';

/** Wires the ports (domain) to their adapters (infrastructure). */
@Module({
  providers: [
    { provide: TRANSACTION_REPOSITORY, useClass: PrismaTransactionRepository },
    { provide: OUTBOX_REPOSITORY, useClass: PrismaOutboxRepository },
    { provide: TRANSACTION_CATALOG, useClass: PrismaTransactionCatalog },
    { provide: EVENT_PUBLISHER, useClass: KafkaEventPublisher },
    OutboxPublisher,
    CreateTransactionUseCase,
    GetTransactionUseCase,
    TransactionResolver,
  ],
})
export class TransactionsModule {}
