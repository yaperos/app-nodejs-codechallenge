import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { HealthIndicatorService, type HealthIndicatorResult } from '@nestjs/terminus';
import { Kafka, type Admin } from 'kafkajs';
import { KAFKA_CLIENT } from '../../../../infrastructure/kafka/kafka.module.js';
import { errorMessage } from '../../../../shared/error-message.js';
import { withTimeout } from '../../../../shared/with-timeout.js';
import { HEALTH_CHECK_TIMEOUT_MS } from '../health.constants.js';

/** The health check has its own timeout; the admin client should not keep retrying behind it. */
const KAFKA_ADMIN_RETRIES = 1;

@Injectable()
export class KafkaHealthIndicator implements OnModuleDestroy {
  private readonly admin: Admin;
  private connection?: Promise<void>;

  constructor(
    @Inject(KAFKA_CLIENT) kafka: Kafka,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {
    this.admin = kafka.admin({ retry: { retries: KAFKA_ADMIN_RETRIES } });
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicatorService.check(key);
    try {
      await withTimeout(this.describeCluster(), HEALTH_CHECK_TIMEOUT_MS);
      return indicator.up();
    } catch (error) {
      return indicator.down({ message: errorMessage(error) });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.admin.disconnect();
  }

  private async describeCluster(): Promise<void> {
    await this.connect();
    await this.admin.describeCluster();
  }

  /** Connects lazily and reuses the connection; a failed attempt is retried on the next check. */
  private connect(): Promise<void> {
    this.connection ??= this.admin.connect().catch((error: unknown) => {
      this.connection = undefined;
      throw error;
    });
    return this.connection;
  }
}
