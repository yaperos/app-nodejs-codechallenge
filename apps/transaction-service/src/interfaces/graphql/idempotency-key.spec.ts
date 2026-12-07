import { BadRequestException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { MAX_IDEMPOTENCY_KEY_LENGTH, readIdempotencyKey } from './idempotency-key.js';

function request(headers: IncomingHttpHeaders) {
  return { headers };
}

describe('readIdempotencyKey', () => {
  it('returns undefined when the header is not sent', () => {
    expect(readIdempotencyKey(request({}))).toBeUndefined();
  });

  it('returns the key', () => {
    expect(readIdempotencyKey(request({ 'idempotency-key': 'retry-123' }))).toBe('retry-123');
  });

  it('accepts a key of the maximum length', () => {
    const key = 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH);

    expect(readIdempotencyKey(request({ 'idempotency-key': key }))).toBe(key);
  });

  it.each([
    ['an empty key', ''],
    ['a key longer than the column', 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH + 1)],
  ])('rejects %s', (_case, key) => {
    expect(() => readIdempotencyKey(request({ 'idempotency-key': key }))).toThrow(
      BadRequestException,
    );
  });

  it('rejects a repeated header', () => {
    const headers = { 'idempotency-key': ['a', 'b'] } as unknown as IncomingHttpHeaders;

    expect(() => readIdempotencyKey(request(headers))).toThrow(BadRequestException);
  });
});
