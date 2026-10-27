import { analyticsApi, lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import * as db from '@/mocks/data';
import * as idb from '@/mocks/instructor';
import { mockId, mockMutation, mockQuery } from '@/mocks/runtime';
import { mockInstructor } from '@/mocks/users';
import type { Assignment, CalendarEvent, Course, LessonSummary } from '@/types/domain';
import type {
  ActivityItem,
  AssignmentSubmissions,
  GradingQueue,
  HighRiskSummary,
  InstructorCourseKpi,
  Intervention,
  InterventionAction,
  NewCalendarEvent,
  QuizReview,
  RosterStudent,
  StudentRiskDetail,
  StudentRiskRow,
} from '@/types/instructor';

export type InstructorAssignment = Assignment & { pending_count: number; total_enrolled?: number };

const findCourse = (id: string) => {
  const course = db.courses.find((c) => c.id === id);
  if (!course) throw new ApiError('Khóa học không tồn tại.', 404);
  return course;
};

/** Khóa học & nội dung giảng viên phụ trách (lms-api). */
export const teachingService = {
  myCourses: async (): Promise<Course[]> => {
    if (config.useMock) return mockQuery(() => db.courses.filter((c) => c.instructor.id === mockInstructor.id), () => []);
    return (await lmsApi.get<{ courses: Course[] }>('/courses/instructor/my-created')).courses;
  },

  updateCourse: async (id: string, patch: Partial<Pick<Course, 'title' | 'description' | 'level' | 'status' | 'ai_enabled' | 'is_private'>>): Promise<Course> => {
    if (config.useMock) return mockMutation(() => Object.assign(findCourse(id), patch));
    return (await lmsApi.put<{ course: Course }>(`/courses/${id}`, patch)).course;
  },

  createLesson: async (courseId: string, input: { title: string; content?: string; video_url?: string; is_preview: boolean; order_index: number }): Promise<LessonSummary> => {
    if (config.useMock) {
      return mockMutation(() => {
        const course = findCourse(courseId);
        const lesson: LessonSummary = { id: mockId(`${courseId}-l`), title: input.title, order_index: input.order_index, is_preview: input.is_preview, content: input.content ?? null, video_url: input.video_url || null, summary: null, quizzes: [] };
        course.lessons.push(lesson);
        return lesson;
      });
    }
    return (await lmsApi.post<{ lesson: LessonSummary }>(`/lessons/course/${courseId}`, input)).lesson;
  },

  updateLesson: async (courseId: string, lessonId: string, patch: Partial<Pick<LessonSummary, 'title' | 'content' | 'video_url' | 'is_preview' | 'order_index'>>): Promise<LessonSummary> => {
    if (config.useMock) {
      return mockMutation(() => {
        const lesson = findCourse(courseId).lessons.find((l) => l.id === lessonId);
        if (!lesson) throw new ApiError('Không tìm thấy bài học.', 404);
        return Object.assign(lesson, patch);
      });
    }
    return (await lmsApi.put<{ lesson: LessonSummary }>(`/lessons/${lessonId}`, patch)).lesson;
  },

  roster: async (courseId: string, search?: string): Promise<RosterStudent[]> => {
    if (config.useMock) {
      return mockQuery(() => {
        const q = search?.trim().toLowerCase();
        return idb.roster(courseId).filter((r) => !q || [r.student.full_name, r.student.student_code, r.student.email].some((v) => v?.toLowerCase().includes(q)));
      }, () => []);
    }
    return (await lmsApi.get<{ students: RosterStudent[] }>(`/enrollments/courses/${courseId}/students`, { query: { search } })).students;
  },

  addStudent: async (courseId: string, studentCode: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const code = studentCode.trim();
        const student = idb.students.find((s) => s.student_code === code);
        if (!student) throw new ApiError(`Không tìm thấy học viên có mã ${code}.`, 404);
        const rows = (idb.studentRows[courseId] ??= []);
        if (rows.some((r) => r.student.id === student.id)) throw new ApiError('Học viên đã có trong khóa học.', 409);
        rows.push({ student, enrollment: { status: 'ACTIVE', enrolled_at: new Date().toISOString() }, progress_percentage: 0, metrics: null, inactive_days: null, behind_schedule: false });
        return student;
      });
    }
    return lmsApi.post(`/enrollments/courses/${courseId}/add-student`, { studentCode: studentCode.trim() });
  },

  removeStudent: async (courseId: string, studentId: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        idb.studentRows[courseId] = (idb.studentRows[courseId] ?? []).filter((r) => r.student.id !== studentId);
      });
    }
    return lmsApi.del(`/enrollments/courses/${courseId}/students/${studentId}`);
  },

  assignments: async (courseId: string): Promise<InstructorAssignment[]> => {
    if (config.useMock) {
      return mockQuery(
        () => db.assignments.filter((a) => a.course_id === courseId).map((a) => {
          const subs = idb.submissionsFor(a.id);
          return { ...a, my_submission: null, submission_count: subs.total_submitted, graded_count: subs.total_graded, pending_count: subs.total_pending, total_enrolled: subs.total_enrolled };
        }),
        () => [],
      );
    }
    const data = await lmsApi.get<{ assignments: (Assignment & { submissions_count?: number; pending_count?: number; total_enrolled?: number })[] }>(`/courses/${courseId}/assignments`);
    return data.assignments.map((a) => ({ ...a, submission_count: a.submissions_count ?? a.submission_count, pending_count: a.pending_count ?? 0 }));
  },

  submissions: async (assignmentId: string): Promise<AssignmentSubmissions> => {
    if (config.useMock) return mockQuery(() => idb.submissionsFor(assignmentId));
    return lmsApi.get<AssignmentSubmissions>(`/assignments/${assignmentId}/submissions`);
  },

  grade: async (assignmentId: string, studentId: string, score: number, feedback: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const data = idb.submissionsFor(assignmentId);
        const row = data.submissions.find((s) => s.student.id === studentId);
        if (!row) throw new ApiError('Không tìm thấy bài nộp.', 404);
        if (score > data.assignment.max_score) throw new ApiError(`Điểm không vượt quá ${data.assignment.max_score}.`, 400);
        Object.assign(row, { score, feedback: feedback || null, status: 'GRADED' });
        idb.recountSubmissions(data);
        return row;
      });
    }
    return lmsApi.post(`/assignments/${assignmentId}/grade`, { student_id: studentId, score, feedback: feedback || undefined });
  },

  /** Hàng đợi chấm gộp mọi khóa (1 request thay cho danh sách bài tập + chi tiết khóa + lượt làm của từng quiz). */
  gradingQueue: async (courseId?: string): Promise<GradingQueue> => {
    if (config.useMock) {
      return mockQuery(() => {
        const courses = db.courses.filter((c) => c.instructor.id === mockInstructor.id && c.status !== 'DRAFT').map((c) => ({ id: c.id, title: c.title, course_code: c.course_code ?? null }));
        const inScope = courses.filter((c) => !courseId || c.id === courseId);
        const byId = new Map(courses.map((c) => [c.id, c]));
        const assignments = db.assignments
          .filter((a) => inScope.some((c) => c.id === a.course_id))
          .map((a) => ({ assignment: { id: a.id, title: a.title, course_id: a.course_id, due_date: a.due_date, max_score: a.max_score }, course: byId.get(a.course_id)!, pending: idb.submissionsFor(a.id).total_pending }))
          .filter((item) => item.pending > 0)
          .sort((x, y) => x.assignment.due_date.localeCompare(y.assignment.due_date));
        const quizzes = inScope
          .flatMap((c) => db.courses.find((full) => full.id === c.id)?.quizzes.map((q) => ({ q, c })) ?? [])
          .map(({ q, c }) => ({ quiz: { id: q.id, title: q.title, course_id: c.id }, course: c, pending: (idb.quizReviews[q.id]?.attempts ?? []).filter((at) => at.answers.some((ans) => ans.final_score === null && ['ESSAY', 'FILE_UPLOAD'].includes(ans.question.type))).length }))
          .filter((item) => item.pending > 0);
        return { courses, assignments, quizzes, totals: { assignments: assignments.reduce((s, i) => s + i.pending, 0), quizzes: quizzes.reduce((s, i) => s + i.pending, 0) } };
      });
    }
    return lmsApi.get<GradingQueue>('/grading/queue', { query: { course_id: courseId } });
  },

  quizReview: async (quizId: string): Promise<QuizReview> => {
    if (config.useMock) return mockQuery(() => idb.quizReviews[quizId] ?? { quiz: { id: quizId, title: db.courses.flatMap((c) => c.quizzes).find((q) => q.id === quizId)?.title ?? 'Bài kiểm tra' }, attempts: [] });
    return lmsApi.get<QuizReview>(`/quizzes/${quizId}/attempts/review`);
  },

  gradeAnswer: async (quizId: string, attemptId: string, answerId: string, score: number, feedback: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const attempt = idb.quizReviews[quizId]?.attempts.find((a) => a.id === attemptId);
        const answer = attempt?.answers.find((a) => a.id === answerId);
        if (!attempt || !answer) throw new ApiError('Không tìm thấy câu trả lời.', 404);
        if (score > answer.question.points) throw new ApiError(`Điểm không vượt quá ${answer.question.points}.`, 400);
        Object.assign(answer, { manual_score: score, final_score: score, feedback: feedback || null });
        if (attempt.answers.every((a) => a.final_score != null)) {
          attempt.status = 'COMPLETED';
          attempt.earned_points = attempt.answers.reduce((s, a) => s + (a.final_score ?? 0), 0);
          attempt.score = Math.round((attempt.earned_points / attempt.total_points) * 1000) / 100;
        }
        return attempt;
      });
    }
    return lmsApi.patch(`/quizzes/attempts/${attemptId}/answers/${answerId}/grade`, { score, feedback: feedback || null });
  },

  createEvent: async (input: NewCalendarEvent): Promise<CalendarEvent> => {
    if (config.useMock) {
      return mockMutation(() => {
        const course = findCourse(input.course_id);
        const event: CalendarEvent = { id: mockId('ev'), ...input, meeting_url: input.meeting_url || null, location_or_url: input.location_or_url || null, course: { id: course.id, title: course.title } };
        db.calendarEvents.push(event);
        return event;
      });
    }
    return (await lmsApi.post<{ event: CalendarEvent }>('/calendar/events', input)).event;
  },
};

/** Phân tích & nguy cơ (analytics-service). */
export const insightService = {
  overview: async (): Promise<InstructorCourseKpi[]> => {
    if (config.useMock) return mockQuery(idb.overview, () => []);
    return (await analyticsApi.get<{ courses: InstructorCourseKpi[] }>('/instructor/overview')).courses;
  },

  students: async (courseId: string): Promise<StudentRiskRow[]> => {
    if (config.useMock) return mockQuery(() => idb.studentRows[courseId] ?? [], () => []);
    return (await analyticsApi.get<{ students: StudentRiskRow[] }>(`/courses/${courseId}/students`)).students;
  },

  /** Sinh viên nguy cơ cao ở mọi khóa đang mở (1 request thay cho danh sách sinh viên của từng khóa). */
  highRisk: async (limit = 3): Promise<HighRiskSummary> => {
    if (config.useMock) {
      return mockQuery(() => {
        const rows = idb.instructorCourseIds
          .flatMap((courseId) => (idb.studentRows[courseId] ?? []).map((row) => ({ ...row, courseId })))
          .filter((row) => row.metrics?.risk_level === 'HIGH')
          .sort((a, b) => (b.metrics?.dropout_risk ?? 0) - (a.metrics?.dropout_risk ?? 0) || (b.inactive_days ?? 0) - (a.inactive_days ?? 0));
        return { total: rows.length, students: rows.slice(0, limit) };
      });
    }
    return analyticsApi.get<HighRiskSummary>('/instructor/high-risk', { query: { limit } });
  },

  activity: async (courseId: string): Promise<ActivityItem[]> => {
    if (config.useMock) return mockQuery(() => (courseId === 'c-web' ? idb.activity : []), () => []);
    return (await analyticsApi.get<{ items: ActivityItem[] }>(`/courses/${courseId}/activity-feed`, { query: { limit: 20 } })).items;
  },

  risk: async (courseId: string, userId: string): Promise<StudentRiskDetail> => {
    if (config.useMock) return mockQuery(() => ({ history: idb.historyFor(courseId, userId), interventions: idb.interventions[`${courseId}:${userId}`] ?? [] }));
    return analyticsApi.get<StudentRiskDetail>(`/courses/${courseId}/students/${userId}/risk`);
  },

  intervene: async (courseId: string, userId: string, body: { action: InterventionAction; message?: string; note?: string }): Promise<Intervention> => {
    if (config.useMock) {
      return mockMutation(() => {
        const key = `${courseId}:${userId}`;
        const list = (idb.interventions[key] ??= []);
        const today = new Date().toDateString();
        if (body.action === 'REMINDER_SENT' && list.some((i) => i.action === 'REMINDER_SENT' && new Date(i.created_at).toDateString() === today)) {
          throw new ApiError('Sinh viên này đã nhận nhắc nhở trong 24 giờ qua.', 429);
        }
        const intervention: Intervention = { id: mockId('iv'), action: body.action, note: body.message ?? body.note ?? null, created_at: new Date().toISOString(), instructor: { id: mockInstructor.id, full_name: mockInstructor.full_name } };
        list.unshift(intervention);
        return intervention;
      });
    }
    return (await analyticsApi.post<{ intervention: Intervention }>(`/courses/${courseId}/students/${userId}/interventions`, body)).intervention;
  },
};
