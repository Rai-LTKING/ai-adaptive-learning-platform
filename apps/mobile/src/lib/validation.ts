/** Kiểm tra dữ liệu nhập phía client — khớp quy tắc của lms-api để báo lỗi sớm. */

export interface PasswordRule {
  id: 'length' | 'upper' | 'lower' | 'digit' | 'special';
  label: string;
  ok: boolean;
}

const SPECIAL = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/;

export function passwordRules(password: string): PasswordRule[] {
  return [
    { id: 'length', label: 'Ít nhất 8 ký tự', ok: password.length >= 8 },
    { id: 'upper', label: 'Có chữ hoa (A–Z)', ok: /[A-Z]/.test(password) },
    { id: 'lower', label: 'Có chữ thường (a–z)', ok: /[a-z]/.test(password) },
    { id: 'digit', label: 'Có chữ số (0–9)', ok: /\d/.test(password) },
    { id: 'special', label: 'Có ký tự đặc biệt (!@#…)', ok: SPECIAL.test(password) },
  ];
}

export function isStrongPassword(password: string): boolean {
  return passwordRules(password).every((rule) => rule.ok);
}

/** 0..4 để vẽ thanh độ mạnh. */
export function passwordStrength(password: string): number {
  if (!password) return 0;
  const passed = passwordRules(password).filter((rule) => rule.ok).length;
  return Math.max(1, Math.min(4, passed - 1));
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export type IdentifierKind = 'EMAIL' | 'STUDENT_CODE' | 'INSTRUCTOR_CODE' | 'UNKNOWN';

/** Đoán loại định danh để hiển thị gợi ý (backend tự nhận diện khi đăng nhập). */
export function identifierKind(value: string): IdentifierKind {
  const v = value.trim();
  if (!v) return 'UNKNOWN';
  if (v.includes('@')) return 'EMAIL';
  if (/^\d{6,10}$/.test(v)) return 'STUDENT_CODE';
  if (/^gv\w+$/i.test(v)) return 'INSTRUCTOR_CODE';
  return 'UNKNOWN';
}

export function validateIdentifier(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Nhập email, mã sinh viên hoặc mã giảng viên.';
  if (v.includes('@') && !isEmail(v)) return 'Email chưa đúng định dạng, ví dụ: ten@iuh.edu.vn.';
  return null;
}

export function validateFullName(value: string): string | null {
  return value.trim().length >= 2 ? null : 'Họ tên cần ít nhất 2 ký tự.';
}

export function validateOtp(value: string): string | null {
  return /^\d{6}$/.test(value) ? null : 'Mã gồm 6 chữ số trong email.';
}

/** Đếm ngược "mm:ss". */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
