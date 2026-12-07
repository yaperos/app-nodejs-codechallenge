import { type LoggingEnv, sharedEnvKeys } from '@app/common';
import Joi from 'joi';

export interface KafkaEnv {
  KAFKA_BROKERS: string;
  KAFKA_CLIENT_ID_ANTI_FRAUD: string;
}

export interface AntiFraudServiceEnv extends KafkaEnv, LoggingEnv {
  ANTI_FRAUD_SERVICE_PORT: number;
  ANTI_FRAUD_MAX_VALUE: number;
}

// unknown(true) because process.env has a lot of other variables.
export const antiFraudServiceEnvSchema = Joi.object<AntiFraudServiceEnv, true>({
  ...sharedEnvKeys,
  ANTI_FRAUD_SERVICE_PORT: Joi.number().port().default(3001),
  ANTI_FRAUD_MAX_VALUE: Joi.number().positive().default(1000),
  KAFKA_CLIENT_ID_ANTI_FRAUD: Joi.string().default('anti-fraud-service'),
})
  .unknown(true)
  .prefs({ abortEarly: false });
