import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TerminusModule, type HealthIndicatorResult } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';
import { RedisHealthProbe, type ComponentStatus } from './indicators/redis.health.js';
import { ShutdownState } from './shutdown-state.js';

type Status = 'up' | 'down';

function indicator(key: string, status: Status): HealthIndicatorResult {
  return { [key]: { status } };
}

async function createController(
  statuses: {
    database: Status;
    kafka: Status;
    redis: Status;
  },
  shutdown = new ShutdownState(),
): Promise<HealthController> {
  const moduleRef = await Test.createTestingModule({
    imports: [TerminusModule.forRoot({ logger: false })],
    controllers: [HealthController],
    providers: [
      {
        provide: DatabaseHealthIndicator,
        useValue: {
          isHealthy: (key: string) => Promise.resolve(indicator(key, statuses.database)),
        },
      },
      {
        provide: KafkaHealthIndicator,
        useValue: { isHealthy: (key: string) => Promise.resolve(indicator(key, statuses.kafka)) },
      },
      {
        provide: RedisHealthProbe,
        useValue: {
          check: (): Promise<ComponentStatus> => Promise.resolve({ status: statuses.redis }),
        },
      },
      { provide: ShutdownState, useValue: shutdown },
    ],
  }).compile();

  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('is ok when every dependency is up', async () => {
    const controller = await createController({ database: 'up', kafka: 'up', redis: 'up' });

    await expect(controller.check()).resolves.toMatchObject({
      status: 'ok',
      details: { database: { status: 'up' }, kafka: { status: 'up' }, redis: { status: 'up' } },
    });
  });

  it('stays ok when only Redis is down, reporting it in the details', async () => {
    const controller = await createController({ database: 'up', kafka: 'up', redis: 'down' });

    await expect(controller.check()).resolves.toMatchObject({
      status: 'ok',
      details: { redis: { status: 'down' } },
    });
  });

  it.each([
    ['database', { database: 'down', kafka: 'up', redis: 'up' }],
    ['kafka', { database: 'up', kafka: 'down', redis: 'up' }],
  ] as const)('responds 503 when %s is down', async (_name, statuses) => {
    const controller = await createController(statuses);

    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  describe('liveness (/health/live)', () => {
    it('is ok while the process answers, whatever the state of the dependencies', async () => {
      const controller = await createController({ database: 'down', kafka: 'down', redis: 'down' });

      await expect(controller.live()).resolves.toMatchObject({ status: 'ok' });
    });
  });

  describe('readiness (/health/ready)', () => {
    it('stays ready when Kafka and Redis are down (transactions wait in the outbox)', async () => {
      const controller = await createController({ database: 'up', kafka: 'down', redis: 'down' });

      await expect(controller.ready()).resolves.toMatchObject({
        status: 'ok',
        details: {
          database: { status: 'up' },
          kafka: { status: 'down' },
          redis: { status: 'down' },
        },
      });
    });

    it('is not ready while shutting down (503), so the load balancer drains the instance', async () => {
      const shutdown = new ShutdownState();
      const controller = await createController(
        { database: 'up', kafka: 'up', redis: 'up' },
        shutdown,
      );
      shutdown.startDraining();

      await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('is not ready without the database (503)', async () => {
      const controller = await createController({ database: 'down', kafka: 'up', redis: 'up' });

      await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
