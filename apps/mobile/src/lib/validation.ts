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

// ---------- Hồ sơ cá nhân ----------

/** Số điện thoại Việt Nam: 10 số bắt đầu bằng 0 (cho phép khoảng trắng/dấu chấm), hoặc +84. */
export function validatePhone(value: string): string | null {
  const digits = value.replace(/[\s.-]/g, '');
  if (!digits) return null;
  if (/^(0\d{9}|\+84\d{9})$/.test(digits)) return null;
  return 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0 (VD: 0901 234 567).';
}

/** "12/05/2004" → "2004-05-12"; null nếu sai định dạng hoặc ngày không tồn tại. */
export function parseVnDate(value: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** "2004-05-12" (hoặc ISO đầy đủ) → "12/05/2004". */
export function toVnDate(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function validateBirthDate(value: string, now: Date = new Date()): string | null {
  if (!value.trim()) return null;
  const iso = parseVnDate(value);
  if (!iso) return 'Nhập ngày theo dạng ngày/tháng/năm, VD: 12/05/2004.';
  const age = now.getFullYear() - Number(iso.slice(0, 4));
  if (age < 10 || age > 100) return 'Ngày sinh chưa hợp lệ.';
  return null;
}
