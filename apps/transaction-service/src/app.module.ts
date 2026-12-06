import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validate } from './config/environment.js';
import { KafkaModule } from './infrastructure/kafka/kafka.module.js';
import { PrismaModule } from './infrastructure/prisma/prisma.module.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { GraphqlApiModule } from './interfaces/graphql/graphql-api.module.js';
import { HealthModule } from './interfaces/http/health/health.module.js';
import { TransactionsModule } from './transactions.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    PrismaModule,
    KafkaModule,
    RedisModule,
    GraphqlApiModule,
    TransactionsModule,
    HealthModule,
  ],
})
export class AppModule {}
