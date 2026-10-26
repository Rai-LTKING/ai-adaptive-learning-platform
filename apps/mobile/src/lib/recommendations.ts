import type { Recommendation, RecommendationReason } from '@/types/domain';

export const REASON_META: Record<RecommendationReason, { label: string; tone: 'danger' | 'warning' | 'primary' | 'success' | 'cyan'; cta: string }> = {
  DEADLINE: { label: 'Sắp hết hạn', tone: 'danger', cta: 'Làm ngay' },
  REMEDIATE: { label: 'Cần ôn lại', tone: 'warning', cta: 'Ôn ngay' },
  PRACTICE: { label: 'Luyện tập', tone: 'cyan', cta: 'Luyện tập' },
  NEXT: { label: 'Học tiếp', tone: 'primary', cta: 'Học tiếp' },
  REVIEW_FLASHCARDS: { label: 'Ôn thẻ', tone: 'success', cta: 'Ôn thẻ' },
};

const enc = encodeURIComponent;

/** Route mobile cho một gợi ý (tương đương `recommendationTarget` của web). */
export function recommendationHref(item: Pick<Recommendation, 'course_id' | 'item_type' | 'item_id' | 'payload'>): string | null {
  const course = enc(item.course_id);
  switch (item.item_type) {
    case 'LESSON':
      return `/lesson/${enc(item.item_id)}?courseId=${course}`;
    case 'ASSIGNMENT':
      return `/assignment/${enc(item.item_id)}`;
    case 'QUIZ':
      return `/quiz/${enc(item.item_id)}?courseId=${course}`;
    case 'PRACTICE': {
      const topicId = item.payload?.topic_id as string | undefined;
      const lessonId = (item.payload?.lesson_id as string | undefined) ?? item.item_id;
      return topicId ? `/practice/new?courseId=${course}&topicId=${enc(topicId)}` : `/practice/new?courseId=${course}&lessonId=${enc(lessonId)}`;
    }
    case 'FLASHCARDS':
      return `/flashcards?courseId=${course}`;
    case 'MATERIAL': {
      const url = item.payload?.material?.file_url as string | undefined;
      return url ? `/viewer?url=${enc(url)}&title=${enc(String(item.payload?.material?.title ?? 'Tài liệu'))}` : null;
    }
    default:
      return null;
  }
}

/** Tiêu đề ngắn hiển thị trên thẻ gợi ý. */
export function recommendationTitle(item: Pick<Recommendation, 'reason_code' | 'payload' | 'reasoning'>): string {
  const p = item.payload ?? {};
  if (item.reason_code === 'REMEDIATE' && p.topic_name) return `Ôn lại: ${p.topic_name}`;
  if (item.reason_code === 'REVIEW_FLASHCARDS') return p.due ? `${p.due} thẻ ghi nhớ đến hạn` : 'Ôn thẻ ghi nhớ';
  if (typeof p.title === 'string' && p.title) return p.title;
  return item.reasoning.split('.')[0];
}
