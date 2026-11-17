/**
 * Bounded async concurrency pool.
 *
 * Runs tasks with at most `concurrency` in flight simultaneously.
 * Calls `onResult` with each result as soon as it resolves.
 */
export async function runPool<T>(
  tasks: Array<() => Promise<T>>,
  concurrency: number,
  onResult: (result: T) => void,
): Promise<void> {
  let index = 0;

  async function worker(): Promise<void> {
    while (index < tasks.length) {
      const i = index++;
      const result = await tasks[i]();
      onResult(result);
    }
  }

  const workers: Promise<void>[] = [];
  const slots = Math.min(concurrency, tasks.length);
  for (let i = 0; i < slots; i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
}
