import { HealthIndicatorService } from '@nestjs/terminus';
import type { Admin } from 'kafkajs';
import { KafkaHealthIndicator } from '../../src/health/kafka.health';

describe('KafkaHealthIndicator', () => {
  let admin: { connect: jest.Mock; describeCluster: jest.Mock; disconnect: jest.Mock };
  let indicator: KafkaHealthIndicator;

  beforeEach(() => {
    admin = {
      connect: jest.fn().mockResolvedValue(undefined),
      describeCluster: jest.fn().mockResolvedValue({
        brokers: [{ nodeId: 1, host: 'kafka', port: 29092 }],
        controller: 1,
        clusterId: 'local',
      }),
      disconnect: jest.fn().mockResolvedValue(undefined),
    };
    indicator = new KafkaHealthIndicator(new HealthIndicatorService(), admin as unknown as Admin);
  });

  it('is up with the number of brokers when the cluster answers', async () => {
    const result = await indicator.pingCheck('kafka', 1000);

    expect(result).toEqual({
      kafka: expect.objectContaining({ status: 'up', brokers: 1 }),
    });
  });

  it('is down with the error when no broker answers', async () => {
    admin.connect.mockRejectedValue(new Error('Connection error: ECONNREFUSED'));

    const result = await indicator.pingCheck('kafka', 1000);

    expect(result).toEqual({
      kafka: expect.objectContaining({
        status: 'down',
        message: 'Connection error: ECONNREFUSED',
      }),
    });
  });

  it('is down when the cluster does not answer in time', async () => {
    admin.describeCluster.mockReturnValue(new Promise(() => undefined));

    const result = await indicator.pingCheck('kafka', 20);

    expect(result).toEqual({ kafka: expect.objectContaining({ status: 'down' }) });
  });

  it('disconnects its admin client on shutdown', async () => {
    await indicator.onApplicationShutdown();

    expect(admin.disconnect).toHaveBeenCalledTimes(1);
  });
});
