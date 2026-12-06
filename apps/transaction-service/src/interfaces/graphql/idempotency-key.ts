import { BadRequestException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
/** Size of the `idempotency_key` column. */
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

export interface RequestWithHeaders {
  headers: IncomingHttpHeaders;
}

/** Reads the optional Idempotency-Key header. Returns undefined when it is not sent. */
export function readIdempotencyKey(request: RequestWithHeaders): string | undefined {
  const value = request.headers[IDEMPOTENCY_KEY_HEADER];
  if (value === undefined) {
    return undefined;
  }

  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_IDEMPOTENCY_KEY_LENGTH
  ) {
    throw new BadRequestException(
      `Idempotency-Key must be a single value of 1 to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
    );
  }

  return value;
}
