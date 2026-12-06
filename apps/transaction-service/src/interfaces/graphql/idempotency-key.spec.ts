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

  it.each(['retry-123', '0195f2c3-7a1b-7c3d-9e4f-5a6b7c8d9e0f', 'order_42:attempt.2'])(
    'returns the key %s',
    (key) => {
      expect(readIdempotencyKey(request({ 'idempotency-key': key }))).toBe(key);
    },
  );

  it('accepts a key of the maximum length', () => {
    const key = 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH);

    expect(readIdempotencyKey(request({ 'idempotency-key': key }))).toBe(key);
  });

  it.each([
    ['an empty key', ''],
    ['a key longer than the column', 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH + 1)],
    ['a key with spaces', 'retry 123'],
    ['a key with other symbols', 'retry/123?x=1'],
    // How Node delivers a header sent twice over HTTP: both values joined with ", ".
    ['two keys joined by a repeated header', 'a, b'],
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
