import { ConsoleLogger, type LogLevel } from '@nestjs/common';

export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;
export type LogLevelName = (typeof LOG_LEVELS)[number];

/** Nest levels enabled by each LOG_LEVEL: a level includes every more severe one. */
const NEST_LEVELS: Record<LogLevelName, LogLevel[]> = {
  error: ['fatal', 'error'],
  warn: ['fatal', 'error', 'warn'],
  info: ['fatal', 'error', 'warn', 'log'],
  debug: ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'],
};

/**
 * One JSON object per line, ready for a log pipeline (Loki, CloudWatch, Datadog):
 * - the fields of a structured message go to the top level (no nested `message.message`);
 * - Nest's `log` level is written as the standard `info`;
 * - every record carries the service name and an ISO timestamp.
 */
export function toLogRecord(
  record: Record<string, unknown>,
  service: string,
): Record<string, unknown> {
  const { level, timestamp, message, ...rest } = record;
  // The pid is always 1 in a container: noise.
  delete rest.pid;
  const fields = isPlainObject(message) ? message : { message };
  return {
    level: level === 'log' ? 'info' : level,
    timestamp: typeof timestamp === 'number' ? new Date(timestamp).toISOString() : timestamp,
    service,
    ...rest,
    ...fields,
  };
}

export class JsonLogger extends ConsoleLogger {
  constructor(
    private readonly service: string,
    level: LogLevelName,
  ) {
    super({ json: true, colors: false, logLevels: NEST_LEVELS[level] });
  }

  protected override stringifyJsonLogObject(logObject: Record<string, unknown>): string {
    return super.stringifyJsonLogObject(toLogRecord(logObject, this.service));
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
