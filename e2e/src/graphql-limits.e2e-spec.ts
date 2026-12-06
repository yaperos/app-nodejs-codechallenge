import { graphql } from './support/graphql.js';

/** Same limit as MAX_ROOT_FIELDS in transaction-service. */
const MAX_ROOT_FIELDS = 50;

function batchQuery(count: number): string {
  const fields = Array.from(
    { length: count },
    () =>
      `t${crypto.randomUUID().replaceAll('-', '')}: transaction(transactionExternalId: "${crypto.randomUUID()}") { value }`,
  );
  return `query Batch {\n${fields.join('\n')}\n}`;
}

describe('GraphQL operation limits', () => {
  it(`answers an operation with ${MAX_ROOT_FIELDS} root fields`, async () => {
    const response = await graphql<Record<string, unknown>>(batchQuery(MAX_ROOT_FIELDS));

    expect(response.errors).toBeUndefined();
    expect(Object.keys(response.data ?? {})).toHaveLength(MAX_ROOT_FIELDS);
  });

  it('rejects a larger operation before running it', async () => {
    const response = await graphql<Record<string, unknown>>(batchQuery(MAX_ROOT_FIELDS + 1));

    expect(response.data).toBeUndefined();
    expect(response.errors?.[0]?.extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED');
  });
});
