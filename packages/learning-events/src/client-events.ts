import { z } from 'zod';
import type { EventEntityType, LearningEventType } from './events';

/**
 * Sự kiện trình duyệt được phép gửi qua `POST /api/activity-logs`.
 * Sự kiện nghiệp vụ (hoàn thành bài, nộp bài, chấm điểm...) chỉ do server phát,
 * để sinh viên không thể tự tạo tiến độ hoặc điểm giả.
 */
export const CLIENT_EVENT_RULES = {
  COURSE_VIEW: { entityType: 'COURSE', dedupeSeconds: 30 * 60 },
  MATERIAL_OPEN: { entityType: 'MATERIAL', dedupeSeconds: 10 * 60 },
  RECOMMENDATION_CLICKED: { entityType: 'AI', dedupeSeconds: 60 },
  RECOMMENDATION_SKIPPED: { entityType: 'AI', dedupeSeconds: 60 },
} as const satisfies Partial<Record<LearningEventType, { entityType: EventEntityType; dedupeSeconds: number }>>;

export type ClientEventType = keyof typeof CLIENT_EVENT_RULES;
export const CLIENT_EVENT_TYPES = Object.keys(CLIENT_EVENT_RULES) as ClientEventType[];

export const clientEventSchema = z.object({
  event_type: z.enum(CLIENT_EVENT_TYPES as [ClientEventType, ...ClientEventType[]]),
  course_id: z.string().uuid(),
  entity_id: z.string().uuid(),
  metadata: z.record(z.union([z.string().max(200), z.number(), z.boolean(), z.null()])).optional(),
});
export type ClientEvent = z.infer<typeof clientEventSchema>;

/** Khóa Redis chống trùng: mở lại cùng một mục trong cửa sổ thời gian chỉ tính 1 lần. */
export function clientEventDedupeKey(userId: string, event: Pick<ClientEvent, 'event_type' | 'entity_id'>): string {
  return `evt:dedupe:${event.event_type}:${userId}:${event.entity_id}`;
}
