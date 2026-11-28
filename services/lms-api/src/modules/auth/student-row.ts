/**
 * Kiểm tra một dòng sinh viên (tạo đơn lẻ hoặc import hàng loạt) trước khi ghi DB.
 * Mã sinh viên là 8 chữ số (VD 22692271, mã tự cấp 26xxxxxx); họ tên phải có chữ cái;
 * email nếu có phải đúng dạng. Lý do lỗi trả về bằng tiếng Việt để hiện thẳng cho admin.
 */
export const STUDENT_CODE_PATTERN = /^\d{8}$/;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LETTER_PATTERN = /\p{L}/u;

export type StudentRowResult =
  | { ok: true; studentCode: string; fullName: string; email: string | null }
  | { ok: false; reason: string };

export function studentCodeError(code: string): string | null {
  return STUDENT_CODE_PATTERN.test(code) ? null : `Mã sinh viên "${code}" không hợp lệ (cần đúng 8 chữ số).`;
}

export function validateStudentRow(item: {
  student_code?: unknown;
  full_name?: unknown;
  email?: unknown;
}): StudentRowResult {
  const studentCode = item.student_code == null ? '' : String(item.student_code).trim();
  const fullName = item.full_name == null ? '' : String(item.full_name).trim().replace(/\s+/g, ' ');
  const rawEmail = item.email == null ? '' : String(item.email).trim().toLowerCase();

  if (!studentCode) return { ok: false, reason: 'Thiếu mã sinh viên.' };
  const codeError = studentCodeError(studentCode);
  if (codeError) return { ok: false, reason: codeError };

  if (!fullName) return { ok: false, reason: 'Thiếu họ tên.' };
  if (fullName.length < 2 || fullName.length > 100 || !LETTER_PATTERN.test(fullName)) {
    return { ok: false, reason: `Họ tên "${fullName}" không hợp lệ.` };
  }

  if (rawEmail && !EMAIL_PATTERN.test(rawEmail)) {
    return { ok: false, reason: `Email "${rawEmail}" không hợp lệ.` };
  }

  return { ok: true, studentCode, fullName, email: rawEmail || null };
}
