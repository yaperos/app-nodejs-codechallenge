import {
  CREATE_TRANSACTION,
  graphql,
  validInput,
  type CreateTransactionInput,
  type TransactionResult,
} from './support/graphql.js';

const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
const CONCURRENT_REQUESTS = 5;

function createTransaction(input: CreateTransactionInput, idempotencyKey?: string) {
  const headers: Record<string, string> =
    idempotencyKey === undefined ? {} : { 'Idempotency-Key': idempotencyKey };
  return graphql<{ createTransaction: TransactionResult }>(CREATE_TRANSACTION, { input }, headers);
}

function newKey(): string {
  return `e2e-${crypto.randomUUID()}`;
}

describe('Idempotency-Key', () => {
  it('returns the same transaction when the same request is retried', async () => {
    const key = newKey();
    const input = validInput();

    const first = await createTransaction(input, key);
    const retry = await createTransaction(input, key);

    expect(first.errors).toBeUndefined();
    expect(retry.errors).toBeUndefined();
    expect(retry.data!.createTransaction.transactionExternalId).toBe(
      first.data!.createTransaction.transactionExternalId,
    );
  });

  it('rejects a key reused with a different request', async () => {
    const key = newKey();
    await createTransaction(validInput({ value: 100 }), key);

    const response = await createTransaction(validInput({ value: 200 }), key);

    expect(response.data).toBeNull();
    expect(response.errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('creates a single transaction for concurrent requests with the same key', async () => {
    const key = newKey();
    const input = validInput();

    const responses = await Promise.all(
      Array.from({ length: CONCURRENT_REQUESTS }, () => createTransaction(input, key)),
    );

    const ids = new Set(
      responses.map((response) => response.data?.createTransaction.transactionExternalId),
    );
    expect(responses.every((response) => response.errors === undefined)).toBe(true);
    expect(ids.size).toBe(1);
  });

  it('rejects a key longer than 255 characters with BAD_USER_INPUT', async () => {
    const response = await createTransaction(
      validInput(),
      'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH + 1),
    );

    expect(response.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  });

  it('creates a new transaction for every request without a key', async () => {
    const input = validInput();

    const first = await createTransaction(input);
    const second = await createTransaction(input);

    expect(second.data!.createTransaction.transactionExternalId).not.toBe(
      first.data!.createTransaction.transactionExternalId,
    );
  });
});
