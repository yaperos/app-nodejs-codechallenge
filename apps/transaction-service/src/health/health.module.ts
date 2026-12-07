import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TerminusModule } from '@nestjs/terminus';
import { createKafkaHealthAdmin, KAFKA_HEALTH_ADMIN, KafkaHealthIndicator } from '@app/common';
import type { TransactionServiceEnv } from '../config/env.validation';
import { HealthController } from './health.controller';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [
    KafkaHealthIndicator,
    {
      provide: KAFKA_HEALTH_ADMIN,
      inject: [ConfigService],
      useFactory: (config: ConfigService<TransactionServiceEnv, true>) =>
        createKafkaHealthAdmin({
          clientId: config.get('KAFKA_CLIENT_ID_TRANSACTION', { infer: true }),
          brokers: config.get('KAFKA_BROKERS', { infer: true }),
        }),
    },
  ],
})
export class HealthModule {}
