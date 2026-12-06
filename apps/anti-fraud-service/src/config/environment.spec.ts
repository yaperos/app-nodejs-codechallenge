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
  ])('fails when %s is invalid (%s)', (name, value) => {
    expect(() => validate({ ...VALID_ENVIRONMENT, [name]: value })).toThrow(
      /Invalid environment configuration/,
    );
  });
});
