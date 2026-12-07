import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validate } from './config/environment.js';
import { FraudEvaluationModule } from './fraud-evaluation.module.js';
import { KafkaModule } from './infrastructure/kafka/kafka.module.js';
import { PrismaModule } from './infrastructure/prisma/prisma.module.js';
import { HealthModule } from './interfaces/http/health/health.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    PrismaModule,
    KafkaModule,
    FraudEvaluationModule,
    HealthModule,
  ],
})
export class AppModule {}
