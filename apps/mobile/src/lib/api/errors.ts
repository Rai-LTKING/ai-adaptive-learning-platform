export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Thông điệp backend dùng khi access token hết hạn/không hợp lệ (403, không phải 401). */
export const SESSION_EXPIRED_MESSAGE = 'Token không hợp lệ hoặc đã hết hạn.';
export const MISSING_TOKEN_MESSAGE = 'Không có token xác thực. Vui lòng đăng nhập.';
/** Tài khoản đã bị xóa / vô hiệu hóa (mọi service trả 401 với đúng câu này). */
export const ACCOUNT_DISABLED_MESSAGE = 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.';

export type AuthFailure = 'EXPIRED' | 'LOCKED' | 'DISABLED' | null;

/**
 * Phân loại lỗi xác thực từ mọi service:
 * - lms-api/analytics trả `code: ACCOUNT_LOCKED`; ai-service/collab chỉ có message → nhận theo nội dung.
 * - Hết hạn phiên: 403 kèm đúng thông điệp ở trên, hoặc 401 thiếu token.
 * - Tài khoản bị xóa / vô hiệu hóa: 401 kèm ACCOUNT_DISABLED_MESSAGE → đăng xuất, không thử làm mới token.
 */
export function classifyAuthFailure(status: number, body: { code?: unknown; message?: unknown } | null | undefined): AuthFailure {
  const code = typeof body?.code === 'string' ? body.code : '';
  const message = typeof body?.message === 'string' ? body.message : '';
  if (status === 401 && message === ACCOUNT_DISABLED_MESSAGE) return 'DISABLED';
  // Phiên bị thu hồi (đặt lại mật khẩu…): thử refresh; refresh cũng bị từ chối thì kết thúc phiên.
  if (status === 401 && code === 'SESSION_REVOKED') return 'EXPIRED';
  if (status === 403 && (code === 'ACCOUNT_LOCKED' || /bị khóa|account( is)? locked|not found or locked/i.test(message))) return 'LOCKED';
  if ((status === 403 || status === 401) && (message === SESSION_EXPIRED_MESSAGE || message === MISSING_TOKEN_MESSAGE || /invalid or expired token/i.test(message))) return 'EXPIRED';
  return null;
}

/** Lấy lý do khóa tài khoản để hiển thị (lms-api gửi `lock_reason`). */
export function lockReasonOf(body: { lock_reason?: unknown; message?: unknown } | null | undefined): string {
  if (typeof body?.lock_reason === 'string' && body.lock_reason.trim()) return body.lock_reason.trim();
  return 'Tài khoản đã bị Quản trị viên tạm khóa. Vui lòng liên hệ phòng đào tạo để được hỗ trợ.';
}

/**
 * Câu báo lỗi đọc được từ mọi kiểu phản hồi: `{ message }` (Node, ai-service), `{ detail: "..." }` hoặc
 * `{ detail: [{ msg }] }` (422 mặc định của FastAPI).
 */
export function payloadMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as { message?: unknown; detail?: unknown };
  if (typeof p.message === 'string' && p.message.trim()) return p.message;
  if (typeof p.detail === 'string' && p.detail.trim()) return p.detail;
  if (Array.isArray(p.detail) && p.detail.length) {
    const first = p.detail[0] as { msg?: unknown; loc?: unknown };
    if (typeof first?.msg === 'string') {
      const field = Array.isArray(first.loc) ? first.loc.filter((part) => part !== 'body' && part !== 'query').pop() : null;
      return field ? `Dữ liệu không hợp lệ (${String(field)}): ${first.msg}` : `Dữ liệu không hợp lệ: ${first.msg}`;
    }
  }
  return null;
}

/** Thông điệp thân thiện cho người dùng: không đổ lỗi, luôn gợi ý cách xử lý. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return error.message && error.message.includes('Không kết nối')
        ? `${error.message} — Kiểm tra mạng rồi thử lại.`
        : 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
    }
    if (error.status === 503) return error.message || 'Dịch vụ đang tạm bận. Vui lòng thử lại sau ít phút.';
    if (error.status >= 500) return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.';
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Đã có lỗi xảy ra. Vui lòng thử lại.';
}
