/**
 * Hàng đợi chấm của giảng viên gộp mọi khóa đang dạy — thay cho việc app gọi danh sách bài tập của từng khóa,
 * chi tiết từng khóa và toàn bộ lượt làm của từng quiz (tới vài chục request, vài trăm KB) chỉ để đếm.
 * Quy tắc "chờ chấm" giống app: bài nộp chưa có điểm; lượt làm quiz có câu Tự luận / Nộp tệp chưa có điểm.
 */

export const MANUAL_QUESTION_TYPES = ['ESSAY', 'FILE_UPLOAD'] as const;
export const REVIEW_ATTEMPT_STATUSES = ['AUTO_GRADING', 'PENDING_MANUAL', 'FAILED', 'COMPLETED'] as const;

export interface QueueCourse {
  id: string;
  title: string;
  course_code: string | null;
}

export interface AssignmentPendingRow {
  id: string;
  title: string;
  course_id: string;
  due_date: Date;
  max_score: number;
  pending: number;
}

export interface QuizPendingRow {
  id: string;
  title: string;
  course_id: string;
  pending: number;
}

export interface GradingQueue {
  courses: QueueCourse[];
  assignments: Array<{ assignment: Omit<AssignmentPendingRow, 'pending'>; course: QueueCourse; pending: number }>;
  quizzes: Array<{ quiz: Omit<QuizPendingRow, 'pending'>; course: QueueCourse; pending: number }>;
  totals: { assignments: number; quizzes: number };
}

/** Ghép kết quả đếm với khóa học: bỏ mục không còn chờ, bài tập xếp theo hạn cũ nhất trước (SV chờ lâu nhất). */
export function buildGradingQueue(courses: QueueCourse[], assignments: AssignmentPendingRow[], quizzes: QuizPendingRow[], courseFilter?: string | null): GradingQueue {
  const byId = new Map(courses.map((c) => [c.id, c]));
  const inScope = (courseId: string) => byId.has(courseId) && (!courseFilter || courseId === courseFilter);
  const assignmentItems = assignments
    .filter((a) => a.pending > 0 && inScope(a.course_id))
    .sort((a, b) => a.due_date.getTime() - b.due_date.getTime())
    .map(({ pending, ...assignment }) => ({ assignment, course: byId.get(assignment.course_id)!, pending }));
  const quizItems = quizzes
    .filter((q) => q.pending > 0 && inScope(q.course_id))
    .sort((a, b) => b.pending - a.pending)
    .map(({ pending, ...quiz }) => ({ quiz, course: byId.get(quiz.course_id)!, pending }));
  return {
    courses,
    assignments: assignmentItems,
    quizzes: quizItems,
    totals: {
      assignments: assignmentItems.reduce((sum, item) => sum + item.pending, 0),
      quizzes: quizItems.reduce((sum, item) => sum + item.pending, 0),
    },
  };
}
