/**
 * Cấu trúc nội dung khóa học theo bài học: mỗi bài học gom tài liệu, quiz và bài tập được giảng viên gắn vào;
 * phần không gắn bài học nào là "tài nguyên chung" của khóa. Dùng chung cho trang khóa học và trang học bài.
 */

export interface CourseLessonLike {
  id: string;
  title: string;
  order_index?: number;
  is_preview?: boolean;
  video_url?: string | null;
  summary?: string | null;
  quizzes?: Array<{ id: string; title: string; [key: string]: unknown }>;
}

export interface LessonLinked {
  id: string;
  lesson_id?: string | null;
}

export interface LessonSection<M extends LessonLinked, Q extends LessonLinked, A extends LessonLinked> {
  lesson: CourseLessonLike;
  position: number;
  materials: M[];
  quizzes: Q[];
  assignments: A[];
}

export interface GroupedCourseContent<M extends LessonLinked, Q extends LessonLinked, A extends LessonLinked> {
  sections: Array<LessonSection<M, Q, A>>;
  general: { materials: M[]; quizzes: Q[]; assignments: A[] };
}

/** Gộp quiz cấp khóa và quiz lồng trong từng bài học (bản ghi cũ), gắn lesson_id cho quiz lấy từ bài học. */
export function mergeCourseQuizzes<Q extends LessonLinked>(courseQuizzes: Q[] | null | undefined, lessons: CourseLessonLike[] | null | undefined): Q[] {
  const byId = new Map<string, Q>();
  (courseQuizzes || []).forEach((quiz) => {
    if (quiz?.id) byId.set(quiz.id, quiz);
  });
  (lessons || []).forEach((lesson) => {
    (lesson.quizzes || []).forEach((quiz) => {
      const existing = byId.get(quiz.id);
      if (existing) {
        if (!existing.lesson_id) byId.set(quiz.id, { ...existing, lesson_id: lesson.id });
      } else {
        byId.set(quiz.id, { ...(quiz as unknown as Q), lesson_id: lesson.id });
      }
    });
  });
  return Array.from(byId.values());
}

function byDueDate(left: { due_date?: string | null }, right: { due_date?: string | null }): number {
  const a = left.due_date ? new Date(left.due_date).getTime() : Number.POSITIVE_INFINITY;
  const b = right.due_date ? new Date(right.due_date).getTime() : Number.POSITIVE_INFINITY;
  return a - b;
}

export function groupCourseContent<M extends LessonLinked, Q extends LessonLinked, A extends LessonLinked & { due_date?: string | null }>(input: {
  lessons: CourseLessonLike[] | null | undefined;
  materials: M[] | null | undefined;
  quizzes: Q[] | null | undefined;
  assignments: A[] | null | undefined;
}): GroupedCourseContent<M, Q, A> {
  const lessons = input.lessons || [];
  const lessonIds = new Set(lessons.map((lesson) => lesson.id));
  const belongsTo = (item: LessonLinked, lessonId: string) => item.lesson_id === lessonId;
  const isGeneral = (item: LessonLinked) => !item.lesson_id || !lessonIds.has(item.lesson_id);
  const materials = input.materials || [];
  const quizzes = input.quizzes || [];
  const assignments = [...(input.assignments || [])].sort(byDueDate);

  return {
    sections: lessons.map((lesson, index) => ({
      lesson,
      position: index + 1,
      materials: materials.filter((item) => belongsTo(item, lesson.id)),
      quizzes: quizzes.filter((item) => belongsTo(item, lesson.id)),
      assignments: assignments.filter((item) => belongsTo(item, lesson.id)),
    })),
    general: {
      materials: materials.filter(isGeneral),
      quizzes: quizzes.filter(isGeneral),
      assignments: assignments.filter(isGeneral),
    },
  };
}

/** Bài học nên học tiếp: bài đầu tiên chưa hoàn thành (hết bài thì trả về null). */
export function nextLessonId(lessons: CourseLessonLike[] | null | undefined, completedIds: Iterable<string>): string | null {
  const done = new Set(completedIds);
  return (lessons || []).find((lesson) => !done.has(lesson.id))?.id ?? null;
}

export function lessonNeighbors(lessons: CourseLessonLike[] | null | undefined, lessonId: string) {
  const list = lessons || [];
  const index = list.findIndex((lesson) => lesson.id === lessonId);
  return {
    position: index + 1,
    total: list.length,
    previous: index > 0 ? list[index - 1] : null,
    next: index >= 0 && index < list.length - 1 ? list[index + 1] : null,
  };
}

export interface DeadlineItem {
  kind: 'assignment' | 'quiz';
  id: string;
  title: string;
  due: string;
  lesson_id: string | null;
}

/** Hạn nộp sắp tới (chưa quá hạn), bỏ qua bài tập sinh viên đã nộp. */
export function upcomingDeadlines(
  assignments: Array<LessonLinked & { title: string; due_date?: string | null; my_submission?: unknown }> | null | undefined,
  quizzes: Array<LessonLinked & { title: string; due_date?: string | null }> | null | undefined,
  now: Date,
  limit = 4,
): DeadlineItem[] {
  const items: DeadlineItem[] = [];
  (assignments || []).forEach((item) => {
    if (item.due_date && !item.my_submission && new Date(item.due_date).getTime() >= now.getTime()) {
      items.push({ kind: 'assignment', id: item.id, title: item.title, due: item.due_date, lesson_id: item.lesson_id ?? null });
    }
  });
  (quizzes || []).forEach((item) => {
    if (item.due_date && new Date(item.due_date).getTime() >= now.getTime()) {
      items.push({ kind: 'quiz', id: item.id, title: item.title, due: item.due_date, lesson_id: item.lesson_id ?? null });
    }
  });
  return items.sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime()).slice(0, limit);
}

export interface SubmissionTimes {
  submitted_at?: string | null;
  first_submitted_at?: string | null;
  last_edited_at?: string | null;
  edit_count?: number | null;
  graded_at?: string | null;
}

export interface SubmissionTimeline {
  firstSubmittedAt: string | null;
  lastEditedAt: string | null;
  editCount: number;
  lateFirstSubmission: boolean;
  editedAfterDeadline: boolean;
  editedAfterGrading: boolean;
}

/** Lần nộp đầu, lần sửa gần nhất và các cảnh báo (sửa sau hạn / sau khi đã chấm) của một bài nộp. */
export function submissionTimeline(submission: SubmissionTimes | null | undefined, dueDate: string | null | undefined): SubmissionTimeline {
  const firstSubmittedAt = submission?.first_submitted_at || submission?.submitted_at || null;
  const editCount = submission?.edit_count || 0;
  const lastEditedAt = editCount > 0 ? submission?.last_edited_at || submission?.submitted_at || null : null;
  const time = (value: string | null | undefined) => (value ? new Date(value).getTime() : Number.NaN);
  const due = time(dueDate);
  return {
    firstSubmittedAt,
    lastEditedAt,
    editCount,
    lateFirstSubmission: time(firstSubmittedAt) > due,
    editedAfterDeadline: time(lastEditedAt) > due && !(time(firstSubmittedAt) > due),
    editedAfterGrading: time(lastEditedAt) > time(submission?.graded_at),
  };
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export type MaterialKind = 'pdf' | 'slide' | 'doc' | 'sheet' | 'code' | 'image' | 'video' | 'link' | 'other';

export function materialKind(fileType: string | null | undefined, fileName = '', fileUrl = ''): MaterialKind {
  const type = (fileType || '').toLowerCase();
  const ext = (fileName.split('.').pop() || fileUrl.split('?')[0].split('.').pop() || '').toLowerCase();
  if (type === 'pdf' || ext === 'pdf') return 'pdf';
  if (type === 'slide' || ['ppt', 'pptx', 'key'].includes(ext)) return 'slide';
  if (type === 'doc' || ['doc', 'docx', 'txt', 'md'].includes(ext)) return 'doc';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'sheet';
  if (type === 'source_code' || ['zip', 'rar', '7z', 'tar', 'gz', 'js', 'ts', 'py', 'java'].includes(ext)) return 'code';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
  if (type === 'video' || ['mp4', 'webm', 'mov'].includes(ext)) return 'video';
  if (type === 'link' || type === 'url') return 'link';
  return 'other';
}
