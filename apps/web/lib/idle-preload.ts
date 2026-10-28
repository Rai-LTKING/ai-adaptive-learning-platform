/**
 * Tải trước các phần mã tải lười (tab, modal) khi trình duyệt rảnh, để lần bấm đầu tiên không phải chờ tải chunk.
 * Không chặn lần vẽ đầu; trình duyệt không có requestIdleCallback (Safari) thì đợi 1,5 giây.
 */
export function preloadWhenIdle(loaders: Array<() => Promise<unknown>>): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const run = () => loaders.forEach((load) => void load().catch(() => undefined));
  const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(run, { timeout: 4000 });
    return () => w.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(run, 1500);
  return () => window.clearTimeout(timer);
}
