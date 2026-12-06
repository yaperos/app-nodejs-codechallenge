import { Controller, Get } from '@nestjs/common';
import { HealthCheckService, type HealthCheckResult } from '@nestjs/terminus';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';
import { RedisHealthProbe } from './indicators/redis.health.js';

/**
 * Single health endpoint. The database and Kafka are critical: if either is down the
 * response is 503. Redis is informational and only appears in the details.
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly kafka: KafkaHealthIndicator,
    private readonly redis: RedisHealthProbe,
  ) {}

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
