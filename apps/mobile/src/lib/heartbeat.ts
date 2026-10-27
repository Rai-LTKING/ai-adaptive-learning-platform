import { AppState } from 'react-native';
import type { VideoProgress } from '@/types/domain';
import { HEARTBEAT_MS, type WatchTracker } from './lesson-video';

export interface HeartbeatSource {
  getPosition: () => { position: number; duration: number };
  onProgress?: (p: VideoProgress) => void;
  tracker: WatchTracker;
}

type Send = (lessonId: string, body: { watched_delta: number; position: number; duration: number }) => Promise<VideoProgress>;

/**
 * Bộ gửi heartbeat 8s/lần: gửi bù khi lỗi, gửi ngay khi app vào nền và khi dừng (rời màn). Đọc vị trí / callback
 * qua `source()` mỗi lần gửi nên không cần tạo lại khi màn render lại.
 */
export function createHeartbeat(lessonId: string, source: () => HeartbeatSource, send: Send) {
  let sending = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let sub: { remove: () => void } | null = null;
  const flush = async () => {
    if (sending) return;
    const { getPosition, onProgress, tracker } = source();
    const { position, duration } = getPosition();
    if (!(duration > 0)) return;
    const delta = tracker.take();
    if (delta <= 0) return;
    sending = true;
    try {
      // Gọi send trước rồi mới báo: `onProgress?.(await send(...))` sẽ bỏ qua cả lời gọi send khi không có onProgress.
      const progress = await send(lessonId, { watched_delta: delta, position, duration });
      onProgress?.(progress);
    } catch {
      tracker.restore(delta);
    } finally {
      sending = false;
    }
  };
  return {
    start() {
      timer = setInterval(() => void flush(), HEARTBEAT_MS);
      sub = AppState.addEventListener('change', (state) => {
        if (state !== 'active') void flush();
      });
    },
    stop() {
      if (timer) clearInterval(timer);
      sub?.remove();
      timer = null;
      sub = null;
      void flush();
    },
  };
}
