import type { LessonSummary } from '@/types/domain';

export type LessonState = 'done' | 'current' | 'open' | 'locked';

/** Bài nên học tiếp: bài đầu tiên (theo thứ tự) chưa hoàn thành; xong hết thì quay về bài đầu. */
export function nextLessonId(lessons: Pick<LessonSummary, 'id' | 'order_index'>[], completed: ReadonlySet<string>): string | null {
  const sorted = [...lessons].sort((a, b) => a.order_index - b.order_index);
  return (sorted.find((lesson) => !completed.has(lesson.id)) ?? sorted[0])?.id ?? null;
}

/** Trạng thái hiển thị của từng bài trong cây giáo trình. Chưa ghi danh: chỉ bài học thử được mở. */
export function lessonState(lesson: Pick<LessonSummary, 'id' | 'is_preview'>, opts: { enrolled: boolean; completed: ReadonlySet<string>; currentId: string | null }): LessonState {
  if (!opts.enrolled) return lesson.is_preview ? 'open' : 'locked';
  if (opts.completed.has(lesson.id)) return 'done';
  return lesson.id === opts.currentId ? 'current' : 'open';
}

/** Bài liền trước / liền sau để điều hướng trong trình xem bài. */
export function neighbours<T extends Pick<LessonSummary, 'id' | 'order_index'>>(lessons: T[], id: string): { prev: T | null; next: T | null } {
  const sorted = [...lessons].sort((a, b) => a.order_index - b.order_index);
  const index = sorted.findIndex((lesson) => lesson.id === id);
  return { prev: index > 0 ? sorted[index - 1] : null, next: index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : null };
}
