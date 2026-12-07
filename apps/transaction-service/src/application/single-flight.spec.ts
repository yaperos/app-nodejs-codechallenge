import { jest } from '@jest/globals';
import { SingleFlight } from './single-flight.js';

/** A task that only completes when the test says so. */
function controllableTask<T>() {
  let complete: (value: T) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const task = jest.fn(
    () =>
      new Promise<T>((resolve, reject) => {
        complete = resolve;
        fail = reject;
      }),
  );
  return { task, complete: (value: T) => complete(value), fail: (error: Error) => fail(error) };
}

describe('SingleFlight', () => {
  it('runs the task once for concurrent calls of the same key, sharing the result', async () => {
    const flight = new SingleFlight<string>();
    const { task, complete } = controllableTask<string>();

    const calls = Array.from({ length: 100 }, () => flight.run('tx-1', task));
    await Promise.resolve();
    complete('view');

    await expect(Promise.all(calls)).resolves.toEqual(Array(100).fill('view'));
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs different keys independently', async () => {
    const flight = new SingleFlight<string>();
    const task = jest.fn((key: string) => Promise.resolve(`view-${key}`));

    const results = await Promise.all([
      flight.run('tx-1', () => task('tx-1')),
      flight.run('tx-2', () => task('tx-2')),
    ]);

    expect(results).toEqual(['view-tx-1', 'view-tx-2']);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('gives the error to every waiting call and lets the next call try again', async () => {
    const flight = new SingleFlight<string>();
    const failing = controllableTask<string>();

    const calls = [flight.run('tx-1', failing.task), flight.run('tx-1', failing.task)];
    await Promise.resolve();
    failing.fail(new Error('database is down'));

    for (const call of calls) {
      await expect(call).rejects.toThrow('database is down');
    }
    await expect(flight.run('tx-1', () => Promise.resolve('view'))).resolves.toBe('view');
  });

  it('does not reuse a result once the task has finished', async () => {
    const flight = new SingleFlight<number>();
    let reads = 0;
    const task = () => Promise.resolve(++reads);

    await expect(flight.run('tx-1', task)).resolves.toBe(1);
    await expect(flight.run('tx-1', task)).resolves.toBe(2);
  });
});
