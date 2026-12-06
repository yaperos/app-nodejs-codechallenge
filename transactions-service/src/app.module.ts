import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxEventEntity } from './transactions/outbox-event.entity';
import { TransactionEntity } from './transactions/transaction.entity';
import { TransactionsController } from './transactions/transactions.controller';
import { OutboxPublisherService } from './kafka/outbox-publisher.service';
import { TransactionStatusConsumerService } from './kafka/transaction-status-consumer.service';
import { CreateTransactionUseCase } from './application/use-cases/create-transaction.use-case';
import { GetTransactionUseCase } from './application/use-cases/get-transaction.use-case';
import { UpdateTransactionStatusUseCase } from './application/use-cases/update-transaction-status.use-case';
import { TRANSACTION_REPOSITORY } from './application/ports/transaction-repository.port';
import { TypeOrmTransactionRepositoryAdapter } from './adapters/persistence/typeorm-transaction-repository.adapter';
import { TypeOrmOutboxRepositoryAdapter } from './adapters/persistence/typeorm-outbox-repository.adapter';
import { KafkaEventPublisherAdapter } from './adapters/messaging/kafka-event-publisher.adapter';
import { EVENT_PUBLISHER } from './application/ports/event-publisher.port';
import { OUTBOX_REPOSITORY } from './application/ports/outbox-repository.port';
import { TRANSACTION_CACHE } from './application/ports/transaction-cache.port';
import { RedisTransactionCacheAdapter } from './adapters/cache/redis-transaction-cache.adapter';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('DB_HOST', 'localhost'),
        port: Number(config.get('DB_PORT', 5432)),
        username: config.get<string>('DB_USER', 'postgres'),
        password: config.get<string>('DB_PASSWORD', 'postgres'),
        database: config.get<string>('DB_NAME', 'transactions'),
        entities: [TransactionEntity, OutboxEventEntity],
        synchronize: config.get('DB_SYNCHRONIZE', 'false') === 'true',
      }),
    }),
    TypeOrmModule.forFeature([TransactionEntity]),
  ],
  controllers: [TransactionsController],
  providers: [
    CreateTransactionUseCase,
    GetTransactionUseCase,
    UpdateTransactionStatusUseCase,
    TypeOrmTransactionRepositoryAdapter,
    { provide: TRANSACTION_REPOSITORY, useExisting: TypeOrmTransactionRepositoryAdapter },
    TypeOrmOutboxRepositoryAdapter,
    { provide: OUTBOX_REPOSITORY, useExisting: TypeOrmOutboxRepositoryAdapter },
    KafkaEventPublisherAdapter,
    { provide: EVENT_PUBLISHER, useExisting: KafkaEventPublisherAdapter },
    OutboxPublisherService,
    TransactionStatusConsumerService,
    RedisTransactionCacheAdapter,
    { provide: TRANSACTION_CACHE, useExisting: RedisTransactionCacheAdapter },
  ],
})
export class AppModule {}
