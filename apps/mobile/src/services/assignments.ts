import { lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import * as db from '@/mocks/data';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import { mockStudent } from '@/mocks/users';
import type { Assignment, CourseGrades, Submission } from '@/types/domain';

export type AssignmentState = 'todo' | 'submitted' | 'late' | 'graded' | 'missed';

/** Trạng thái hiển thị của bài tập với sinh viên. */
export function assignmentState(assignment: Pick<Assignment, 'due_date' | 'my_submission'>, now: Date = new Date()): AssignmentState {
  const submission = assignment.my_submission;
  if (submission?.status === 'GRADED' || submission?.score != null) return 'graded';
  if (submission?.status === 'LATE') return 'late';
  if (submission) return 'submitted';
  return new Date(assignment.due_date).getTime() < now.getTime() ? 'missed' : 'todo';
}

export const ASSIGNMENT_STATE_META: Record<AssignmentState, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' | 'danger' }> = {
  todo: { label: 'Chưa nộp', tone: 'warning' },
  submitted: { label: 'Đã nộp', tone: 'primary' },
  late: { label: 'Nộp trễ', tone: 'warning' },
  graded: { label: 'Đã chấm', tone: 'success' },
  missed: { label: 'Quá hạn', tone: 'danger' },
};

/** Điểm tổng kết theo trọng số (bỏ qua cột chưa có điểm, chuẩn hóa về thang 10). */
export function weightedAverage(columns: { weight: number; max_score: number; score: number | null }[]): { average: number | null; coveredWeight: number } {
  const graded = columns.filter((c) => c.score != null && c.max_score > 0);
  const weight = graded.reduce((sum, c) => sum + c.weight, 0);
  if (weight === 0) return { average: null, coveredWeight: 0 };
  const total = graded.reduce((sum, c) => sum + ((c.score as number) / c.max_score) * 10 * c.weight, 0);
  return { average: Math.round((total / weight) * 100) / 100, coveredWeight: weight };
}

/** Một khóa trong `GET /grades/student/academic-transcript` (lms-api). */
export interface RawTranscriptCourse {
  course_id: string;
  course_title?: string;
  title?: string;
  course_code?: string | null;
  weighted_final?: number | null;
  letter_grade?: string | null;
  gpa4?: number | null;
  assessments?: { id: string; title: string; type: string; weight: number; max_score: number; score: number | null; hidden?: boolean }[];
}

/** Chuẩn hóa bảng điểm toàn khóa về dạng dùng chung với sổ điểm từng khóa; cột bị ẩn điểm coi như chưa có. */
export function mapTranscriptCourse(raw: RawTranscriptCourse): CourseGrades {
  return {
    course: { id: raw.course_id, title: raw.course_title ?? raw.title ?? '', course_code: raw.course_code ?? null },
    columns: (raw.assessments ?? []).map((a) => ({ id: a.id, title: a.title, type: a.type, weight: a.weight, max_score: a.max_score, score: a.hidden ? null : a.score })),
    final_score: raw.weighted_final ?? null,
    letter_grade: raw.letter_grade ?? null,
    gpa4: raw.gpa4 ?? null,
  };
}

export const assignmentsService = {
  list: async (courseId: string): Promise<Assignment[]> => {
    if (config.useMock) return mockQuery(() => db.assignments.filter((a) => a.course_id === courseId), () => []);
    const data = await lmsApi.get<{ assignments: Assignment[] } | Assignment[]>(`/courses/${courseId}/assignments`);
    return Array.isArray(data) ? data : data.assignments;
  },

  detail: async (id: string): Promise<Assignment> => {
    if (config.useMock) {
      return mockQuery(() => {
        const found = db.assignments.find((a) => a.id === id);
        if (!found) throw new ApiError('Không tìm thấy bài tập.', 404);
        return found;
      });
    }
    const data = await lmsApi.get<{ assignment: Assignment & { submissions?: Submission[] } }>(`/assignments/${id}`);
    const assignment = data.assignment;
    return { ...assignment, my_submission: assignment.my_submission ?? assignment.submissions?.[0] ?? null };
  },

  submit: async (id: string, input: { content?: string; file_url?: string }) => {
    if (config.useMock) {
      return mockMutation(() => {
        const found = db.assignments.find((a) => a.id === id);
        if (!found) throw new ApiError('Không tìm thấy bài tập.', 404);
        const late = new Date(found.due_date).getTime() < Date.now();
        const previous = found.my_submission;
        // Giống planSubmission của lms-api: so sánh sau khi bỏ khoảng trắng, rỗng = null.
        const clean = (value: string | null | undefined) => value?.trim() || null;
        const content = clean(input.content);
        const fileUrl = clean(input.file_url);
        if (previous && clean(previous.content) === content && clean(previous.file_url) === fileUrl) return { unchanged: true };
        found.my_submission = {
          id: previous?.id ?? `s-${id}`,
          assignment_id: id,
          user_id: mockStudent.id,
          content,
          file_url: fileUrl,
          status: late ? 'LATE' : 'SUBMITTED',
          score: null,
          submitted_at: new Date().toISOString(),
          edit_count: previous ? (previous.edit_count ?? 0) + 1 : 0,
        };
        return { unchanged: false };
      });
    }
    return lmsApi.post<{ unchanged?: boolean }>(`/assignments/${id}/submit`, input);
  },

  courseGrades: async (courseId: string): Promise<CourseGrades> => {
    if (config.useMock) return mockQuery(() => db.grades[courseId] ?? { course: { id: courseId, title: '' }, columns: [], final_score: null }, () => ({ course: { id: courseId, title: '' }, columns: [], final_score: null }));
    const data = await lmsApi.get<{
      course_title?: string;
      assessments?: { assessment_id: string; assessment_title: string; type: string; weight: number; max_score: number; score: number | null; status?: string }[];
      final_score?: number | null;
    }>(`/courses/${courseId}/grades/gradebook`);
    return {
      course: { id: courseId, title: data.course_title ?? '' },
      columns: (data.assessments ?? []).map((a) => ({ id: a.assessment_id, title: a.assessment_title, type: a.type, weight: a.weight, max_score: a.max_score, score: a.status === 'HIDDEN' ? null : a.score })),
      final_score: data.final_score ?? null,
    };
  },

  transcript: async (): Promise<CourseGrades[]> => {
    if (config.useMock) return mockQuery(() => Object.values(db.grades), () => []);
    const data = await lmsApi.get<{ courses?: RawTranscriptCourse[] }>('/grades/student/academic-transcript');
    return (data.courses ?? []).map(mapTranscriptCourse);
  },
};
