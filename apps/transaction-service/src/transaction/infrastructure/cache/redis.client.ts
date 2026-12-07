import { Logger } from '@nestjs/common';
import { createClient } from 'redis';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export interface RedisSettings {
  host: string;
  port: number;
}

// The commands the service uses, so the tests can pass a fake client.
export interface RedisClient {
  readonly isOpen: boolean;
  connect(): Promise<unknown>;
  close(): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options: { expiration: { type: 'EX'; value: number } },
  ): Promise<unknown>;
  del(key: string): Promise<number>;
}

const logger = new Logger('RedisClient');

// The cache is optional, so the client never blocks a request waiting for Redis:
// - disableOfflineQueue: while disconnected, commands fail at once instead of queuing.
// - it keeps reconnecting in the background, waiting up to 5 s between attempts.
// Connecting is started by the cache adapter, which also closes the client.
export function createRedisClient({ host, port }: RedisSettings): RedisClient {
  const client = createClient({
    socket: {
      host,
      port,
      connectTimeout: 1000,
      reconnectStrategy: (retries) => Math.min(250 * 2 ** retries, 5000),
    },
    disableOfflineQueue: true,
  });

  client.on('ready', () => logger.log(`Connected to Redis at ${host}:${port}`));
  // Without an error listener the client would crash the process. The adapter logs
  // the failures that affect requests, so this only goes to debug.
  client.on('error', (error: unknown) =>
    logger.debug(`Redis connection error: ${describeRedisError(error)}`),
  );

  return client;
}

// A refused connection has an empty message, only the code says what happened.
export function describeRedisError(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.message || (error as NodeJS.ErrnoException).code || error.name;
}
