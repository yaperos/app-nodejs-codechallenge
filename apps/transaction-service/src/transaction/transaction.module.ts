import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KAFKA_PRODUCER, KafkaDeadLetterPublisher, MessageRetrier } from '@app/common';
import { CreateTransactionUseCase } from './application/create-transaction/create-transaction.use-case';
import { GetTransactionUseCase } from './application/get-transaction/get-transaction.use-case';
import { TransactionCache } from './application/ports/transaction.cache';
import { UpdateTransactionStatusUseCase } from './application/update-transaction-status/update-transaction-status.use-case';
import type { TransactionServiceEnv } from '../config/env.validation';
import { TransactionEventPublisher } from './domain/ports/transaction-event.publisher';
import { TransactionTypeRepository } from './domain/ports/transaction-type.repository';
import { TransactionRepository } from './domain/ports/transaction.repository';
import { RedisTransactionCache } from './infrastructure/cache/redis-transaction.cache';
import {
  createRedisClient,
  REDIS_CLIENT,
  type RedisClient,
} from './infrastructure/cache/redis.client';
import { TransactionController } from './infrastructure/http/transaction.controller';
import { KafkaTransactionEventPublisher } from './infrastructure/messaging/kafka-transaction-event.publisher';
import { buildKafkaProducerOptions } from './infrastructure/messaging/kafka.config';
import { TransactionValidatedConsumer } from './infrastructure/messaging/transaction-validated.consumer';
import {
  TransactionOrmEntity,
  TransactionTypeOrmEntity,
} from './infrastructure/persistence/entities';
import { TypeOrmTransactionTypeRepository } from './infrastructure/persistence/typeorm-transaction-type.repository';
import { TypeOrmTransactionRepository } from './infrastructure/persistence/typeorm-transaction.repository';

// The use cases don't use Nest decorators, so they are created with factories.
@Module({
  imports: [
    TypeOrmModule.forFeature([TransactionOrmEntity, TransactionTypeOrmEntity]),
    ClientsModule.registerAsync([
      {
        name: KAFKA_PRODUCER,
        inject: [ConfigService],
        useFactory: (config: ConfigService<TransactionServiceEnv, true>) =>
          buildKafkaProducerOptions({
            KAFKA_BROKERS: config.get('KAFKA_BROKERS', { infer: true }),
            KAFKA_CLIENT_ID_TRANSACTION: config.get('KAFKA_CLIENT_ID_TRANSACTION', { infer: true }),
          }),
      },
    ]),
  ],
  controllers: [TransactionController, TransactionValidatedConsumer],
  providers: [
    { provide: TransactionRepository, useClass: TypeOrmTransactionRepository },
    { provide: TransactionTypeRepository, useClass: TypeOrmTransactionTypeRepository },
    { provide: TransactionEventPublisher, useClass: KafkaTransactionEventPublisher },
    KafkaDeadLetterPublisher,
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<TransactionServiceEnv, true>) =>
        createRedisClient({
          host: config.get('REDIS_HOST', { infer: true }),
          port: config.get('REDIS_PORT', { infer: true }),
        }),
    },
    {
      provide: TransactionCache,
      inject: [REDIS_CLIENT, ConfigService],
      useFactory: (client: RedisClient, config: ConfigService<TransactionServiceEnv, true>) =>
        new RedisTransactionCache(client, {
          pendingSeconds: config.get('CACHE_TTL_PENDING_SECONDS', { infer: true }),
          finalSeconds: config.get('CACHE_TTL_FINAL_SECONDS', { infer: true }),
        }),
    },
    {
      provide: MessageRetrier,
      useFactory: (deadLetters: KafkaDeadLetterPublisher) => new MessageRetrier(deadLetters),
      inject: [KafkaDeadLetterPublisher],
    },
    {
      provide: CreateTransactionUseCase,
      useFactory: (
        transactions: TransactionRepository,
        transactionTypes: TransactionTypeRepository,
        events: TransactionEventPublisher,
      ) => new CreateTransactionUseCase(transactions, transactionTypes, events),
      inject: [TransactionRepository, TransactionTypeRepository, TransactionEventPublisher],
    },
    {
      provide: GetTransactionUseCase,
      useFactory: (transactions: TransactionRepository, cache: TransactionCache) =>
        new GetTransactionUseCase(transactions, cache),
      inject: [TransactionRepository, TransactionCache],
    },
    {
      provide: UpdateTransactionStatusUseCase,
      useFactory: (transactions: TransactionRepository, cache: TransactionCache) =>
        new UpdateTransactionStatusUseCase(transactions, cache),
      inject: [TransactionRepository, TransactionCache],
    },
  ],
})
export class TransactionModule {}
