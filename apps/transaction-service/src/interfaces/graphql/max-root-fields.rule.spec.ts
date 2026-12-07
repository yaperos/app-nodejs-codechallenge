import { buildSchema, parse, validate } from 'graphql';
import { maxRootFieldsRule } from './max-root-fields.rule.js';

const schema = buildSchema(`
  type Transaction { value: Float }
  type Query { transaction(id: ID!): Transaction }
`);

function aliases(count: number, prefix = 't'): string {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${index}: transaction(id: "${index}") { value }`,
  ).join('\n');
}

function errorsOf(query: string, limit = 3): string[] {
  return validate(schema, parse(query), [maxRootFieldsRule(limit)]).map((error) => error.message);
}

describe('maxRootFieldsRule', () => {
  it('accepts an operation with up to the limit of root fields', () => {
    expect(errorsOf(`{ ${aliases(3)} }`)).toEqual([]);
  });

  it('rejects an operation with more root fields than the limit', () => {
    expect(errorsOf(`{ ${aliases(4)} }`)).toEqual([
      'The operation has 4 root fields; at most 3 are allowed',
    ]);
  });

  it('counts the fields brought in by fragments and inline fragments', () => {
    const query = `
      query { ...Batch ... on Query { ${aliases(2, 'inline')} } }
      fragment Batch on Query { ${aliases(2)} }
    `;

    expect(errorsOf(query)).toHaveLength(1);
  });

  it('counts a fragment spread twice only once', () => {
    const query = `
      query { ...Batch ...Batch }
      fragment Batch on Query { ${aliases(2)} }
    `;

    expect(errorsOf(query)).toEqual([]);
  });

  it('does not count nested fields', () => {
    expect(errorsOf(`{ transaction(id: "1") { value value value value } }`)).toEqual([]);
  });
});
