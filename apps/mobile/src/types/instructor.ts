/** Kiểu dữ liệu khu vực giảng viên (analytics-service + lms-api). */
import type { RiskFactor, RiskLevel, StudentMetrics, SubmissionStatus } from './domain';

export interface CourseKpi {
  enrolled: number;
  avgProgress: number;
  completionRate: number;
  avgEngagement: number;
  engagementDistribution: { HIGH: number; MEDIUM: number; LOW: number };
  riskDistribution: { HIGH: number; MEDIUM: number; LOW: number; INSUFFICIENT: number };
  behindSchedule: number;
  onTimeRate: number | null;
  avgScore: number | null;
  expectedProgress: number | null;
  updated_at: string;
}

export interface InstructorCourseKpi {
  course: { id: string; title: string; status: string; course_code?: string | null };
  kpi: CourseKpi;
}

export interface StudentRef {
  id: string;
  full_name: string;
  student_code?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

export interface StudentRiskRow {
  student: StudentRef;
  enrollment: { status: string; enrolled_at: string };
  progress_percentage: number;
  metrics: (StudentMetrics & { risk_level: RiskLevel | null; risk_factors: RiskFactor[] | null; dropout_risk: number | null; projected_completion: number | null }) | null;
  inactive_days: number | null;
  behind_schedule: boolean;
}

export type InterventionAction = 'REMINDER_SENT' | 'CONTACTED' | 'DISMISSED' | 'NOTE';

export interface Intervention {
  id: string;
  action: InterventionAction;
  note: string | null;
  created_at: string;
  instructor?: { id: string; full_name: string } | null;
}

export interface RiskPoint {
  id: string;
  computed_at: string;
  risk_level: RiskLevel;
  dropout_risk_score: number;
  top_factors?: RiskFactor[] | null;
}

export interface StudentRiskDetail {
  history: RiskPoint[];
  interventions: Intervention[];
}

export interface ActivityItem {
  event_id: string;
  event_type: string;
  occurred_at: string;
  student: StudentRef | null;
  entity: { type: string | null; id: string | null; title: string | null };
  detail: { score?: number; is_late?: boolean; is_passed?: boolean };
}

export interface RosterStudent {
  enrollmentId: string;
  enrolledAt: string;
  progressPercentage: number;
  status: string;
  student: StudentRef & { phone?: string | null };
}

export interface SubmissionRow {
  student: StudentRef;
  has_submitted: boolean;
  status: SubmissionStatus;
  score: number | null;
  feedback: string | null;
  submitted_at: string | null;
  edit_count: number;
  content: string | null;
  file_url: string | null;
}

export interface AssignmentSubmissions {
  assignment: { id: string; title: string; max_score: number; weight: number; due_date: string };
  submissions: SubmissionRow[];
  total_enrolled: number;
  total_submitted: number;
  total_graded: number;
  total_pending: number;
}

export interface ReviewAnswer {
  id: string;
  question_id: string;
  answer_payload: unknown;
  auto_score: number | null;
  manual_score: number | null;
  final_score: number | null;
  is_correct: boolean | null;
  feedback: string | null;
  question: { id: string; type: string; content: unknown; points: number; options?: unknown; interaction_config?: unknown; answer_key?: unknown; correct_answer?: string | null };
}

export interface ReviewAttempt {
  id: string;
  status: 'AUTO_GRADING' | 'PENDING_MANUAL' | 'FAILED' | 'COMPLETED';
  score: number;
  earned_points: number;
  total_points: number;
  submitted_at: string | null;
  tab_switch_count?: number;
  user: StudentRef;
  answers: ReviewAnswer[];
}

export interface QuizReview {
  quiz: { id: string; title: string };
  attempts: ReviewAttempt[];
}

export interface NewCalendarEvent {
  course_id: string;
  title: string;
  description?: string;
  event_type: 'CLASS_SESSION' | 'COURSE_EVENT';
  start_time: string;
  end_time: string;
  meeting_url?: string;
  location_or_url?: string;
  is_mandatory: boolean;
}

/** GET /api/grading/queue — bài tập & quiz còn chờ chấm ở mọi khóa đang dạy. */
export interface QueueCourse {
  id: string;
  title: string;
  course_code: string | null;
}

export interface GradingQueue {
  courses: QueueCourse[];
  assignments: { assignment: { id: string; title: string; course_id: string; due_date: string; max_score: number }; course: QueueCourse; pending: number }[];
  quizzes: { quiz: { id: string; title: string; course_id: string }; course: QueueCourse; pending: number }[];
  totals: { assignments: number; quizzes: number };
}

/** GET /api/analytics/instructor/high-risk — sinh viên nguy cơ cao ở mọi khóa đang mở. */
export interface HighRiskSummary {
  total: number;
  students: (StudentRiskRow & { courseId: string })[];
}
