/** Kiểu dữ liệu trả về từ analytics-service (dùng chung cho dashboard giảng viên và sinh viên). */

export type EngagementLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface EngagementComponent {
  key: 'regularity' | 'time' | 'content' | 'assessment' | 'collaboration';
  weight: number;
  value: number | null;
  detail: string;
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
