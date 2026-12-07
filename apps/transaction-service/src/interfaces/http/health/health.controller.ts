import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthCheckService, type HealthCheckResult } from '@nestjs/terminus';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';
import { RedisHealthProbe } from './indicators/redis.health.js';
import { informational } from './informational.js';
import { ShutdownState } from './shutdown-state.js';

/**
 * Three questions, three endpoints:
 * - /health/live:  is the process alive? No dependencies; a failure means "restart me".
 * - /health/ready: can it serve requests? Only the database is required. Kafka is not: while it
 *   is down, transactions are still created and their events wait in the outbox, so the instance
 *   must keep receiving traffic. Kafka and Redis are reported for information. While the
 *   instance shuts down it answers 503, so the load balancer drains it first.
 * - /health:       full report for monitoring and alerts (the database and Kafka are critical).
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly kafka: KafkaHealthIndicator,
    private readonly redis: RedisHealthProbe,
    private readonly shutdown: ShutdownState,
  ) {}

  @Get('live')
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  @Get('ready')
  async ready(): Promise<HealthCheckResult> {
    if (this.shutdown.isDraining) {
      throw new ServiceUnavailableException('Shutting down');
    }
    const [result, kafka, redis] = await Promise.all([
      this.health.check([() => this.database.isHealthy('database')]),
      informational('kafka', () => this.kafka.isHealthy('kafka')),
      this.redis.check(),
    ]);

    return { ...result, details: { ...result.details, kafka, redis } };
  }

  @Get()
  async check(): Promise<HealthCheckResult> {
    const [result, redis] = await Promise.all([
      this.health.check([
        () => this.database.isHealthy('database'),
        () => this.kafka.isHealthy('kafka'),
      ]),
      this.redis.check(),
    ]);

    return { ...result, details: { ...result.details, redis } };
  }
}
