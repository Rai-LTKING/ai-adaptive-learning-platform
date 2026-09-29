/** Preserve input order and wait for every task to settle before surfacing a failure. */
export async function mapLimited<T, R>(items: readonly T[], concurrency: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new RangeError('Concurrency must be a positive integer.');
  const results = new Array<R>(items.length);
  let cursor = 0;
  let firstError: unknown;
  let failed = false;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length && !failed) {
      const index = cursor++;
      try { results[index] = await task(items[index], index); }
      catch (error) { failed = true; firstError ??= error; }
    }
  }));
  if (failed) throw firstError;
  return results;
}
