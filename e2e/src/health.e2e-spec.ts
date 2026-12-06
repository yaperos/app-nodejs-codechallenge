import { ANTI_FRAUD_SERVICE_URL, TRANSACTION_SERVICE_URL } from './support/environment.js';

interface HealthResponse {
  status: string;
  details: Record<string, { status: string }>;
}

describe('Health checks', () => {
  it.each([
    ['transaction-service', TRANSACTION_SERVICE_URL, ['database', 'kafka', 'redis']],
    // anti-fraud-service publishes no host port: it is only reachable inside the Docker network.
    ['anti-fraud-service', ANTI_FRAUD_SERVICE_URL, ['database', 'kafka']],
  ])('%s responds 200 with every dependency up', async (_name, url, dependencies) => {
    const response = await fetch(`${url}/health`);
    const body = (await response.json()) as HealthResponse;

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    for (const dependency of dependencies) {
      expect(body.details[dependency]).toEqual({ status: 'up' });
    }
  });
});
