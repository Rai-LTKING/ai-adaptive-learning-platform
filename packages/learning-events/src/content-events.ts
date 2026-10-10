/**
 * Sự kiện thay đổi nội dung khóa học (không phải hành vi học tập).
 * ai-service consume để đưa tài liệu và nội dung bài học vào Qdrant.
 */
export const CONTENT_EVENT_KEYS = {
  MATERIAL_CREATED: 'content.material.created',
  MATERIAL_DELETED: 'content.material.deleted',
  MATERIAL_LESSON_CHANGED: 'content.material.lesson_changed',
  MATERIAL_REINDEX: 'content.material.reindex',
  LESSON_UPDATED: 'content.lesson.updated',
  LESSON_DELETED: 'content.lesson.deleted',
  COURSE_DELETED: 'content.course.deleted',
} as const;
export type ContentEventKey = (typeof CONTENT_EVENT_KEYS)[keyof typeof CONTENT_EVENT_KEYS];

export interface ContentEvent {
  course_id: string;
  material_id?: string;
  lesson_id?: string | null;
  requested_by?: string;
  occurred_at: string;
}

/** Queue của ai-service nhận sự kiện nội dung. */
export const AI_INGEST_QUEUE = 'ai.ingest';

/**
 * Queue của ai-service cho Adaptive Learning: sự kiện làm thay đổi mức thành thạo hoặc
 * lộ trình gợi ý của sinh viên (tính lại sau 30 giây yên lặng).
 */
export const AI_ADAPTIVE_QUEUE = 'ai.adaptive';
export const AI_ADAPTIVE_ROUTING_KEYS = [
  'activity.quiz.quiz_graded',
  'activity.lesson.lesson_complete',
  'activity.assignment.assignment_submit',
  'activity.course.course_enroll',
] as const;
