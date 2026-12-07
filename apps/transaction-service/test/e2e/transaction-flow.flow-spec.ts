// Full flow against the running system: Postgres, Kafka and both services.
// Start them first (docker compose up --build, or pnpm infra:up and both services),
// then run pnpm test:e2e:flow.
// Expects ANTI_FRAUD_MAX_VALUE=1000, the value in .env.example.
const TRANSACTION_URL = process.env.FLOW_TRANSACTION_URL ?? 'http://localhost:3000';
const ANTI_FRAUD_URL = process.env.FLOW_ANTI_FRAUD_URL ?? 'http://localhost:3001';

const TIMEOUT_MS = 10_000;
const POLL_EVERY_MS = 250;

interface TransactionBody {
  transactionExternalId: string;
  transactionStatus: { name: string };
}

async function createTransaction(value: number): Promise<TransactionBody> {
  const response = await fetch(`${TRANSACTION_URL}/api/v1/transactions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      accountExternalIdDebit: crypto.randomUUID(),
      accountExternalIdCredit: crypto.randomUUID(),
      tranferTypeId: 1,
      value,
    }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as TransactionBody;
}

// Reads the transaction until it leaves pending or the time runs out.
async function waitForFinalStatus(transactionExternalId: string): Promise<string> {
  const deadline = Date.now() + TIMEOUT_MS;
  let status = 'pending';
  while (status === 'pending' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_EVERY_MS));
    const response = await fetch(`${TRANSACTION_URL}/api/v1/transactions/${transactionExternalId}`);
    status = ((await response.json()) as TransactionBody).transactionStatus.name;
  }
  return status;
}

async function expectRunning(name: string, url: string): Promise<void> {
  const response = await fetch(`${url}/health`).catch(() => undefined);
  if (!response?.ok) {
    throw new Error(`${name} is not running at ${url}. Start the system before this test.`);
  }
}

describe('Transaction flow', () => {
  beforeAll(async () => {
    await expectRunning('transaction-service', TRANSACTION_URL);
    await expectRunning('anti-fraud-service', ANTI_FRAUD_URL);
  });

  it.each([
    [120, 'approved'],
    [1000, 'approved'],
    [1500, 'rejected'],
  ])(
    'a transaction of %p ends %s',
    async (value, expected) => {
      const created = await createTransaction(value);
      expect(created.transactionStatus.name).toBe('pending');

      expect(await waitForFinalStatus(created.transactionExternalId)).toBe(expected);
    },
    TIMEOUT_MS + 5_000,
  );
});
