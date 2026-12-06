import { validate } from './environment.js';

const VALID_ENVIRONMENT = {
  PORT: '3000',
  DATABASE_URL: 'postgresql://postgres:postgres@postgres:5432/transactions_db',
  KAFKA_BROKERS: 'kafka:29092',
  KAFKA_CLIENT_ID: 'transaction-service',
  KAFKA_GROUP_ID: 'transaction-service',
  REDIS_URL: 'redis://redis:6379',
};

describe('validate (environment)', () => {
  it('accepts a complete environment and converts PORT to a number', () => {
    const environment = validate(VALID_ENVIRONMENT);

    expect(environment.PORT).toBe(3000);
    expect(environment.DATABASE_URL).toBe(VALID_ENVIRONMENT.DATABASE_URL);
  });

  it('fails when a variable is missing', () => {
    const incomplete: Record<string, unknown> = { ...VALID_ENVIRONMENT };
    delete incomplete.DATABASE_URL;

    expect(() => validate(incomplete)).toThrow(/DATABASE_URL/);
  });

  it.each([
    ['PORT', 'not-a-number'],
    ['PORT', '70000'],
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['REDIS_URL', 'localhost:6379'],
    ['KAFKA_BROKERS', ''],
  ])('fails when %s is invalid (%s)', (name, value) => {
    expect(() => validate({ ...VALID_ENVIRONMENT, [name]: value })).toThrow(
      /Invalid environment configuration/,
    );
  });
});
