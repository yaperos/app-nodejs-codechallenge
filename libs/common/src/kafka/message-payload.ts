// The message will fail no matter how many times it is retried.
export class InvalidMessageError extends Error {
  override readonly name = 'InvalidMessageError';
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Nest passes invalid JSON as a string, so this also catches broken JSON.
export function requireObject(payload: unknown): Record<string, unknown> {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new InvalidMessageError('payload must be a JSON object');
  }
  return payload as Record<string, unknown>;
}

export function requireUuid(payload: Record<string, unknown>, field: string): string {
  const value = payload[field];
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new InvalidMessageError(`${field} must be a UUID`);
  }
  return value;
}
