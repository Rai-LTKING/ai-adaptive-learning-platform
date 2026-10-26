import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { isActivelyLearning, PRESENCE_PING_INTERVAL_MS } from '@/lib/learning-presence';
import { realtime } from '@/lib/realtime';

/**
 * Báo collab-service sinh viên đang học bài này (như web `useLearningPresence`): ping mỗi 60s khi màn đang mở,
 * app ở tiền cảnh và có hoạt động gần đây; rời màn thì `learning:leave`. Trả về hàm đánh dấu "vừa có hoạt động"
 * để gắn vào chạm/cuộn và nhịp xem video. Thiếu ping này analytics đếm thiếu phút học của người dùng app.
 */
export function useLearningPresence(courseId: string | null | undefined, lessonId: string, enabled: boolean): () => void {
  const lastActivityAt = useRef(Date.now());

  useFocusEffect(
    useCallback(() => {
      if (!enabled || !courseId) return undefined;
      lastActivityAt.current = Date.now();
      const ping = () => {
        if (isActivelyLearning({ foreground: AppState.currentState === 'active', lastActivityAt: lastActivityAt.current }, Date.now())) {
          realtime.emit('learning:ping', { courseId, lessonId });
        }
      };
      ping();
      const timer = setInterval(ping, PRESENCE_PING_INTERVAL_MS);
      const sub = AppState.addEventListener('change', (next) => {
        if (next !== 'active') return;
        lastActivityAt.current = Date.now();
        ping();
      });
      return () => {
        clearInterval(timer);
        sub.remove();
        realtime.emit('learning:leave', { courseId });
      };
    }, [enabled, courseId, lessonId]),
  );

  return useCallback(() => {
    lastActivityAt.current = Date.now();
  }, []);
}
