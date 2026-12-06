import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';
import { RedisHealthProbe } from './indicators/redis.health.js';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [DatabaseHealthIndicator, KafkaHealthIndicator, RedisHealthProbe],
})
export class HealthModule {}
