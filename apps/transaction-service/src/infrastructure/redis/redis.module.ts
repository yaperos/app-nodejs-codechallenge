import { Global, Inject, Logger, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { EnvironmentVariables } from '../../config/environment.js';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

/**
 * Redis is not critical: when it is down, commands must fail fast so callers fall back
 * to the database. By default ioredis queues commands while disconnected and retries them,
 * which would make requests hang instead.
 */
export const REDIS_COMMAND_TIMEOUT_MS = 100;
const REDIS_MAX_RETRIES_PER_REQUEST = 1;

export function createRedisClient(url: string): Redis {
  const logger = new Logger('Redis');
  const client = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: REDIS_MAX_RETRIES_PER_REQUEST,
    commandTimeout: REDIS_COMMAND_TIMEOUT_MS,
  });

  // Log only state changes: while Redis is down, ioredis emits an error on every reconnect attempt.
  let connected = true;
  client.on('ready', () => {
    if (!connected) logger.log('Connection restored');
    connected = true;
  });
  client.on('error', (error: Error) => {
    if (connected) logger.warn(`Connection lost: ${error.message}`);
    connected = false;
  });

  return client;
}

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>): Redis =>
        createRedisClient(config.get('REDIS_URL', { infer: true })),
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnModuleDestroy {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}
