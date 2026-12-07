import { antiFraudServiceEnvSchema } from '../../../src/config/env.validation';

describe('antiFraudServiceEnvSchema', () => {
  const validEnv = { KAFKA_BROKERS: 'localhost:9092' };

  it('accepts a minimal valid env and applies defaults', () => {
    const { error, value } = antiFraudServiceEnvSchema.validate(validEnv);

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      NODE_ENV: 'development',
      LOG_LEVEL: 'log',
      ANTI_FRAUD_SERVICE_PORT: 3001,
      ANTI_FRAUD_MAX_VALUE: 1000,
      KAFKA_CLIENT_ID_ANTI_FRAUD: 'anti-fraud-service',
    });
  });

  it('requires KAFKA_BROKERS', () => {
    const { error } = antiFraudServiceEnvSchema.validate({});

    expect(error?.details[0]?.context?.key).toBe('KAFKA_BROKERS');
  });

  it('accepts a configurable decimal limit', () => {
    const { error, value } = antiFraudServiceEnvSchema.validate({
      ...validEnv,
      ANTI_FRAUD_MAX_VALUE: '2500.50',
    });

    expect(error).toBeUndefined();
    expect(value.ANTI_FRAUD_MAX_VALUE).toBe(2500.5);
  });

  it.each(['localhost', 'kafka:abc'])('rejects malformed KAFKA_BROKERS "%s"', (brokers) => {
    const { error } = antiFraudServiceEnvSchema.validate({ KAFKA_BROKERS: brokers });

    expect(error?.details[0]?.context?.key).toBe('KAFKA_BROKERS');
  });

  it('rejects a LOG_LEVEL Nest does not know', () => {
    const { error } = antiFraudServiceEnvSchema.validate({ ...validEnv, LOG_LEVEL: 'info' });

    expect(error?.details[0]?.context?.key).toBe('LOG_LEVEL');
  });

  it.each([0, -1, 'abc'])('rejects an invalid ANTI_FRAUD_MAX_VALUE (%p)', (maxValue) => {
    const { error } = antiFraudServiceEnvSchema.validate({
      ...validEnv,
      ANTI_FRAUD_MAX_VALUE: maxValue,
    });

    expect(error?.details[0]?.context?.key).toBe('ANTI_FRAUD_MAX_VALUE');
  });
});
