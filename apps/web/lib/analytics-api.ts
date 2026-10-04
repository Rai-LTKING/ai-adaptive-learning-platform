import { ApiError } from './api';

export const ANALYTICS_BASE_URL = process.env.NEXT_PUBLIC_ANALYTICS_URL || 'http://localhost:5003/api';

const SESSION_EXPIRED_MESSAGE = 'Token không hợp lệ hoặc đã hết hạn.';

/** Gọi analytics-service với cùng token và cách xử lý hết phiên như fetchApi của lms-api. */
export async function fetchAnalytics<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${ANALYTICS_BASE_URL}/analytics${endpoint}`, { ...options, headers });
  } catch {
    throw new ApiError('Không kết nối được dịch vụ phân tích học tập. Vui lòng thử lại sau.', 503, 'ANALYTICS_UNAVAILABLE');
  }
  const data = await res.json().catch(() => ({ success: false, message: 'Phản hồi dịch vụ phân tích không hợp lệ.' }));
  if (!res.ok) {
    if (res.status === 403 && data?.message === SESSION_EXPIRED_MESSAGE && typeof window !== 'undefined') {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_refresh');
      window.dispatchEvent(new CustomEvent('lms:session_expired'));
    }
    throw new ApiError(data.message || 'Đã có lỗi xảy ra', res.status, data.code || 'API_ERROR');
  }
  return data.data as T;
}
