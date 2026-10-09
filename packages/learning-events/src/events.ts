import { randomUUID } from 'crypto';
import { z } from 'zod';

/** Topic exchange dùng chung cho mọi sự kiện học tập và sự kiện nội dung. */
export const LEARNING_EVENTS_EXCHANGE = 'learning.events';

/** Queue của analytics-service: nhận mọi sự kiện học tập (`activity.#`). */
export const ANALYTICS_ACTIVITY_QUEUE = 'analytics.activity';
export const ANALYTICS_ACTIVITY_DLQ = 'analytics.activity.dlq';
export const ANALYTICS_DEAD_LETTER_EXCHANGE = 'learning.events.dlx';

export const LEARNING_EVENT_TYPES = [
  'LOGIN',
  'COURSE_VIEW',
  'COURSE_ENROLL',
  'COURSE_DROP',
  'LESSON_VIEW',
  'LESSON_COMPLETE',
  'VIDEO_WATCH',
  'MATERIAL_OPEN',
  'PRESENCE_PING',
  'QUIZ_START',
  'QUIZ_SUBMIT',
  'QUIZ_GRADED',
  'ASSIGNMENT_SUBMIT',
  'ASSIGNMENT_EDIT',
  'ASSIGNMENT_GRADED',
  'GRADE_RECORDED',
  'MESSAGE_SENT',
  'TASK_COMPLETED',
  'WHITEBOARD_SAVED',
  'POLL_VOTED',
  'MEETING_JOINED',
  'AI_TUTOR_ASK',
  'AI_SEARCH',
  'FLASHCARD_REVIEW',
  'RECOMMENDATION_SHOWN',
  'RECOMMENDATION_CLICKED',
  'RECOMMENDATION_SKIPPED',
] as const;
export type LearningEventType = (typeof LEARNING_EVENT_TYPES)[number];

export const EVENT_ENTITY_TYPES = ['COURSE', 'LESSON', 'MATERIAL', 'QUIZ', 'ASSIGNMENT', 'WORKSPACE', 'AI', 'SYSTEM'] as const;
export type EventEntityType = (typeof EVENT_ENTITY_TYPES)[number];

export const EVENT_SOURCES = ['lms-api', 'collab-service', 'code-worker', 'ai-service', 'web', 'analytics-service'] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

export const ACTOR_ROLES = ['STUDENT', 'INSTRUCTOR', 'ADMIN'] as const;
export type ActorRole = (typeof ACTOR_ROLES)[number];

/**
 * Sự kiện đo lường: tần suất cao, chỉ cộng dồn vào thống kê theo ngày, không lưu
 * từng dòng vào Activity_Logs và được phép mất (không ghi fallback vào DB).
 */
export const METRIC_ONLY_EVENT_TYPES: ReadonlySet<LearningEventType> = new Set<LearningEventType>(['VIDEO_WATCH', 'PRESENCE_PING']);

/** Sự kiện cộng tác: tính vào thành phần "Cộng tác" của Engagement Score. */
export const COLLABORATION_EVENT_TYPES: ReadonlySet<LearningEventType> = new Set<LearningEventType>([
  'MESSAGE_SENT',
  'TASK_COMPLETED',
  'WHITEBOARD_SAVED',
  'POLL_VOTED',
  'MEETING_JOINED',
]);

export const learningEventSchema = z.object({
  event_id: z.string().uuid(),
  event_type: z.enum(LEARNING_EVENT_TYPES),
  user_id: z.string().min(1),
  actor_role: z.enum(ACTOR_ROLES),
  course_id: z.string().min(1).nullable(),
  entity_type: z.enum(EVENT_ENTITY_TYPES),
  entity_id: z.string().min(1).nullable().optional(),
  occurred_at: z.string().datetime({ offset: true }),
  source: z.enum(EVENT_SOURCES),
  metadata: z.record(z.unknown()).optional(),
});
export type LearningEvent = z.infer<typeof learningEventSchema>;

export type LearningEventInput = Omit<LearningEvent, 'event_id' | 'occurred_at' | 'source' | 'course_id'> & {
  event_id?: string;
  occurred_at?: string | Date;
  course_id?: string | null;
};

export function buildLearningEvent(input: LearningEventInput, source: EventSource): LearningEvent {
  const occurredAt = input.occurred_at instanceof Date ? input.occurred_at.toISOString() : input.occurred_at;
  return learningEventSchema.parse({
    ...input,
    event_id: input.event_id ?? randomUUID(),
    occurred_at: occurredAt ?? new Date().toISOString(),
    course_id: input.course_id ?? null,
    entity_id: input.entity_id ?? null,
    source,
  });
}

export function isMetricOnlyEvent(type: LearningEventType): boolean {
  return METRIC_ONLY_EVENT_TYPES.has(type);
}

/** Ví dụ: QUIZ / QUIZ_GRADED -> `activity.quiz.quiz_graded`. */
export function activityRoutingKey(event: Pick<LearningEvent, 'entity_type' | 'event_type'>): string {
  return `activity.${event.entity_type.toLowerCase()}.${event.event_type.toLowerCase()}`;
}

/** Dòng Activity_Logs tương ứng (dùng cho cả consumer lẫn fallback ghi thẳng DB). */
export function toActivityLogRow(event: LearningEvent) {
  return {
    event_id: event.event_id,
    user_id: event.user_id,
    course_id: event.course_id,
    event_type: event.event_type,
    entity_type: event.entity_type,
    entity_id: event.entity_id ?? null,
    actor_role: event.actor_role,
    source: event.source,
    metadata: (event.metadata ?? {}) as Record<string, unknown>,
    created_at: new Date(event.occurred_at),
  };
}
