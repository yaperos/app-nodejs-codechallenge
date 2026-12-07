import type { LogLevel } from '@nestjs/common';
import Joi from 'joi';
import { LOG_LEVELS } from '../logging/logger';

export interface LoggingEnv {
  NODE_ENV: 'development' | 'production' | 'test';
  LOG_LEVEL: LogLevel;
}

// Env variables used by both services.
export const sharedEnvKeys = {
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  LOG_LEVEL: Joi.string()
    .valid(...LOG_LEVELS)
    .default('log'),
  KAFKA_BROKERS: Joi.string()
    .pattern(/^[\w.-]+:\d+(,[\w.-]+:\d+)*$/)
    .required(),
};
