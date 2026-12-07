import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../../../infrastructure/redis/redis.module.js';

export interface ComponentStatus {
  status: 'up' | 'down';
}

/**
 * Informational check: Redis is not critical (reads fall back to the database),
 * so its status is reported but never fails the health check.
 */
@Injectable()
export class RedisHealthProbe {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async check(): Promise<ComponentStatus> {
    try {
      await this.redis.ping();
      return { status: 'up' };
    } catch {
      return { status: 'down' };
    }
  }
}
