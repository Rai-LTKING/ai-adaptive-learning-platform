/** Logic thuần khu vực quản trị: lọc người dùng, trạng thái tài khoản, thống kê AI, sức khỏe dịch vụ. */
import type { Role } from '@/types/auth';
import type { AdminUser, AiLimits, AiStats } from '@/types/admin';

export type UserStatus = 'ACTIVE' | 'LOCKED' | 'PENDING' | 'REJECTED';

export const USER_STATUS_META: Record<UserStatus, { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }> = {
  ACTIVE: { label: 'Hoạt động', tone: 'success' },
  LOCKED: { label: 'Đã khóa', tone: 'danger' },
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  REJECTED: { label: 'Bị từ chối', tone: 'neutral' },
};

export function userStatus(user: Pick<AdminUser, 'is_locked' | 'role' | 'instructor_status'>): UserStatus {
  if (user.is_locked) return 'LOCKED';
  if (user.role === 'INSTRUCTOR' && user.instructor_status === 'PENDING') return 'PENDING';
  if (user.role === 'INSTRUCTOR' && user.instructor_status === 'REJECTED') return 'REJECTED';
  return 'ACTIVE';
}

export interface UserFilters {
  q?: string;
  role?: Role | 'ALL';
  status?: UserStatus | 'ALL';
}

export function filterUsers<T extends Pick<AdminUser, 'full_name' | 'email' | 'student_code' | 'instructor_code' | 'role' | 'is_locked' | 'instructor_status'>>(users: T[], filters: UserFilters): T[] {
  const needle = filters.q?.trim().toLowerCase() ?? '';
  return users.filter(
    (u) =>
      (!filters.role || filters.role === 'ALL' || u.role === filters.role) &&
      (!filters.status || filters.status === 'ALL' || userStatus(u) === filters.status) &&
      (!needle || [u.full_name, u.email, u.student_code, u.instructor_code].some((v) => v?.toLowerCase().includes(needle))),
  );
}

export function countByStatus(users: Pick<AdminUser, 'is_locked' | 'role' | 'instructor_status'>[]): Record<UserStatus, number> {
  const counts = { ACTIVE: 0, LOCKED: 0, PENDING: 0, REJECTED: 0 };
  users.forEach((u) => (counts[userStatus(u)] += 1));
  return counts;
}

export function validateLockReason(reason: string): string | null {
  const v = reason.trim();
  if (v.length < 5) return 'Nhập lý do khóa (ít nhất 5 ký tự) — người dùng sẽ thấy lý do này.';
  if (v.length > 500) return 'Lý do tối đa 500 ký tự.';
  return null;
}

/** Không cho admin tự khóa/xóa chính mình (backend cũng chặn). */
export function canModerate(target: Pick<AdminUser, 'id'>, adminId: string | undefined): boolean {
  return !!adminId && target.id !== adminId;
}

// ---------- AI ----------

/** Mã tính năng ai-service ghi vào ai_usage_logs. */
export const AI_FEATURE_LABEL: Record<string, string> = {
  TUTOR: 'AI Tutor',
  SEARCH: 'Tìm kiếm ngữ nghĩa',
  GEN_SUMMARY: 'Tóm tắt bài học',
  GEN_NOTES: 'Ghi chú AI',
  GEN_FLASHCARDS: 'Bộ thẻ ghi nhớ',
  GEN_QUIZ: 'Sinh đề kiểm tra',
  GEN_PRACTICE: 'Câu hỏi luyện tập',
};

export function featureLabel(feature: string): string {
  return AI_FEATURE_LABEL[feature] ?? feature.charAt(0) + feature.slice(1).toLowerCase().replace(/_/g, ' ');
}

/** Gộp số lượt gọi theo ngày (cộng mọi tính năng) để vẽ biểu đồ đường. */
export function callsPerDay(daily: AiStats['daily']): { day: string; calls: number; errors: number }[] {
  const map = new Map<string, { calls: number; errors: number }>();
  daily.forEach((row) => {
    const current = map.get(row.day) ?? { calls: 0, errors: 0 };
    map.set(row.day, { calls: current.calls + Number(row.calls), errors: current.errors + Number(row.errors) });
  });
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v }));
}

/** 1 234 567 → "1,2 tr", 12 345 → "12,3 N". */
export function compactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.', ',')} tr`;
  if (value >= 10_000) return `${(value / 1000).toFixed(1).replace('.', ',')} N`;
  return value.toLocaleString('vi-VN');
}

export function percent(rate: number | null | undefined): string {
  return rate == null ? '—' : `${Math.round(rate * 1000) / 10}%`.replace('.', ',');
}

export function validateLimits(limits: { tutor: string; generate: string }): { values: AiLimits | null; errors: Record<'tutor' | 'generate', string | null> } {
  const parse = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN);
  const tutor = parse(limits.tutor);
  const generate = parse(limits.generate);
  const errors = {
    tutor: !Number.isInteger(tutor) || tutor < 1 || tutor > 1000 ? 'Từ 1 đến 1000 câu/ngày.' : null,
    generate: !Number.isInteger(generate) || generate < 1 || generate > 200 ? 'Từ 1 đến 200 lượt/ngày.' : null,
  };
  return { values: errors.tutor || errors.generate ? null : { tutor_daily_limit: tutor, generate_daily_limit: generate }, errors };
}

// ---------- Sức khỏe dịch vụ ----------

/** "http://10.0.2.2:5003/api/analytics" → "http://10.0.2.2:5003". */
export function serviceOrigin(url: string): string {
  const match = /^(https?:\/\/[^/]+)/i.exec(url.trim());
  return match ? match[1] : url;
}

/** Diễn giải phản hồi /health của từng dịch vụ (định dạng khác nhau). */
export function interpretHealth(body: unknown): { ok: boolean; status: string; detail?: string } {
  const data = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const raw = String(data.status ?? (data.success === true ? 'ok' : 'unknown')).toLowerCase();
  const ok = ['ok', 'healthy', 'up'].includes(raw);
  const parts = ['database', 'qdrant', 'redis', 'model'].filter((k) => typeof data[k] === 'string' && data[k] !== 'ok').map((k) => `${k}: ${String(data[k])}`);
  return { ok, status: ok ? 'Hoạt động' : raw === 'degraded' ? 'Suy giảm' : 'Không rõ', detail: parts.length ? parts.join(' · ') : undefined };
}
