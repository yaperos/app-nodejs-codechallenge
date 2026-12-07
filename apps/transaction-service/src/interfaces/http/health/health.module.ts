import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';
import { RedisHealthProbe } from './indicators/redis.health.js';
import { ShutdownState } from './shutdown-state.js';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [DatabaseHealthIndicator, KafkaHealthIndicator, RedisHealthProbe, ShutdownState],
  exports: [ShutdownState],
})
export class HealthModule {}
