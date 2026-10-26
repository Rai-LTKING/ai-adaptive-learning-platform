/** Dữ liệu mock cho khu vực giảng viên: KPI khóa, nguy cơ, bài nộp, bài quiz chờ chấm. */
import type { RiskFactor, RiskLevel } from '@/types/domain';
import type { ActivityItem, AssignmentSubmissions, CourseKpi, Intervention, QuizReview, RiskPoint, RosterStudent, StudentRef, StudentRiskRow } from '@/types/instructor';
import { assignments, courses } from './data';
import { isoInDays, isoMinutesAgo } from './runtime';
import { fullQuestions } from './quiz';

export const students: StudentRef[] = [
  { id: 'u-student-1', full_name: 'Trần Minh Khoa', student_code: '22692271', email: 'sinhvien@lms.edu.vn' },
  { id: 'u-sv-2', full_name: 'Nguyễn Thảo Vy', student_code: '22690456', email: 'vy@iuh.edu.vn' },
  { id: 'u-sv-3', full_name: 'Lê Hoàng Phúc', student_code: '22691123', email: 'phuc@iuh.edu.vn' },
  { id: 'u-sv-4', full_name: 'Phạm Gia Huy', student_code: '22693388', email: 'huy@iuh.edu.vn' },
  { id: 'u-sv-5', full_name: 'Đỗ Ngọc Anh', student_code: '22694512', email: 'anh@iuh.edu.vn' },
  { id: 'u-sv-6', full_name: 'Võ Thành Đạt', student_code: '22695001', email: 'dat@iuh.edu.vn' },
  { id: 'u-sv-7', full_name: 'Bùi Khánh Linh', student_code: '22695237', email: 'linh@iuh.edu.vn' },
];

const factor = (code: string, text: string, severity: number): RiskFactor => ({ code, feature: code, text, severity });

function row(studentIndex: number, progress: number, engagement: number, risk: RiskLevel | null, dropout: number | null, inactive: number, factors: RiskFactor[], projected: number | null): StudentRiskRow {
  return {
    student: students[studentIndex],
    enrollment: { status: 'ACTIVE', enrolled_at: isoInDays(-40) },
    progress_percentage: progress,
    inactive_days: inactive,
    behind_schedule: progress + 10 < 55,
    metrics: {
      engagement_score: engagement,
      engagement_level: engagement >= 65 ? 'HIGH' : engagement >= 40 ? 'MEDIUM' : 'LOW',
      engagement_breakdown: null,
      progress_percentage: progress,
      expected_progress: 55,
      avg_score: risk === 'HIGH' ? 4.2 : risk === 'MEDIUM' ? 6.1 : 8,
      on_time_rate: risk === 'HIGH' ? 0.3 : 0.9,
      submitted_count: risk === 'HIGH' ? 1 : 3,
      due_count: 3,
      active_days_14d: Math.max(0, 14 - inactive),
      active_minutes_14d: engagement * 5,
      last_active_at: isoMinutesAgo(inactive * 1440 + 30),
      risk_level: risk,
      risk_factors: factors,
      dropout_risk: dropout,
      projected_completion: projected,
    },
  };
}

export const studentRows: Record<string, StudentRiskRow[]> = {
  'c-web': [
    row(0, 62, 72, 'LOW', 0.12, 0, [factor('progress', 'Tiến độ vượt lộ trình 7%', 0.1)], 96),
    row(1, 70, 81, 'LOW', 0.08, 1, [], 100),
    row(2, 58, 63, 'LOW', 0.18, 2, [factor('quiz', 'Điểm quiz gần đây giảm nhẹ', 0.2)], 90),
    row(3, 21, 22, 'HIGH', 0.81, 9, [factor('inactive', 'Không vào học 9 ngày liên tiếp', 0.9), factor('late', 'Nộp trễ 2/3 bài tập', 0.7), factor('progress', 'Chậm lộ trình 34%', 0.6), factor('score', 'Điểm trung bình 4,2', 0.4)], 38),
    row(4, 35, 41, 'MEDIUM', 0.47, 4, [factor('progress', 'Chậm lộ trình 20%', 0.5), factor('video', 'Xem video dưới 30% thời lượng', 0.4), factor('collab', 'Ít tham gia thảo luận nhóm', 0.2)], 64),
    row(5, 12, 15, 'HIGH', 0.88, 14, [factor('inactive', 'Không vào học 14 ngày', 0.95), factor('missing', 'Chưa nộp bài tập nào', 0.8), factor('quiz', 'Bỏ lỡ bài kiểm tra nhanh', 0.5)], 22),
    row(6, 48, 52, null, null, 3, [], null),
  ],
  'c-se': [row(0, 100, 77, 'LOW', 0.05, 30, [], 100), row(2, 92, 70, 'LOW', 0.07, 20, [], 100), row(4, 54, 39, 'MEDIUM', 0.41, 12, [factor('score', 'Điểm cuối kỳ dưới trung bình lớp', 0.5), factor('inactive', 'Không vào học 12 ngày', 0.4)], 70)],
  'c-draft': [],
};

function kpiFor(courseId: string): CourseKpi {
  const rows = studentRows[courseId] ?? [];
  const count = (level: RiskLevel | null) => rows.filter((r) => (r.metrics?.risk_level ?? null) === level).length;
  const avg = (fn: (r: StudentRiskRow) => number) => (rows.length ? Math.round((rows.reduce((s, r) => s + fn(r), 0) / rows.length) * 10) / 10 : 0);
  return {
    enrolled: rows.length,
    avgProgress: avg((r) => r.progress_percentage),
    completionRate: courseId === 'c-se' ? 66.7 : 0,
    avgEngagement: avg((r) => r.metrics?.engagement_score ?? 0),
    engagementDistribution: { HIGH: rows.filter((r) => (r.metrics?.engagement_score ?? 0) >= 65).length, MEDIUM: rows.filter((r) => (r.metrics?.engagement_score ?? 0) >= 40 && (r.metrics?.engagement_score ?? 0) < 65).length, LOW: rows.filter((r) => (r.metrics?.engagement_score ?? 0) < 40).length },
    riskDistribution: { HIGH: count('HIGH'), MEDIUM: count('MEDIUM'), LOW: count('LOW'), INSUFFICIENT: count(null) },
    behindSchedule: rows.filter((r) => r.behind_schedule).length,
    onTimeRate: rows.length ? 74.5 : null,
    avgScore: rows.length ? 6.85 : null,
    expectedProgress: 55,
    updated_at: isoMinutesAgo(12),
  };
}

export const instructorCourseIds = ['c-web', 'c-se', 'c-draft'];
export const overview = () => instructorCourseIds.map((id) => {
  const course = courses.find((c) => c.id === id)!;
  return { course: { id, title: course.title, status: course.status, course_code: course.course_code }, kpi: kpiFor(id) };
});

export const riskHistory: Record<string, RiskPoint[]> = {};
export const interventions: Record<string, Intervention[]> = {
  'c-web:u-sv-4': [{ id: 'iv-1', action: 'CONTACTED', note: 'Đã gọi điện, em bị ốm tuần trước.', created_at: isoInDays(-3), instructor: { id: 'u-instructor-1', full_name: 'TS. Nguyễn Thị Lan' } }],
};

export function historyFor(courseId: string, userId: string): RiskPoint[] {
  const key = `${courseId}:${userId}`;
  if (!riskHistory[key]) {
    const current = studentRows[courseId]?.find((r) => r.student.id === userId)?.metrics?.dropout_risk ?? 0.2;
    riskHistory[key] = Array.from({ length: 10 }, (_, i) => {
      const value = Math.max(0.02, Math.min(0.98, current - (9 - i) * 0.05 + Math.sin(i) * 0.03));
      return { id: `rp-${key}-${i}`, computed_at: isoInDays(i - 9), risk_level: value >= 0.6 ? 'HIGH' : value >= 0.35 ? 'MEDIUM' : 'LOW', dropout_risk_score: Math.round(value * 100) / 100 };
    });
  }
  return riskHistory[key];
}

export const activity: ActivityItem[] = [
  { event_id: 'ac-1', event_type: 'ASSIGNMENT_SUBMIT', occurred_at: isoMinutesAgo(8), student: students[1], entity: { type: 'ASSIGNMENT', id: 'a-1', title: 'Xây dựng REST API' }, detail: { is_late: false } },
  { event_id: 'ac-2', event_type: 'QUIZ_SUBMIT', occurred_at: isoMinutesAgo(25), student: students[2], entity: { type: 'QUIZ', id: 'c-web-q1', title: 'Kiểm tra nhanh: JavaScript bất đồng bộ' }, detail: { score: 8, is_passed: true } },
  { event_id: 'ac-3', event_type: 'LESSON_COMPLETE', occurred_at: isoMinutesAgo(47), student: students[0], entity: { type: 'LESSON', id: 'c-web-l3', title: 'JavaScript bất đồng bộ' }, detail: {} },
  { event_id: 'ac-4', event_type: 'MEETING_JOINED', occurred_at: isoMinutesAgo(90), student: students[4], entity: { type: 'WORKSPACE', id: 'w-1', title: 'Web Warriors' }, detail: {} },
  { event_id: 'ac-5', event_type: 'ASSIGNMENT_SUBMIT', occurred_at: isoMinutesAgo(130), student: students[3], entity: { type: 'ASSIGNMENT', id: 'a-3', title: 'Đồ án giữa kỳ' }, detail: { is_late: true } },
];

export function roster(courseId: string): RosterStudent[] {
  return (studentRows[courseId] ?? []).map((r, i) => ({ enrollmentId: `en-${courseId}-${i}`, enrolledAt: r.enrollment.enrolled_at, progressPercentage: r.progress_percentage, status: 'ACTIVE', student: r.student }));
}

/** Bài nộp theo bài tập (sinh viên của khóa × trạng thái nộp/chấm). */
export const submissions: Record<string, AssignmentSubmissions> = {};
export function submissionsFor(assignmentId: string): AssignmentSubmissions {
  if (!submissions[assignmentId]) {
    const assignment = assignments.find((a) => a.id === assignmentId);
    const rows = studentRows[assignment?.course_id ?? 'c-web'] ?? [];
    const list = rows.map((r, i) => {
      const submitted = i % 3 !== 2;
      const graded = submitted && i % 4 === 1;
      return {
        student: r.student,
        has_submitted: submitted,
        status: (graded ? 'GRADED' : submitted ? (i === 3 ? 'LATE' : 'SUBMITTED') : 'NOT_SUBMITTED') as AssignmentSubmissions['submissions'][number]['status'],
        score: graded ? 8 : null,
        feedback: graded ? 'Làm tốt, trình bày rõ ràng 👍' : null,
        submitted_at: submitted ? isoMinutesAgo(60 * (i + 2)) : null,
        edit_count: i === 0 ? 1 : 0,
        content: submitted ? (i % 2 ? `Link repo: github.com/${r.student.student_code}/rest-api\nĐã có tài liệu Postman và validate dữ liệu đầu vào.` : 'Bài làm đính kèm, em có giải thích kiến trúc trong README.') : null,
        file_url: submitted && i % 2 === 0 ? 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf' : null,
      };
    });
    submissions[assignmentId] = {
      assignment: { id: assignmentId, title: assignment?.title ?? 'Bài tập', max_score: assignment?.max_score ?? 10, weight: assignment?.weight ?? 10, due_date: assignment?.due_date ?? isoInDays(1) },
      submissions: list,
      total_enrolled: list.length,
      total_submitted: list.filter((s) => s.has_submitted).length,
      total_graded: list.filter((s) => s.score != null).length,
      total_pending: list.filter((s) => s.has_submitted && s.score == null).length,
    };
  }
  return submissions[assignmentId];
}

export function recountSubmissions(data: AssignmentSubmissions) {
  data.total_submitted = data.submissions.filter((s) => s.has_submitted).length;
  data.total_graded = data.submissions.filter((s) => s.score != null).length;
  data.total_pending = data.submissions.filter((s) => s.has_submitted && s.score == null).length;
}

const essay = fullQuestions.find((q) => q.type === 'ESSAY')!;
const upload = fullQuestions.find((q) => q.type === 'FILE_UPLOAD')!;
const single = fullQuestions.find((q) => q.type === 'SINGLE_CHOICE')!;

export const quizReviews: Record<string, QuizReview> = {
  'c-web-q2': {
    quiz: { id: 'c-web-q2', title: 'Kiểm tra giữa kỳ (đủ dạng câu hỏi)' },
    attempts: [1, 2, 4].map((studentIndex, i) => ({
      id: `att-r-${studentIndex}`,
      status: i === 2 ? 'COMPLETED' : 'PENDING_MANUAL',
      score: i === 2 ? 7.5 : 5.2,
      earned_points: i === 2 ? 6 : 4,
      total_points: 8,
      submitted_at: isoMinutesAgo(60 * (i + 3)),
      tab_switch_count: i === 1 ? 2 : 0,
      user: students[studentIndex],
      answers: [
        { id: `ans-${studentIndex}-1`, question_id: single.id, answer_payload: { optionId: 'B' }, auto_score: 1, manual_score: null, final_score: 1, is_correct: true, feedback: null, question: { id: single.id, type: single.type, content: single.content, points: single.points, options: single.options, answer_key: single.answer_key } },
        { id: `ans-${studentIndex}-2`, question_id: essay.id, answer_payload: { text: 'Microservices giúp mở rộng độc lập từng dịch vụ và triển khai riêng, nhưng tăng độ phức tạp vận hành, cần giám sát phân tán và xử lý nhất quán dữ liệu. Monolith đơn giản hơn khi đội nhỏ…' }, auto_score: null, manual_score: i === 2 ? 2.5 : null, final_score: i === 2 ? 2.5 : null, is_correct: null, feedback: i === 2 ? 'Phân tích tốt' : null, question: { id: essay.id, type: essay.type, content: essay.content, points: essay.points, interaction_config: essay.interaction_config, answer_key: {} } },
        { id: `ans-${studentIndex}-3`, question_id: upload.id, answer_payload: { fileUrl: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', fileName: 'kien-truc-nhom.pdf', size: 120000 }, auto_score: null, manual_score: i === 2 ? 2 : null, final_score: i === 2 ? 2 : null, is_correct: null, feedback: null, question: { id: upload.id, type: upload.type, content: upload.content, points: upload.points, interaction_config: upload.interaction_config, answer_key: {} } },
      ],
    })),
  },
};
