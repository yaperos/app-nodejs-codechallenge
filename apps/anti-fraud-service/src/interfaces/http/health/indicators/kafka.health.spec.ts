import { jest } from '@jest/globals';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { Kafka } from 'kafkajs';
import { HEALTH_CHECK_TIMEOUT_MS } from '../health.constants.js';
import { KafkaHealthIndicator } from './kafka.health.js';

function createAdmin() {
  return {
    connect: jest.fn(() => Promise.resolve()),
    describeCluster: jest.fn(() => Promise.resolve({})),
    disconnect: jest.fn(() => Promise.resolve()),
  };
}

function createIndicator(admin: ReturnType<typeof createAdmin>): KafkaHealthIndicator {
  const kafka = { admin: () => admin } as unknown as Kafka;
  return new KafkaHealthIndicator(kafka, new HealthIndicatorService());
}

describe('KafkaHealthIndicator', () => {
  afterEach(() => jest.useRealTimers());

  it('is up when the cluster answers, reusing the admin connection', async () => {
    const admin = createAdmin();
    const indicator = createIndicator(admin);

    await expect(indicator.isHealthy('kafka')).resolves.toEqual({ kafka: { status: 'up' } });
    await indicator.isHealthy('kafka');

    expect(admin.connect).toHaveBeenCalledTimes(1);
    expect(admin.describeCluster).toHaveBeenCalledTimes(2);
  });

  it('is down when the cluster cannot be described', async () => {
    const admin = createAdmin();
    admin.describeCluster.mockRejectedValueOnce(new Error('broker not available'));
    const indicator = createIndicator(admin);

    await expect(indicator.isHealthy('kafka')).resolves.toEqual({
      kafka: { status: 'down', message: 'broker not available' },
    });
  });

  it('retries the connection on the next check after a failed attempt', async () => {
    const admin = createAdmin();
    admin.connect.mockRejectedValueOnce(new Error('connection refused'));
    const indicator = createIndicator(admin);

    await expect(indicator.isHealthy('kafka')).resolves.toMatchObject({
      kafka: { status: 'down' },
    });
    await expect(indicator.isHealthy('kafka')).resolves.toEqual({ kafka: { status: 'up' } });
    expect(admin.connect).toHaveBeenCalledTimes(2);
  });

  it('is down when Kafka does not answer in time', async () => {
    jest.useFakeTimers();
    const admin = createAdmin();
    admin.describeCluster.mockReturnValueOnce(new Promise(() => undefined));
    const indicator = createIndicator(admin);

    const result = indicator.isHealthy('kafka');
    await jest.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS);

    await expect(result).resolves.toEqual({
      kafka: { status: 'down', message: expect.stringContaining('timed out') as string },
    });
  });
});
