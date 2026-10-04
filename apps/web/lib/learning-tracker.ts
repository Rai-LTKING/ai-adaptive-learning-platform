'use client';

import { useEffect, useRef } from 'react';
import { fetchApi } from './api';
import { useSocket } from './socket-context';
import { isActivelyLearning, PRESENCE_PING_INTERVAL_MS } from './learning-presence';

export type ClientLearningEvent = {
  event_type: 'COURSE_VIEW' | 'MATERIAL_OPEN' | 'RECOMMENDATION_CLICKED' | 'RECOMMENDATION_SKIPPED';
  course_id: string;
  entity_id: string;
  metadata?: Record<string, string | number | boolean | null>;
};

/**
 * Ghi nhận sự kiện từ trình duyệt (chỉ các loại server cho phép).
 * Không bao giờ làm gián đoạn thao tác của người dùng.
 */
export function trackClientEvent(event: ClientLearningEvent): void {
  if (typeof window === 'undefined') return;
  void fetchApi('/activity-logs', { method: 'POST', body: JSON.stringify(event), keepalive: true }).catch(() => {});
}

/**
 * Báo cho collab-service biết sinh viên đang học khóa này (tab hiển thị + có thao tác
 * hoặc đang xem video). Dùng cho "Đang học: N" của giảng viên và tính phút học thực.
 */
export function useLearningPresence(courseId: string | null | undefined, lessonId: string | null | undefined, enabled: boolean) {
  const { socket, isConnected } = useSocket();
  const lastInteractionAt = useRef(Date.now());
  const lessonRef = useRef(lessonId);
  lessonRef.current = lessonId;

  useEffect(() => {
    if (!enabled || !courseId || !socket || !isConnected) return;

    const videoPlaying = () => Array.from(document.querySelectorAll('video')).some((video) => !video.paused && !video.ended);
    const ping = () => {
      const active = isActivelyLearning(
        { visible: document.visibilityState === 'visible', lastInteractionAt: lastInteractionAt.current, videoPlaying: videoPlaying() },
        Date.now(),
      );
      if (active) socket.emit('learning:ping', { courseId, lessonId: lessonRef.current || null });
    };
    const onInteraction = () => { lastInteractionAt.current = Date.now(); };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastInteractionAt.current = Date.now();
        ping();
      }
    };

    const events: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'scroll', 'click', 'touchstart'];
    events.forEach((name) => window.addEventListener(name, onInteraction, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    ping();
    const timer = window.setInterval(ping, PRESENCE_PING_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, onInteraction));
      document.removeEventListener('visibilitychange', onVisibility);
      socket.emit('learning:leave', { courseId });
    };
  }, [courseId, enabled, socket, isConnected]);

  // Đổi bài học thì ping ngay để giảng viên thấy sinh viên đang ở bài nào.
  useEffect(() => {
    if (!enabled || !courseId || !socket || !isConnected || !lessonId) return;
    if (document.visibilityState === 'visible') socket.emit('learning:ping', { courseId, lessonId });
  }, [lessonId, courseId, enabled, socket, isConnected]);
}
