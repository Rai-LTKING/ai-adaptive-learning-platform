import type { PracticeQuestion } from '@/services/ai';
import type { DeliveredQuestion } from '@/types/quiz';

/** Chủ đề yếu (mastery thấp) lên đầu để gợi ý luyện tập. */
export function weakFirst<T extends { mastery: number }>(topics: T[]): T[] {
  return [...topics].sort((a, b) => a.mastery - b.mastery);
}

/** Câu luyện tập (định dạng của ai-service) → câu hỏi dùng chung renderer quiz. */
export function toDelivered(q: PracticeQuestion, index: number): DeliveredQuestion {
  return { id: q.id, content: q.content, type: q.type as DeliveredQuestion['type'], options: q.options.map((o) => ({ id: o.id, text: o.cleanedText })), interaction_config: q.interactionConfig ?? {}, points: 1, order_index: index };
}
