/**
 * Collapses concurrent calls for the same key into a single execution: while a task for a key
 * is in flight, later calls for that key get the same promise instead of starting another one.
 *
 * Used against cache stampedes: when the entry of a hot transaction expires, the requests that
 * arrive at that moment share one database read instead of each running its own. The entry is
 * removed as soon as the task settles (success or failure), so results are never reused after
 * that and memory is bounded by the work in flight. It works per instance.
 */
export class SingleFlight<T> {
  private readonly inFlight = new Map<string, Promise<T>>();

  run(key: string, task: () => Promise<T>): Promise<T> {
    const running = this.inFlight.get(key);
    if (running) {
      return running;
    }

    const execution = Promise.resolve()
      .then(task)
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, execution);
    return execution;
  }
}
