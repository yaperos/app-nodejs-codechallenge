import {
  createRedisClient,
  describeRedisError,
} from '../../../../../src/transaction/infrastructure/cache/redis.client';

describe('createRedisClient', () => {
  it('does not connect by itself, the cache adapter starts it', () => {
    const client = createRedisClient({ host: 'localhost', port: 6379 });

    expect(client.isOpen).toBe(false);
  });
});

describe('describeRedisError', () => {
  it('uses the message when there is one', () => {
    expect(describeRedisError(new Error('The client is offline'))).toBe('The client is offline');
  });

  it('falls back to the code of a refused connection, which has no message', () => {
    const refused = Object.assign(new AggregateError([]), { code: 'ECONNREFUSED' });

    expect(describeRedisError(refused)).toBe('ECONNREFUSED');
  });

  it('falls back to the error name, or the value itself', () => {
    expect(describeRedisError(new TypeError())).toBe('TypeError');
    expect(describeRedisError('boom')).toBe('boom');
  });
});
