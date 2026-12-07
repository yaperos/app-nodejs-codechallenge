import {
  databaseEnvSchema,
  transactionServiceEnvSchema,
  validateEnv,
} from '../../../src/config/env.validation';

describe('transactionServiceEnvSchema', () => {
  const validEnv = {
    DB_HOST: 'localhost',
    DB_USERNAME: 'postgres',
    DB_PASSWORD: 'postgres',
    DB_NAME: 'transactions_db',
    KAFKA_BROKERS: 'localhost:9092',
  };

  it('accepts a minimal valid env and applies defaults', () => {
    const { error, value } = transactionServiceEnvSchema.validate(validEnv);

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      NODE_ENV: 'development',
      LOG_LEVEL: 'log',
      TRANSACTION_SERVICE_PORT: 3000,
      DB_PORT: 5432,
      DB_POOL_MAX: 20,
      DB_POOL_CONNECTION_TIMEOUT_MS: 5000,
      KAFKA_CLIENT_ID_TRANSACTION: 'transaction-service',
      REDIS_HOST: 'localhost',
      REDIS_PORT: 6379,
      CACHE_TTL_PENDING_SECONDS: 5,
      CACHE_TTL_FINAL_SECONDS: 3600,
    });
  });

  it('converts numeric strings coming from process.env', () => {
    const { error, value } = transactionServiceEnvSchema.validate({
      ...validEnv,
      TRANSACTION_SERVICE_PORT: '8080',
      DB_POOL_MAX: '50',
    });

    expect(error).toBeUndefined();
    expect(value.TRANSACTION_SERVICE_PORT).toBe(8080);
    expect(value.DB_POOL_MAX).toBe(50);
  });

  it('ignores unrelated variables (process.env carries many)', () => {
    const { error } = transactionServiceEnvSchema.validate({ ...validEnv, PATH: '/usr/bin' });

    expect(error).toBeUndefined();
  });

  it('reports every missing required variable at once', () => {
    const { error } = transactionServiceEnvSchema.validate({});

    const missing = error?.details.map((detail) => detail.context?.key);
    expect(missing).toEqual(
      expect.arrayContaining(['DB_HOST', 'DB_USERNAME', 'DB_PASSWORD', 'DB_NAME', 'KAFKA_BROKERS']),
    );
  });

  it.each(['localhost', 'localhost:9092,', 'kafka:abc', 'a b:9092'])(
    'rejects malformed KAFKA_BROKERS "%s"',
    (brokers) => {
      const { error } = transactionServiceEnvSchema.validate({
        ...validEnv,
        KAFKA_BROKERS: brokers,
      });

      expect(error?.details[0]?.context?.key).toBe('KAFKA_BROKERS');
    },
  );

  it('accepts a comma-separated broker list', () => {
    const { error } = transactionServiceEnvSchema.validate({
      ...validEnv,
      KAFKA_BROKERS: 'kafka-1:29092,kafka-2:29092',
    });

    expect(error).toBeUndefined();
  });

  it.each(['verbose', 'debug', 'log', 'warn', 'error', 'fatal'])(
    'accepts LOG_LEVEL "%s"',
    (level) => {
      const { error } = transactionServiceEnvSchema.validate({ ...validEnv, LOG_LEVEL: level });

      expect(error).toBeUndefined();
    },
  );

  it.each(['info', 'LOG', ''])('rejects LOG_LEVEL "%s", which Nest does not know', (level) => {
    const { error } = transactionServiceEnvSchema.validate({ ...validEnv, LOG_LEVEL: level });

    expect(error?.details[0]?.context?.key).toBe('LOG_LEVEL');
  });

  it.each([
    ['DB_POOL_CONNECTION_TIMEOUT_MS', 50],
    ['REDIS_PORT', 70000],
    ['CACHE_TTL_PENDING_SECONDS', 0],
    ['CACHE_TTL_FINAL_SECONDS', 1.5],
  ])('rejects %s = %p', (key, value) => {
    const { error } = transactionServiceEnvSchema.validate({ ...validEnv, [key]: value });

    expect(error?.details[0]?.context?.key).toBe(key);
  });

  it.each([0, 201])('rejects DB_POOL_MAX out of range (%i)', (poolMax) => {
    const { error } = transactionServiceEnvSchema.validate({ ...validEnv, DB_POOL_MAX: poolMax });

    expect(error?.details[0]?.context?.key).toBe('DB_POOL_MAX');
  });
});

describe('databaseEnvSchema', () => {
  const dbEnv = {
    DB_HOST: 'localhost',
    DB_USERNAME: 'postgres',
    DB_PASSWORD: 'postgres',
    DB_NAME: 'transactions_db',
  };

  it('does not require the Kafka or HTTP variables', () => {
    const { error, value } = databaseEnvSchema.validate(dbEnv);

    expect(error).toBeUndefined();
    expect(value).toMatchObject({ DB_PORT: 5432, DB_POOL_MAX: 20 });
  });

  it('applies the same rules as the full schema', () => {
    const { error } = databaseEnvSchema.validate({ ...dbEnv, DB_PORT: '99999' });

    expect(error?.details[0]?.context?.key).toBe('DB_PORT');
  });
});

describe('validateEnv', () => {
  it('returns the converted values', () => {
    const env = validateEnv(databaseEnvSchema, {
      DB_HOST: 'localhost',
      DB_USERNAME: 'postgres',
      DB_PASSWORD: 'postgres',
      DB_NAME: 'transactions_db',
      DB_PORT: '5433',
    });

    expect(env.DB_PORT).toBe(5433);
  });

  it('throws listing every invalid variable', () => {
    expect(() => validateEnv(databaseEnvSchema, {})).toThrow(
      /Invalid environment: .*DB_HOST.*DB_USERNAME.*DB_PASSWORD.*DB_NAME/,
    );
  });
});
