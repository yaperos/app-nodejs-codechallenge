import { ANTI_FRAUD_SERVICE_URL, TRANSACTION_SERVICE_URL } from './support/environment.js';

interface HealthResponse {
  status: string;
  details: Record<string, { status: string }>;
}

async function getHealth(url: string): Promise<{ status: number; body: HealthResponse }> {
  const response = await fetch(url);
  return { status: response.status, body: (await response.json()) as HealthResponse };
}

describe('Health checks', () => {
  it.each([
    // transaction-service is reached through the load balancer.
    ['transaction-service', TRANSACTION_SERVICE_URL, ['database', 'kafka', 'redis']],
    // anti-fraud-service publishes no port: it is only reachable inside the Docker network.
    ['anti-fraud-service', ANTI_FRAUD_SERVICE_URL, ['database', 'kafka']],
  ])('%s full report responds 200 with every dependency up', async (_name, url, dependencies) => {
    const { status, body } = await getHealth(`${url}/health`);

    expect(status).toBe(200);
    expect(body.status).toBe('ok');
    for (const dependency of dependencies) {
      expect(body.details[dependency]).toEqual({ status: 'up' });
    }
  });

  it.each([
    ['transaction-service', TRANSACTION_SERVICE_URL],
    ['anti-fraud-service', ANTI_FRAUD_SERVICE_URL],
  ])('%s is alive (liveness) and ready (readiness)', async (_name, url) => {
    const live = await getHealth(`${url}/health/live`);
    const ready = await getHealth(`${url}/health/ready`);

    expect(live.status).toBe(200);
    expect(ready.status).toBe(200);
    expect(ready.body.details.database).toEqual({ status: 'up' });
  });
});
