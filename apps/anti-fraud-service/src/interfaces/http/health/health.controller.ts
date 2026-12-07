import { Controller, Get } from '@nestjs/common';
import { HealthCheckService, type HealthCheckResult } from '@nestjs/terminus';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';

/**
 * The service has no public API; it only works through Kafka.
 * - /health/live:  is the process alive? No dependencies; a failure means "restart me".
 * - /health/ready: can it do its work? It needs both the database and Kafka.
 * - /health:       same report as readiness, for monitoring and alerts.
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly kafka: KafkaHealthIndicator,
  ) {}

  @Get('live')
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  @Get('ready')
  ready(): Promise<HealthCheckResult> {
    return this.check();
  }

  @Get()
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.database.isHealthy('database'),
      () => this.kafka.isHealthy('kafka'),
    ]);
  }
}
