import { InvalidEventError } from '../../shared/invalid-event.error.js';

export { InvalidEventError };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EventFields = Record<string, unknown>;

export function parseJsonObject(raw: string | null): EventFields {
  if (raw === null) {
    throw new InvalidEventError('Message has no value');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidEventError('Message value is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new InvalidEventError('Message value is not a JSON object');
  }
  return parsed as EventFields;
}

export function readString(fields: EventFields, name: string): string {
  const value = fields[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new InvalidEventError(`${name} must be a non-empty string`);
  }
  return value;
}

export function readUuid(fields: EventFields, name: string): string {
  const value = readString(fields, name);
  if (!UUID_PATTERN.test(value)) {
    throw new InvalidEventError(`${name} must be a UUID`);
  }
  return value;
}

export function readPositiveInteger(fields: EventFields, name: string): number {
  const value = fields[name];
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new InvalidEventError(`${name} must be a positive integer`);
  }
  return value;
}

export function readIsoDate(fields: EventFields, name: string): string {
  const value = readString(fields, name);
  if (Number.isNaN(Date.parse(value))) {
    throw new InvalidEventError(`${name} must be an ISO 8601 date`);
  }
  return value;
}
