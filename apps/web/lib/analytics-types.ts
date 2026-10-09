/** Kiểu dữ liệu trả về từ analytics-service (dùng chung cho dashboard giảng viên và sinh viên). */

export type EngagementLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface EngagementComponent {
  key: 'regularity' | 'time' | 'content' | 'assessment' | 'collaboration';
  weight: number;
  value: number | null;
  detail: string;
}

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface RiskFactor {
  code: string;
  feature: string | null;
  text: string;
  severity: number;
}

export interface StudentMetrics {
  id: string;
  user_id: string;
  course_id: string;
  engagement_score: number;
  engagement_level: EngagementLevel;
  engagement_breakdown: EngagementComponent[] | null;
  progress_percentage: number;
  expected_progress: number | null;
  avg_score: number | null;
  on_time_rate: number | null;
  submitted_count: number;
  due_count: number;
  active_days_14d: number;
  active_minutes_14d: number;
  last_active_at: string | null;
  computed_at: string;
  updated_at: string;
  /** Chỉ có trong API của giảng viên / admin (sinh viên không bao giờ nhận các trường nguy cơ). */
  dropout_risk?: number | null;
  performance_risk?: number | null;
  risk_level?: RiskLevel | null;
  risk_factors?: RiskFactor[] | null;
  risk_updated_at?: string | null;
  projected_completion?: number | null;
}

export interface StudentInfo {
  id: string;
  full_name: string;
  student_code: string | null;
  email?: string | null;
  avatar_url: string | null;
}

export interface StudentRow {
  student: StudentInfo;
  enrollment: { status: string; enrolled_at: string };
  progress_percentage: number;
  metrics: StudentMetrics | null;
  inactive_days: number | null;
  behind_schedule: boolean;
}

export interface CourseKpi {
  courseId: string;
  enrolled: number;
  active7d: number;
  notStarted: number;
  avgProgress: number;
  completionRate: number;
  avgEngagement: number;
  engagementDistribution: Record<EngagementLevel, number>;
  riskDistribution?: Record<RiskLevel | 'INSUFFICIENT', number>;
  behindSchedule: number;
  onTimeRate: number | null;
  avgScore: number | null;
  expectedProgress: number | null;
  updated_at: string;
}

export interface FeedItem {
  courseId?: string;
  event_id: string;
  event_type: string;
  occurred_at: string;
  student: StudentInfo;
  entity: { type: string; id: string | null; title: string | null };
  detail: { score?: number; is_late?: boolean; is_passed?: boolean };
}

export interface PresenceState {
  courseId: string;
  online: number;
  studentIds: string[];
  updated_at: string;
}

export interface LessonFunnelRow {
  lesson_id: string;
  title: string;
  order_index: number;
  has_video: boolean;
  materials: number;
  viewed: number;
  completed: number;
  view_rate: number;
  completion_rate: number;
  stuck: number;
  avg_video_watch_ratio: number | null;
}

export interface HeatmapCell { dow: number; hour: number; events: number }

export interface DailyPoint { date: string; active_minutes: number; events: number; lessons_completed: number; submissions: number }

export interface ScorePoint { title: string; type: string; graded_at: string; score_on_10: number }

export interface DeadlineItem { type: 'ASSIGNMENT' | 'QUIZ'; id: string; title: string; due_date: string }

export interface ClassAverage { students: number; progress_percentage: number; engagement_score: number; active_minutes_14d: number }

export interface RiskStudentUpdate {
  user_id: string;
  risk_level: RiskLevel | null;
  previous_level: RiskLevel | null;
  dropout_risk: number | null;
  performance_risk: number | null;
  risk_factors: RiskFactor[];
  projected_completion: number | null;
  prediction_id: string | null;
  risk_updated_at: string;
}

/** Sự kiện `risk:updated` từ ai-service (room giảng viên của khóa). */
export interface RiskUpdateEvent {
  courseId: string;
  computed_at: string;
  model_version: string;
  partial: boolean;
  summary: Record<RiskLevel | 'INSUFFICIENT', number>;
  students: RiskStudentUpdate[];
}

export type InterventionAction = 'REMINDER_SENT' | 'CONTACTED' | 'DISMISSED' | 'NOTE';

export interface RiskIntervention {
  id: string;
  action: InterventionAction;
  note: string | null;
  created_at: string;
  instructor: { id: string; full_name: string };
}

export interface RiskHistoryPoint {
  id: string;
  computed_at: string;
  risk_level: RiskLevel;
  dropout_risk_score: number;
  performance_risk_score: number | null;
  cutoff_day: number | null;
  top_factors: RiskFactor[] | null;
}
