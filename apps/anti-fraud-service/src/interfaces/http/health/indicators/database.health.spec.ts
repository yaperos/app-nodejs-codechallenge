import { jest } from '@jest/globals';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { PrismaService } from '../../../../infrastructure/prisma/prisma.service.js';
import { DatabaseHealthIndicator } from './database.health.js';

function createIndicator(queryRaw: () => Promise<unknown>): DatabaseHealthIndicator {
  const prisma = { $queryRaw: jest.fn(queryRaw) } as unknown as PrismaService;
  return new DatabaseHealthIndicator(prisma, new HealthIndicatorService());
}

describe('DatabaseHealthIndicator', () => {
  it('is up when the database answers', async () => {
    const indicator = createIndicator(() => Promise.resolve([{ '?column?': 1 }]));

    await expect(indicator.isHealthy('database')).resolves.toEqual({
      database: { status: 'up' },
    });
  });

  it('is down with the error message when the query fails', async () => {
    const indicator = createIndicator(() => Promise.reject(new Error('connection refused')));

    await expect(indicator.isHealthy('database')).resolves.toEqual({
      database: { status: 'down', message: 'connection refused' },
    });
  });
});
