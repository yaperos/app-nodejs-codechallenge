import { type LoggingEnv, sharedEnvKeys } from '@app/common';
import Joi from 'joi';

export interface DatabaseEnv {
  DB_HOST: string;
  DB_PORT: number;
  DB_USERNAME: string;
  DB_PASSWORD: string;
  DB_NAME: string;
  DB_POOL_MAX: number;
  DB_POOL_CONNECTION_TIMEOUT_MS: number;
}

export interface KafkaEnv {
  KAFKA_BROKERS: string;
  KAFKA_CLIENT_ID_TRANSACTION: string;
}

export interface CacheEnv {
  REDIS_HOST: string;
  REDIS_PORT: number;
  CACHE_TTL_PENDING_SECONDS: number;
  CACHE_TTL_FINAL_SECONDS: number;
}

export interface TransactionServiceEnv extends DatabaseEnv, KafkaEnv, CacheEnv, LoggingEnv {
  TRANSACTION_SERVICE_PORT: number;
}

const databaseEnvKeys = {
  DB_HOST: Joi.string().hostname().required(),
  DB_PORT: Joi.number().port().default(5432),
  DB_USERNAME: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_NAME: Joi.string().required(),
  DB_POOL_MAX: Joi.number().integer().min(1).max(200).default(20),
  DB_POOL_CONNECTION_TIMEOUT_MS: Joi.number().integer().min(100).default(5000),
};

const cacheEnvKeys = {
  REDIS_HOST: Joi.string().hostname().default('localhost'),
  REDIS_PORT: Joi.number().port().default(6379),
  CACHE_TTL_PENDING_SECONDS: Joi.number().integer().min(1).default(5),
  CACHE_TTL_FINAL_SECONDS: Joi.number().integer().min(1).default(3600),
};

// unknown(true) because process.env has a lot of other variables.
export const transactionServiceEnvSchema = Joi.object<TransactionServiceEnv, true>({
  ...sharedEnvKeys,
  TRANSACTION_SERVICE_PORT: Joi.number().port().default(3000),
  ...databaseEnvKeys,
  ...cacheEnvKeys,
  KAFKA_CLIENT_ID_TRANSACTION: Joi.string().default('transaction-service'),
})
  .unknown(true)
  .prefs({ abortEarly: false });

// Used by the integration tests, they only need the database.
export const databaseEnvSchema = Joi.object<DatabaseEnv, true>(databaseEnvKeys)
  .unknown(true)
  .prefs({ abortEarly: false });

export function validateEnv<T>(schema: Joi.ObjectSchema<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.validate(env);
  if (result.error) {
    throw new Error(`Invalid environment: ${result.error.message}`);
  }
  return result.value;
}
