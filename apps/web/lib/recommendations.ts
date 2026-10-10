import { materialHref } from './ai-format.ts';
import { quizOverviewHref } from './course-quiz-status.ts';

/** Lộ trình gợi ý của Adaptive Engine (ai-service, `GET /api/ai/recommendations`). */
export type RecommendationReason = 'DEADLINE' | 'REMEDIATE' | 'PRACTICE' | 'NEXT' | 'REVIEW_FLASHCARDS';

export interface Recommendation {
  id: string;
  course_id: string;
  course_title?: string | null;
  reason_code: RecommendationReason;
  item_type: 'LESSON' | 'ASSIGNMENT' | 'QUIZ' | 'MATERIAL' | 'PRACTICE' | 'FLASHCARDS';
  item_id: string;
  score: number;
  reasoning: string;
  payload: Record<string, any>;
  status: 'PENDING' | 'ACCEPTED';
  created_at: string;
  expires_at: string | null;
  accepted_at: string | null;
}

/** Sự kiện realtime `recommendations:updated`: trạng thái đầy đủ của một khóa. */
export interface RecommendationsUpdatedEvent {
  course_id: string;
  items: Recommendation[];
  updated_at: string;
}

export const REASON_META: Record<RecommendationReason, { label: string; className: string }> = {
  DEADLINE: { label: 'Sắp hết hạn', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  REMEDIATE: { label: 'Cần ôn lại', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  PRACTICE: { label: 'Luyện tập', className: 'bg-violet-50 text-violet-700 border-violet-200' },
  NEXT: { label: 'Học tiếp', className: 'bg-brand-50 text-brand-700 border-brand-200' },
  REVIEW_FLASHCARDS: { label: 'Ôn thẻ', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export type RecommendationTarget =
  | { kind: 'lesson'; lessonId: string; href: string }
  | { kind: 'assignment'; assignmentId: string; href: string }
  | { kind: 'quiz'; href: string }
  | { kind: 'material'; href: string }
  | { kind: 'practice'; topicId: string | null; lessonId: string | null; href: string }
  | { kind: 'flashcards'; href: string }
  | { kind: 'none'; href: null };

export function recommendationTarget(item: Pick<Recommendation, 'course_id' | 'item_type' | 'item_id' | 'payload'>): RecommendationTarget {
  const course = encodeURIComponent(item.course_id);
  switch (item.item_type) {
    case 'LESSON':
      return { kind: 'lesson', lessonId: item.item_id, href: `/courses/${course}/learn?lessonId=${encodeURIComponent(item.item_id)}` };
    case 'ASSIGNMENT':
      return { kind: 'assignment', assignmentId: item.item_id, href: `/courses/${course}?tab=tasks&action=submit&assignmentId=${encodeURIComponent(item.item_id)}` };
    case 'QUIZ':
      return { kind: 'quiz', href: quizOverviewHref(item.course_id, item.item_id) };
    case 'PRACTICE': {
      const topicId = item.payload?.topic_id ?? null;
      const lessonId = topicId ? null : item.payload?.lesson_id ?? item.item_id;
      const query = topicId ? `practiceTopic=${encodeURIComponent(topicId)}` : `practiceLesson=${encodeURIComponent(lessonId)}`;
      return { kind: 'practice', topicId, lessonId, href: `/courses/${course}/learn?${query}` };
    }
    case 'FLASHCARDS':
      return { kind: 'flashcards', href: `/courses/${course}/learn?reviewCards=1` };
    case 'MATERIAL': {
      const material = item.payload?.material;
      return material?.file_url ? { kind: 'material', href: materialHref(material.file_url, material.page ?? null) } : { kind: 'none', href: null };
    }
    default:
      return { kind: 'none', href: null };
  }
}

/**
 * Áp sự kiện realtime vào danh sách đang hiển thị. Phạm vi một khóa thì thay toàn bộ; phạm vi mọi khóa
 * (trang /student) thì thay phần của khóa đó rồi xếp lại. Sự kiện cũ hơn bản đang có của khóa thì bỏ qua.
 */
export function applyRecommendationsUpdate(
  current: Recommendation[],
  event: RecommendationsUpdatedEvent,
  versions: Record<string, string>,
  scope: { courseId?: string; limit: number },
): { items: Recommendation[]; versions: Record<string, string> } | null {
  if (scope.courseId && event.course_id !== scope.courseId) return null;
  const known = versions[event.course_id];
  if (known && Date.parse(known) > Date.parse(event.updated_at)) return null;
  const merged = scope.courseId ? event.items : current.filter((item) => item.course_id !== event.course_id).concat(event.items);
  return {
    items: merged.slice().sort((a, b) => b.score - a.score).slice(0, scope.limit),
    versions: { ...versions, [event.course_id]: event.updated_at },
  };
}
