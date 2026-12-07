import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import type { LoggingEnv } from '../config/env';

export const LOG_LEVELS = [
  'verbose',
  'debug',
  'log',
  'warn',
  'error',
  'fatal',
] as const satisfies readonly LogLevel[];

export function logLevelsFrom(minimum: LogLevel): LogLevel[] {
  return LOG_LEVELS.slice(LOG_LEVELS.indexOf(minimum));
}

// JSON logs in production, colored text otherwise.
export function buildLogger(service: string, env: LoggingEnv): ConsoleLogger {
  return new ConsoleLogger({
    prefix: service,
    json: env.NODE_ENV === 'production',
    logLevels: logLevelsFrom(env.LOG_LEVEL),
  });
}
