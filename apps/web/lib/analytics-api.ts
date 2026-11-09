import { ApiError } from './api';
import { GATEWAY_BASE_URL, authorizedFetch, clearTokens, isTokenError } from './session';

export const ANALYTICS_BASE_URL = (process.env.NEXT_PUBLIC_ANALYTICS_URL || `${GATEWAY_BASE_URL}/api`).replace(/\/+$/, '');

/** Gọi analytics-service với cùng token và cách xử lý hết phiên như fetchApi của lms-api. */
export async function fetchAnalytics<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) };

  let res: Response;
  try {
    res = await authorizedFetch(`${ANALYTICS_BASE_URL}/analytics${endpoint}`, { ...options, headers });
  } catch {
    throw new ApiError('Không kết nối được dịch vụ phân tích học tập. Vui lòng thử lại sau.', 503, 'ANALYTICS_UNAVAILABLE');
  }
  const data = await res.json().catch(() => ({ success: false, message: 'Phản hồi dịch vụ phân tích không hợp lệ.' }));
  if (!res.ok) {
    if (isTokenError(res.status, data) && typeof window !== 'undefined') {
      clearTokens();
      window.dispatchEvent(new CustomEvent('lms:session_expired'));
    }
    throw new ApiError(data.message || 'Đã có lỗi xảy ra', res.status, data.code || 'API_ERROR');
  }
  return data.data as T;
}
