import { COLLABORATION_EVENT_TYPES, LearningEvent } from '@khoaluanlms/learning-events';

/** Các cột đếm của Learning_Daily_Stats. */
export const DAILY_COUNTERS = [
  'events',
  'active_minutes',
  'video_seconds',
  'lesson_views',
  'lessons_completed',
  'materials_opened',
  'quiz_starts',
  'quiz_submits',
  'assignment_submits',
  'collab_actions',
  'ai_questions',
] as const;
export type DailyCounter = (typeof DAILY_COUNTERS)[number];
export type DailyIncrement = Partial<Record<DailyCounter, number>>;

/**
 * Sự kiện -> phần cộng vào thống kê ngày. PRESENCE_PING được xử lý riêng (chống trùng theo
 * phút) nên không có ở đây. Chỉ hành vi của sinh viên mới được tính.
 */
export function dailyIncrementFor(event: Pick<LearningEvent, 'event_type' | 'actor_role' | 'course_id' | 'metadata'>): DailyIncrement | null {
  if (event.actor_role !== 'STUDENT' || !event.course_id) return null;
  switch (event.event_type) {
    case 'LESSON_VIEW':
      return { events: 1, lesson_views: 1 };
    case 'LESSON_COMPLETE':
      return { events: 1, lessons_completed: 1 };
    case 'MATERIAL_OPEN':
      return { events: 1, materials_opened: 1 };
    case 'QUIZ_START':
      return { events: 1, quiz_starts: 1 };
    case 'QUIZ_SUBMIT':
      return { events: 1, quiz_submits: 1 };
    case 'ASSIGNMENT_SUBMIT':
    case 'ASSIGNMENT_EDIT':
      return { events: 1, assignment_submits: event.event_type === 'ASSIGNMENT_SUBMIT' ? 1 : 0 };
    case 'AI_TUTOR_ASK':
      return { events: 1, ai_questions: 1 };
    case 'VIDEO_WATCH': {
      const seconds = Number(event.metadata?.delta_seconds ?? 0);
      // Một heartbeat không thể mang quá vài chục giây; chặn số liệu bất thường.
      return Number.isFinite(seconds) && seconds > 0 ? { video_seconds: Math.min(Math.round(seconds), 120) } : null;
    }
    case 'COURSE_VIEW':
    case 'AI_SEARCH':
    case 'FLASHCARD_REVIEW':
    case 'RECOMMENDATION_CLICKED':
      return { events: 1 };
    default:
      if (COLLABORATION_EVENT_TYPES.has(event.event_type)) return { events: 1, collab_actions: 1 };
      // Điểm số (GRADE_RECORDED, *_GRADED), ghi danh... không phải là hành vi học.
      return null;
  }
}

export function mergeIncrement(target: DailyIncrement, add: DailyIncrement): DailyIncrement {
  for (const key of DAILY_COUNTERS) {
    if (add[key]) target[key] = (target[key] ?? 0) + (add[key] as number);
  }
  return target;
}
