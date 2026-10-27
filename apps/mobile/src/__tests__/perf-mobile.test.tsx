/**
 * Hiệu năng mobile (P3): heartbeat video đúng nhịp 8s kể cả khi màn render lại liên tục.
 */
import { createHeartbeat } from '@/lib/heartbeat';
import { HEARTBEAT_MS, WatchTracker } from '@/lib/lesson-video';

describe('video heartbeat', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends one heartbeat per 8s while callbacks change after every response', async () => {
    const send = jest.fn(async () => ({ watched_seconds: 1, duration_seconds: 100, last_position: 1, required_ratio: 0.5, requirement_met: false }));
    const tracker = new WatchTracker(0, 0);
    let generation = 0;
    // Mỗi phản hồi "render lại" → nguồn trả về hàm mới, như màn bài học thật.
    const source = () => ({ tracker, getPosition: () => ({ position: generation, duration: 100 }), onProgress: () => (generation += 1) });
    const heartbeat = createHeartbeat('l1', source, send);
    heartbeat.start();
    for (let second = 0; second < 40; second += 1) {
      tracker.tick(second + 0.5, true);
      tracker.tick(second + 1, true);
      await jest.advanceTimersByTimeAsync(1000);
    }
    expect(send).toHaveBeenCalledTimes(Math.floor(40_000 / HEARTBEAT_MS));
    expect(generation).toBe(Math.floor(40_000 / HEARTBEAT_MS));
    const total = send.mock.calls.reduce((sum, call) => sum + (call as unknown as [string, { watched_delta: number }])[1].watched_delta, 0);
    expect(total).toBeCloseTo(40, 5);
    heartbeat.stop();
  });

  it('flushes the remaining watch time once on stop and re-queues it after a failure', async () => {
    const send = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
    const tracker = new WatchTracker(0, 0);
    const heartbeat = createHeartbeat('l2', () => ({ tracker, getPosition: () => ({ position: 3, duration: 100 }) }), send);
    heartbeat.start();
    tracker.tick(1, true);
    tracker.tick(2, true);
    await jest.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(send).toHaveBeenCalledTimes(1);
    expect(tracker.pending).toBe(2);
    heartbeat.stop();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith('l2', { watched_delta: 2, position: 3, duration: 100 });
  });
});

describe('quiz draft autosave', () => {
  it('keeps a question dirty when it was edited again while the save was in flight', () => {
    const { useQuizDrafts, dirtySnapshot } = require('@/stores/quiz-draft') as typeof import('@/stores/quiz-draft');
    const store = useQuizDrafts.getState();
    store.begin('att-1', { quizId: 'q', courseId: null, title: 'Quiz' });
    store.setAnswer('att-1', 'q1', { text: 'a' } as never);
    store.setAnswer('att-1', 'q2', { optionId: 'o1' } as never);
    const snapshot = dirtySnapshot(useQuizDrafts.getState().drafts['att-1']);
    // Trong lúc gửi, sinh viên gõ tiếp vào câu q1.
    useQuizDrafts.getState().setAnswer('att-1', 'q1', { text: 'ab' } as never);
    useQuizDrafts.getState().markSaved('att-1', snapshot);
    const draft = useQuizDrafts.getState().drafts['att-1'];
    expect(draft.dirty).toEqual(['q1']);
    expect(draft.answers.q1).toEqual({ text: 'ab' });
    useQuizDrafts.getState().markSaved('att-1', dirtySnapshot(draft));
    expect(useQuizDrafts.getState().drafts['att-1'].dirty).toEqual([]);
    useQuizDrafts.getState().finish('att-1');
  });

  it('coalesces storage writes and flushes the latest value', async () => {
    jest.useFakeTimers();
    const { debouncedStorage, PERSIST_DEBOUNCE_MS } = require('@/stores/quiz-draft') as typeof import('@/stores/quiz-draft');
    const writes: string[] = [];
    const storage = debouncedStorage({ getItem: async () => null, setItem: async (_k, v) => void writes.push(v), removeItem: async () => undefined });
    for (let i = 1; i <= 20; i += 1) storage.setItem('k', `v${i}`);
    expect(await storage.getItem('k')).toBe('v20');
    expect(writes).toEqual([]);
    await jest.advanceTimersByTimeAsync(PERSIST_DEBOUNCE_MS);
    expect(writes).toEqual(['v20']);
    storage.setItem('k', 'v21');
    await storage.flush();
    expect(writes).toEqual(['v20', 'v21']);
    jest.useRealTimers();
  });
});

describe('query policy', () => {
  const policy = require('@/lib/query-policy') as typeof import('@/lib/query-policy');

  it('keeps slow-changing data fresh longer', () => {
    expect(policy.staleTimeFor(['categories'])).toBe(10 * 60_000);
    expect(policy.staleTimeFor(['course', 'c1'])).toBe(5 * 60_000);
    expect(policy.staleTimeFor(['notifications'])).toBe(policy.DEFAULT_STALE_MS);
  });

  it('persists only successful queries of the offline-friendly screens', () => {
    const q = (key: unknown[], status = 'success') => ({ queryKey: key, state: { status } }) as never;
    expect(policy.shouldPersistQuery(q(['my-courses']))).toBe(true);
    expect(policy.shouldPersistQuery(q(['calendar', 2026, 10, 'all']))).toBe(true);
    expect(policy.shouldPersistQuery(q(['my-courses'], 'error'))).toBe(false);
    expect(policy.shouldPersistQuery(q(['quiz-session', 'q1']))).toBe(false);
    expect(policy.shouldPersistQuery(q(['messages', 'c1']))).toBe(false);
  });

  it('backs off 3s, 6s, 12s and gives up after five minutes', () => {
    const t0 = 0;
    expect(policy.backoffInterval(1, t0, 1000)).toBe(3000);
    expect(policy.backoffInterval(2, t0, 4000)).toBe(6000);
    expect(policy.backoffInterval(3, t0, 10_000)).toBe(12_000);
    expect(policy.backoffInterval(9, t0, 60_000)).toBe(12_000);
    expect(policy.backoffInterval(9, t0, 5 * 60_000 + 1)).toBe(false);
  });

  it('polls only on screen, and not at all for realtime-covered data while the socket is up', () => {
    expect(policy.pollInterval(30_000, { focused: false, realtimeOnline: false, coveredByRealtime: false })).toBe(false);
    expect(policy.pollInterval(30_000, { focused: true, realtimeOnline: true, coveredByRealtime: true })).toBe(false);
    expect(policy.pollInterval(30_000, { focused: true, realtimeOnline: false, coveredByRealtime: true })).toBe(30_000);
    expect(policy.pollInterval(60_000, { focused: true, realtimeOnline: true, coveredByRealtime: false })).toBe(60_000);
  });
});

describe('tutor token batching', () => {
  it('applies only the latest state once per interval and flushes on demand', () => {
    jest.useFakeTimers();
    const { createBatcher } = require('@/lib/frame-batch') as typeof import('@/lib/frame-batch');
    const applied: string[] = [];
    const batch = createBatcher<string>((v) => applied.push(v), 60);
    for (const token of ['X', 'Xi', 'Xin', 'Xin c', 'Xin chào']) batch.push(token);
    expect(applied).toEqual([]);
    jest.advanceTimersByTime(60);
    expect(applied).toEqual(['Xin chào']);
    batch.push('Xin chào bạn');
    batch.flush();
    expect(applied).toEqual(['Xin chào', 'Xin chào bạn']);
    jest.advanceTimersByTime(60);
    expect(applied).toHaveLength(2);
    jest.useRealTimers();
  });
});

describe('cloudinary image sizing', () => {
  const { cdnImage } = require('@/lib/cdn-image') as typeof import('@/lib/cdn-image');
  const base = 'https://res.cloudinary.com/demo/image/upload';

  it('inserts a sized, auto-format transformation for Cloudinary uploads', () => {
    expect(cdnImage(`${base}/v1712345678/lms/avatar.jpg`, 40, 40, 'fill', 3)).toBe(`${base}/c_fill,w_120,h_120,f_auto,q_auto/v1712345678/lms/avatar.jpg`);
    expect(cdnImage(`${base}/lms/cover.png`, 480, undefined, 'limit', 2)).toBe(`${base}/c_limit,w_960,f_auto,q_auto/lms/cover.png`);
  });

  it('leaves other hosts, existing transformations and empty values alone', () => {
    expect(cdnImage('https://example.com/a.jpg', 40)).toBe('https://example.com/a.jpg');
    expect(cdnImage(`${base}/w_300,c_fill/v1/a.jpg`, 40)).toBe(`${base}/w_300,c_fill/v1/a.jpg`);
    expect(cdnImage(null, 40)).toBeNull();
  });
});
