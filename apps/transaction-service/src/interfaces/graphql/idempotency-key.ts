import { BadRequestException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
/** Size of the `idempotency_key` column. */
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
/**
 * Letters, digits and `.`, `_`, `:`, `-` (a UUID, a ULID or `order-123:retry` fit). Rejects
 * spaces and commas, which is also how a repeated header shows up: Node joins its values with
 * ", " into a single string.
 */
const IDEMPOTENCY_KEY_PATTERN = new RegExp(`^[A-Za-z0-9._:-]{1,${MAX_IDEMPOTENCY_KEY_LENGTH}}$`);

export interface RequestWithHeaders {
  headers: IncomingHttpHeaders;
}

/** Reads the optional Idempotency-Key header. Returns undefined when it is not sent. */
export function readIdempotencyKey(request: RequestWithHeaders): string | undefined {
  const value = request.headers[IDEMPOTENCY_KEY_HEADER];
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(value)) {
    throw new BadRequestException(
      `Idempotency-Key must be a single value of 1 to ${MAX_IDEMPOTENCY_KEY_LENGTH} letters, ` +
        'digits or . _ : - characters',
    );
  }

  return value;
}
