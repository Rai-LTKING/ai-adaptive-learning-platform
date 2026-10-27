/** Kiểu dữ liệu khu vực quản trị (lms-api /auth/users, analytics /admin/overview, ai-service /admin). */
import type { InstructorStatus, Role } from './auth';

export interface AdminUser {
  id: string;
  email: string | null;
  student_code: string | null;
  instructor_code: string | null;
  full_name: string;
  role: Role;
  avatar_url: string | null;
  is_verified?: boolean;
  is_locked: boolean;
  lock_reason: string | null;
  instructor_status: InstructorStatus | null;
  must_change_password?: boolean;
  created_at: string;
  last_login_at: string | null;
  department?: string | null;
  academic_title?: string | null;
  specialization?: string | null;
  _count?: { instructed_courses: number; enrollments: number };
}

export interface AdminOverview {
  users: Partial<Record<Role, number>>;
  courses: Partial<Record<'DRAFT' | 'PUBLISHED' | 'ARCHIVED', number>>;
  enrollments: number;
  active_users_7d: number;
  events_per_day: { date: string; events: number }[];
  avg_engagement: number | null;
}

export interface AiLimits {
  tutor_daily_limit: number;
  generate_daily_limit: number;
}

export interface AiFeatureStat {
  feature: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  errors: number;
  error_rate: number | null;
  avg_latency_ms: number | null;
  users: number;
}

export interface AiStats {
  days: number;
  summary: {
    calls: number;
    errors: number;
    error_rate: number | null;
    prompt_tokens: number;
    completion_tokens: number;
    feedback_up: number;
    feedback_down: number;
    satisfaction: number | null;
    tutor_answers: number;
  };
  features: AiFeatureStat[];
  daily: { day: string; feature: string; calls: number; errors: number }[];
  generation: { kind: string; status: string; n: number }[];
  courses: { id: string; title: string; course_code: string | null; ai_enabled: boolean; calls: number; errors: number }[];
  limits: AiLimits;
}

export type ServiceKey = 'lms' | 'collab' | 'analytics' | 'ai';

export interface ServiceHealth {
  key: ServiceKey;
  name: string;
  ok: boolean;
  status: string;
  latencyMs: number | null;
  detail?: string;
}

/** Mật khẩu tạm lms-api cấp khi tạo/import/đặt lại (chỉ trả về một lần). */
export interface IssuedPassword {
  student_code: string | null;
  full_name: string;
  temporaryPassword: string;
}

/** Kết quả `POST /auth/admin/students/import`. */
export interface ImportResult {
  total: number;
  addedCount: number;
  duplicateCount: number;
  invalidCount: number;
  duplicate: { student_code: string; full_name: string; reason?: string }[];
  successful?: IssuedPassword[];
}
