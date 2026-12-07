import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TerminusModule, type HealthIndicatorResult } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { KafkaHealthIndicator } from './indicators/kafka.health.js';

type Status = 'up' | 'down';

function indicator(key: string, status: Status): HealthIndicatorResult {
  return { [key]: { status } };
}

async function createController(statuses: {
  database: Status;
  kafka: Status;
}): Promise<HealthController> {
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
    ],
  }).compile();

  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('is ok when the database and Kafka are up', async () => {
    const controller = await createController({ database: 'up', kafka: 'up' });

    await expect(controller.check()).resolves.toMatchObject({
      status: 'ok',
      details: { database: { status: 'up' }, kafka: { status: 'up' } },
    });
  });

  it.each([
    ['database', { database: 'down', kafka: 'up' }],
    ['kafka', { database: 'up', kafka: 'down' }],
  ] as const)('responds 503 when %s is down', async (_name, statuses) => {
    const controller = await createController(statuses);

    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('is alive while the process answers, whatever the state of the dependencies', async () => {
    const controller = await createController({ database: 'down', kafka: 'down' });

    await expect(controller.live()).resolves.toMatchObject({ status: 'ok' });
  });
});
