/** Mục đích đặc biệt của JWT ký bằng secret access (vd. token thiết lập lần đầu của sinh viên). */
export const FIRST_LOGIN_PURPOSE = 'FIRST_LOGIN_SETUP';

/**
 * Token đăng nhập thật không mang `purpose`. Token có `purpose` (vd. tempToken first-login, hạn 30 phút) chỉ dùng
 * cho đúng luồng của nó — mọi middleware xác thực phải từ chối, nếu không nó thành access token đầy đủ quyền.
 */
export function isAccessPayload(payload: unknown): payload is { id: string } {
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as { id?: unknown; purpose?: unknown };
  return typeof p.id === 'string' && p.purpose === undefined;
}

export function isFirstLoginPayload(payload: unknown): payload is { id: string; student_code?: string } {
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as { id?: unknown; purpose?: unknown };
  return typeof p.id === 'string' && p.purpose === FIRST_LOGIN_PURPOSE;
}

/** Phiên bản phiên trong JWT (`tv`); token cũ không có trường này được coi là phiên bản 0. */
export function tokenVersionOf(payload: unknown): number {
  if (!payload || typeof payload !== 'object') return 0;
  const tv = (payload as { tv?: unknown }).tv;
  return typeof tv === 'number' && Number.isInteger(tv) && tv >= 0 ? tv : 0;
}

/** Bỏ trường nhạy cảm trước khi trả hồ sơ người dùng cho client. */
export function toSafeUser<T extends { password_hash?: unknown }>(user: T): Omit<T, 'password_hash'> {
  const { password_hash: _omit, ...safe } = user;
  return safe;
}
