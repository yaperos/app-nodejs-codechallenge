import { validate } from './environment.js';

const VALID_ENVIRONMENT = {
  PORT: '3001',
  DATABASE_URL: 'postgresql://postgres:postgres@postgres:5432/anti_fraud_db',
  KAFKA_BROKERS: 'kafka:29092',
  KAFKA_CLIENT_ID: 'anti-fraud-service',
  KAFKA_GROUP_ID: 'anti-fraud-service',
};

describe('validate (environment)', () => {
  it('accepts a complete environment and converts PORT to a number', () => {
    const environment = validate(VALID_ENVIRONMENT);

    expect(environment.PORT).toBe(3001);
    expect(environment.KAFKA_GROUP_ID).toBe(VALID_ENVIRONMENT.KAFKA_GROUP_ID);
  });

  it('fails when a variable is missing', () => {
    const incomplete: Record<string, unknown> = { ...VALID_ENVIRONMENT };
    delete incomplete.KAFKA_BROKERS;

    expect(() => validate(incomplete)).toThrow(/KAFKA_BROKERS/);
  });

  it.each([
    ['PORT', 'not-a-number'],
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['KAFKA_GROUP_ID', ''],
    ['DATABASE_POOL_SIZE', '0'],
    ['KAFKA_PARTITIONS_CONCURRENCY', 'many'],
    ['KAFKA_SSL', 'yes'],
  ])('fails when %s is invalid (%s)', (name, value) => {
    expect(() => validate({ ...VALID_ENVIRONMENT, [name]: value })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it('applies defaults and reads booleans literally ("false" is false)', () => {
    expect(validate(VALID_ENVIRONMENT)).toMatchObject({
      DATABASE_POOL_SIZE: 10,
      KAFKA_PARTITIONS_CONCURRENCY: 3,
    });
    expect(validate({ ...VALID_ENVIRONMENT, KAFKA_SSL: 'false' }).KAFKA_SSL).toBe(false);
    expect(validate({ ...VALID_ENVIRONMENT, KAFKA_SSL: 'true' }).KAFKA_SSL).toBe(true);
  });

  it('reads the log level, info by default, and rejects an unknown one', () => {
    expect(validate(VALID_ENVIRONMENT).LOG_LEVEL).toBe('info');
    expect(validate({ ...VALID_ENVIRONMENT, LOG_LEVEL: 'warn' }).LOG_LEVEL).toBe('warn');
    expect(() => validate({ ...VALID_ENVIRONMENT, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });

  it('requires the SASL credentials when a mechanism is set', () => {
    expect(() => validate({ ...VALID_ENVIRONMENT, KAFKA_SASL_MECHANISM: 'plain' })).toThrow(
      /KAFKA_SASL_USERNAME/,
    );
  });
});
