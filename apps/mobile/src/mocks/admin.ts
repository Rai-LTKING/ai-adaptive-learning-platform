/** Dữ liệu mock khu vực quản trị: người dùng, tổng quan hệ thống, thống kê & hạn mức AI. */
import type { AdminOverview, AdminUser, AiLimits, AiStats } from '@/types/admin';
import { mockAdmin, mockFirstLoginStudent, mockInstructor, mockPendingInstructor, mockStudent } from './users';
import { isoInDays, isoMinutesAgo } from './runtime';

const base = { is_verified: true, is_locked: false, lock_reason: null, instructor_status: null, must_change_password: false, avatar_url: null, last_login_at: isoMinutesAgo(60) };

export const users: AdminUser[] = [
  { ...base, id: mockAdmin.id, email: mockAdmin.email, full_name: mockAdmin.full_name, role: 'ADMIN', student_code: null, instructor_code: null, created_at: mockAdmin.created_at ?? isoInDays(-900) },
  { ...base, id: mockInstructor.id, email: mockInstructor.email, full_name: mockInstructor.full_name, role: 'INSTRUCTOR', student_code: null, instructor_code: 'GV202601', instructor_status: 'APPROVED', department: mockInstructor.department, academic_title: 'Tiến sĩ', created_at: isoInDays(-600), _count: { instructed_courses: 3, enrollments: 0 } },
  { ...base, id: 'u-instructor-2', email: 'nam.vo@iuh.edu.vn', full_name: 'ThS. Võ Hoàng Nam', role: 'INSTRUCTOR', student_code: null, instructor_code: 'GV202602', instructor_status: 'APPROVED', department: 'Khoa Công nghệ Thông tin', created_at: isoInDays(-500), _count: { instructed_courses: 2, enrollments: 0 } },
  { ...base, id: mockPendingInstructor.id, email: mockPendingInstructor.email, full_name: mockPendingInstructor.full_name, role: 'INSTRUCTOR', student_code: null, instructor_code: null, instructor_status: 'PENDING', department: 'Khoa Kỹ thuật Phần mềm', academic_title: 'Thạc sĩ', specialization: 'Trí tuệ nhân tạo', created_at: isoInDays(-2), last_login_at: null },
  { ...base, id: 'u-instructor-new2', email: 'hanh.tran@iuh.edu.vn', full_name: 'TS. Trần Mỹ Hạnh', role: 'INSTRUCTOR', student_code: null, instructor_code: null, instructor_status: 'PENDING', department: 'Khoa Khoa học Dữ liệu', academic_title: 'Tiến sĩ', specialization: 'Học máy', created_at: isoInDays(-1), last_login_at: null },
  { ...base, id: mockStudent.id, email: mockStudent.email, full_name: mockStudent.full_name, role: 'STUDENT', student_code: '22692271', instructor_code: null, created_at: isoInDays(-400), _count: { instructed_courses: 0, enrollments: 3 } },
  { ...base, id: mockFirstLoginStudent.id, email: null, full_name: mockFirstLoginStudent.full_name, role: 'STUDENT', student_code: '22690001', instructor_code: null, must_change_password: true, created_at: isoInDays(-3), last_login_at: null, _count: { instructed_courses: 0, enrollments: 0 } },
  { ...base, id: 'u-sv-2', email: 'vy@iuh.edu.vn', full_name: 'Nguyễn Thảo Vy', role: 'STUDENT', student_code: '22690456', instructor_code: null, created_at: isoInDays(-380), _count: { instructed_courses: 0, enrollments: 2 } },
  { ...base, id: 'u-sv-6', email: 'dat@iuh.edu.vn', full_name: 'Võ Thành Đạt', role: 'STUDENT', student_code: '22695001', instructor_code: null, is_locked: true, lock_reason: 'Vi phạm quy chế thi giữa kỳ (dùng thiết bị không được phép).', created_at: isoInDays(-370), _count: { instructed_courses: 0, enrollments: 1 } },
  { ...base, id: 'u-sv-7', email: 'linh@iuh.edu.vn', full_name: 'Bùi Khánh Linh', role: 'STUDENT', student_code: '22695237', instructor_code: null, created_at: isoInDays(-360), _count: { instructed_courses: 0, enrollments: 1 } },
];

export function overview(): AdminOverview {
  const count = (role: AdminUser['role']) => users.filter((u) => u.role === role).length;
  return {
    users: { STUDENT: count('STUDENT') + 1240, INSTRUCTOR: count('INSTRUCTOR') + 46, ADMIN: count('ADMIN') },
    courses: { PUBLISHED: 38, DRAFT: 7, ARCHIVED: 12 },
    enrollments: 4210,
    active_users_7d: 862,
    events_per_day: Array.from({ length: 14 }, (_, i) => ({ date: isoInDays(i - 13).slice(0, 10), events: Math.round(3200 + Math.sin(i / 1.6) * 900 + (i % 7 === 5 ? -1400 : 0)) })),
    avg_engagement: 58.4,
  };
}

export const limits: AiLimits = { tutor_daily_limit: 20, generate_daily_limit: 10 };

const FEATURES = [
  { feature: 'TUTOR', calls: 5320, prompt: 4_210_000, completion: 1_180_000, errors: 41, latency: 2400, users: 612 },
  { feature: 'SEARCH', calls: 2140, prompt: 0, completion: 0, errors: 3, latency: 180, users: 401 },
  { feature: 'GEN_NOTES', calls: 310, prompt: 620_000, completion: 240_000, errors: 6, latency: 9100, users: 120 },
  { feature: 'GEN_FLASHCARDS', calls: 280, prompt: 410_000, completion: 160_000, errors: 4, latency: 7300, users: 98 },
  { feature: 'GEN_PRACTICE', calls: 190, prompt: 300_000, completion: 140_000, errors: 9, latency: 8800, users: 76 },
  { feature: 'GEN_QUIZ', calls: 42, prompt: 210_000, completion: 120_000, errors: 2, latency: 15200, users: 14 },
];

export function aiStats(days: number): AiStats {
  const scale = days / 14;
  const features = FEATURES.map((f) => {
    const calls = Math.round(f.calls * scale);
    const errors = Math.round(f.errors * scale);
    return { feature: f.feature, calls, prompt_tokens: Math.round(f.prompt * scale), completion_tokens: Math.round(f.completion * scale), errors, error_rate: calls ? errors / calls : null, avg_latency_ms: f.latency, users: f.users };
  });
  const daily = Array.from({ length: days }, (_, i) => isoInDays(i - days + 1).slice(0, 10)).flatMap((day, i) =>
    features.slice(0, 3).map((f) => ({ day, feature: f.feature, calls: Math.max(0, Math.round((f.calls / days) * (1 + Math.sin(i / 2) * 0.35))), errors: i % 5 === 0 ? 1 : 0 })),
  );
  const calls = features.reduce((s, f) => s + f.calls, 0);
  const errors = features.reduce((s, f) => s + f.errors, 0);
  return {
    days,
    summary: { calls, errors, error_rate: calls ? errors / calls : null, prompt_tokens: features.reduce((s, f) => s + f.prompt_tokens, 0), completion_tokens: features.reduce((s, f) => s + f.completion_tokens, 0), feedback_up: Math.round(410 * scale), feedback_down: Math.round(37 * scale), satisfaction: 410 / 447, tutor_answers: Math.round(5320 * scale) },
    features,
    daily,
    generation: [
      { kind: 'NOTES', status: 'READY', n: Math.round(280 * scale) },
      { kind: 'FLASHCARD_SET', status: 'READY', n: Math.round(250 * scale) },
      { kind: 'QUIZ_DRAFT', status: 'FAILED', n: Math.round(3 * scale) },
    ],
    courses: [
      { id: 'c-web', title: 'Lập trình Web nâng cao', course_code: 'IT4409', ai_enabled: true, calls: Math.round(3100 * scale), errors: 12 },
      { id: 'c-ds', title: 'Nhập môn Khoa học dữ liệu', course_code: 'DS2001', ai_enabled: true, calls: Math.round(2400 * scale), errors: 9 },
      { id: 'c-se', title: 'Kiến trúc phần mềm', course_code: 'SE3010', ai_enabled: false, calls: 0, errors: 0 },
    ],
    limits: { ...limits },
  };
}
