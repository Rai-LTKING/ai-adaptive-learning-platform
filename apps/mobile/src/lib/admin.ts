/** Logic thuần khu vực quản trị: lọc người dùng, trạng thái tài khoản, thống kê AI, sức khỏe dịch vụ. */
import { ACCOUNT_STATUS_META, type Tone } from '@khoaluanlms/ui-semantics';
import type { Role } from '@/types/auth';
import type { AdminUser, AiLimits, AiStats } from '@/types/admin';
import { matchesSearch } from '@/lib/search';

export type UserStatus = 'ACTIVE' | 'LOCKED' | 'PENDING' | 'REJECTED';

export const USER_STATUS_META: Record<UserStatus, { label: string; tone: Tone }> = {
  ACTIVE: ACCOUNT_STATUS_META.ACTIVE,
  LOCKED: ACCOUNT_STATUS_META.LOCKED,
  PENDING: ACCOUNT_STATUS_META.PENDING,
  REJECTED: ACCOUNT_STATUS_META.REJECTED,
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
  const needle = filters.q?.trim() ?? '';
  return users.filter(
    (u) =>
      (!filters.role || filters.role === 'ALL' || u.role === filters.role) &&
      (!filters.status || filters.status === 'ALL' || userStatus(u) === filters.status) &&
      (!needle || [u.full_name, u.email, u.student_code, u.instructor_code].some((v) => !!v && matchesSearch([v], needle))),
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

// ---------- Nhập danh sách sinh viên ----------

export interface ImportStudentRow {
  student_code: string;
  full_name: string;
  email?: string;
  class_name?: string;
  major?: string;
}

/** Bỏ dấu, viết thường để so tên cột: "Họ_Và_Tên" → "ho_va_ten". */
function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/** Tách 1 dòng CSV, hỗ trợ ô có dấu ngoặc kép chứa dấu phẩy. */
export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else quoted = !quoted;
    } else if ((ch === ',' || ch === ';' || ch === '\t') && !quoted) {
      cells.push(current.trim());
      current = '';
    } else current += ch;
  }
  cells.push(current.trim());
  return cells;
}

const HEADER_KEYS: Record<keyof ImportStudentRow, string[]> = {
  student_code: ['mssv', 'ma_sv', 'ma_sinh_vien', 'student_code', 'studentid', 'student_id', 'code'],
  full_name: ['ho_va_ten', 'ho_ten', 'full_name', 'fullname', 'name', 'ten'],
  email: ['email', 'gmail', 'e_mail'],
  class_name: ['lop', 'lop_sinh_hoat', 'class', 'class_name'],
  major: ['chuyen_nganh', 'nganh', 'major'],
};

/**
 * Đọc danh sách sinh viên giống trang Admin web: mỗi dòng "MSSV, Họ tên, Email" hoặc file CSV có dòng tiêu đề
 * (MSSV, Ho_Va_Ten, Email, Lop_Sinh_Hoat, Chuyen_Nganh…). Trả về các dòng hợp lệ và các dòng bị bỏ qua.
 */
export function parseStudentImport(text: string): { rows: ImportStudentRow[]; skipped: { line: number; reason: string }[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim());
  const rows: ImportStudentRow[] = [];
  const skipped: { line: number; reason: string }[] = [];
  let columns: Partial<Record<keyof ImportStudentRow, number>> | null = null;

  lines.forEach((line, index) => {
    if (!line) return;
    const cells = splitCsvLine(line);
    if (columns === null && rows.length === 0 && skipped.length === 0) {
      const headers = cells.map(normalizeHeader);
      const found: Partial<Record<keyof ImportStudentRow, number>> = {};
      (Object.keys(HEADER_KEYS) as (keyof ImportStudentRow)[]).forEach((key) => {
        const at = headers.findIndex((h) => HEADER_KEYS[key].includes(h));
        if (at >= 0) found[key] = at;
      });
      if (found.student_code !== undefined) {
        columns = found;
        return;
      }
    }
    const pick = (key: keyof ImportStudentRow, fallback: number) => (cells[columns ? (columns[key] ?? -1) : fallback] ?? '').trim();
    const code = pick('student_code', 0);
    const name = pick('full_name', 1);
    if (!/^[A-Za-z0-9]{4,20}$/.test(code)) {
      skipped.push({ line: index + 1, reason: 'MSSV không hợp lệ' });
      return;
    }
    if (name.length < 2) {
      skipped.push({ line: index + 1, reason: 'Thiếu họ tên' });
      return;
    }
    const email = pick('email', 2);
    const row: ImportStudentRow = { student_code: code, full_name: name };
    if (email) row.email = email.toLowerCase();
    const className = columns ? pick('class_name', -1) : '';
    const major = columns ? pick('major', -1) : '';
    if (className) row.class_name = className;
    if (major) row.major = major;
    rows.push(row);
  });

  const seen = new Set<string>();
  const unique = rows.filter((r) => (seen.has(r.student_code) ? false : (seen.add(r.student_code), true)));
  return { rows: unique, skipped };
}

export function validateNewStudent(input: { student_code: string; full_name: string; email: string }): Record<'student_code' | 'full_name' | 'email', string | null> {
  return {
    student_code: input.student_code.trim() && !/^[A-Za-z0-9]{4,20}$/.test(input.student_code.trim()) ? 'MSSV gồm 4–20 chữ/số (để trống để hệ thống tự cấp).' : null,
    full_name: input.full_name.trim().length < 2 ? 'Nhập họ và tên (ít nhất 2 ký tự).' : null,
    email: input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email.trim()) ? 'Email chưa đúng định dạng.' : null,
  };
}
