import { graphql } from './support/graphql.js';

/** `__schema` is GraphQL's own introspection field. */
const SCHEMA_FIELD = '__schema';

describe('GraphQL playground (enabled in docker-compose)', () => {
  it('answers introspection queries, so the schema can be explored', async () => {
    const response = await graphql<Record<string, { queryType: { name: string } }>>(
      `{ ${SCHEMA_FIELD} { queryType { name } } }`,
    );

    expect(response.errors).toBeUndefined();
    expect(response.data?.[SCHEMA_FIELD]?.queryType.name).toBe('Query');
  });
});
