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

export type AuthFailure = 'EXPIRED' | 'LOCKED' | null;

/**
 * Phân loại lỗi xác thực từ mọi service:
 * - lms-api/analytics trả `code: ACCOUNT_LOCKED`; ai-service/collab chỉ có message → nhận theo nội dung.
 * - Hết hạn phiên: 403 kèm đúng thông điệp ở trên, hoặc 401 thiếu token.
 */
export function classifyAuthFailure(status: number, body: { code?: unknown; message?: unknown } | null | undefined): AuthFailure {
  const code = typeof body?.code === 'string' ? body.code : '';
  const message = typeof body?.message === 'string' ? body.message : '';
  if (status === 403 && (code === 'ACCOUNT_LOCKED' || /bị khóa|account( is)? locked|not found or locked/i.test(message))) return 'LOCKED';
  if ((status === 403 || status === 401) && (message === SESSION_EXPIRED_MESSAGE || message === MISSING_TOKEN_MESSAGE || /invalid or expired token/i.test(message))) return 'EXPIRED';
  return null;
}

/** Lấy lý do khóa tài khoản để hiển thị (lms-api gửi `lock_reason`). */
export function lockReasonOf(body: { lock_reason?: unknown; message?: unknown } | null | undefined): string {
  if (typeof body?.lock_reason === 'string' && body.lock_reason.trim()) return body.lock_reason.trim();
  return 'Tài khoản đã bị Quản trị viên tạm khóa. Vui lòng liên hệ phòng đào tạo để được hỗ trợ.';
}

/** Thông điệp thân thiện cho người dùng: không đổ lỗi, luôn gợi ý cách xử lý. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
    if (error.status === 503) return error.message || 'Dịch vụ đang tạm bận. Vui lòng thử lại sau ít phút.';
    if (error.status >= 500) return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.';
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Đã có lỗi xảy ra. Vui lòng thử lại.';
}
