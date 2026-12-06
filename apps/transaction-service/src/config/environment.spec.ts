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
    ['DATABASE_POOL_SIZE', '0'],
    ['KAFKA_PARTITIONS_CONCURRENCY', 'many'],
    ['KAFKA_SSL', 'yes'],
    ['KAFKA_SASL_MECHANISM', 'oauthbearer'],
    ['GRAPHQL_PLAYGROUND_ENABLED', 'maybe'],
  ])('fails when %s is invalid (%s)', (name, value) => {
    expect(() => validate({ ...VALID_ENVIRONMENT, [name]: value })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it('applies safe defaults to the optional settings', () => {
    const environment = validate(VALID_ENVIRONMENT);

    expect(environment.DATABASE_POOL_SIZE).toBe(10);
    expect(environment.KAFKA_PARTITIONS_CONCURRENCY).toBe(3);
    expect(environment.KAFKA_SSL).toBeUndefined();
    expect(environment.KAFKA_SASL_MECHANISM).toBeUndefined();
    expect(environment.GRAPHQL_PLAYGROUND_ENABLED).toBe(false);
  });

  it('reads the log level, info by default, and rejects an unknown one', () => {
    expect(validate(VALID_ENVIRONMENT).LOG_LEVEL).toBe('info');
    expect(validate({ ...VALID_ENVIRONMENT, LOG_LEVEL: 'warn' }).LOG_LEVEL).toBe('warn');
    expect(() => validate({ ...VALID_ENVIRONMENT, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('reads the boolean "%s" literally (not as a non-empty string)', (raw, expected) => {
    const environment = validate({
      ...VALID_ENVIRONMENT,
      KAFKA_SSL: raw,
      GRAPHQL_PLAYGROUND_ENABLED: raw,
    });

    expect(environment.KAFKA_SSL).toBe(expected);
    expect(environment.GRAPHQL_PLAYGROUND_ENABLED).toBe(expected);
  });

  it('reads numeric settings', () => {
    const environment = validate({
      ...VALID_ENVIRONMENT,
      DATABASE_POOL_SIZE: '25',
      KAFKA_PARTITIONS_CONCURRENCY: '12',
    });

    expect(environment.DATABASE_POOL_SIZE).toBe(25);
    expect(environment.KAFKA_PARTITIONS_CONCURRENCY).toBe(12);
  });

  it('requires the SASL credentials when a mechanism is set', () => {
    expect(() => validate({ ...VALID_ENVIRONMENT, KAFKA_SASL_MECHANISM: 'scram-sha-512' })).toThrow(
      /KAFKA_SASL_USERNAME/,
    );
    expect(() =>
      validate({
        ...VALID_ENVIRONMENT,
        KAFKA_SASL_MECHANISM: 'scram-sha-512',
        KAFKA_SASL_USERNAME: 'user',
        KAFKA_SASL_PASSWORD: 'secret',
      }),
    ).not.toThrow();
  });
});
