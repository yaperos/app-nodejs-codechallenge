import { jest } from '@jest/globals';
import { TimeoutError, withTimeout } from './with-timeout.js';

const TIMEOUT_MS = 1_000;

describe('withTimeout', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('resolves with the value when the promise settles in time', async () => {
    await expect(withTimeout(Promise.resolve('done'), TIMEOUT_MS)).resolves.toBe('done');
  });

  it('propagates the rejection of the promise', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), TIMEOUT_MS)).rejects.toThrow(
      'boom',
    );
  });

  it('rejects with a TimeoutError when the promise takes too long', async () => {
    const result = withTimeout(new Promise(() => undefined), TIMEOUT_MS);
    const assertion = expect(result).rejects.toBeInstanceOf(TimeoutError);

    await jest.advanceTimersByTimeAsync(TIMEOUT_MS);
    await assertion;
  });
});
