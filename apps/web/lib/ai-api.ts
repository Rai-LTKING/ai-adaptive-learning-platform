import { ApiError } from './api';

export const AI_BASE_URL = process.env.NEXT_PUBLIC_AI_URL || 'http://localhost:8000/api/ai';

const SESSION_EXPIRED_MESSAGE = 'Token không hợp lệ hoặc đã hết hạn.';

export function authHeaders(extra?: HeadersInit): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
  return { 'Content-Type': 'application/json', ...(extra as Record<string, string>), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function handleSessionExpiry(status: number, message?: string) {
  if (status === 403 && message === SESSION_EXPIRED_MESSAGE && typeof window !== 'undefined') {
    localStorage.removeItem('lms_token');
    localStorage.removeItem('lms_refresh');
    window.dispatchEvent(new CustomEvent('lms:session_expired'));
  }
}

/** Gọi ai-service (cùng token và cách xử lý hết phiên như fetchApi). Trả về trường `data`. */
export async function fetchAi<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${AI_BASE_URL}${endpoint}`, { ...options, headers: authHeaders(options.headers) });
  } catch {
    throw new ApiError('Không kết nối được dịch vụ AI. Vui lòng thử lại sau.', 503, 'AI_UNAVAILABLE');
  }
  const body = await res.json().catch(() => ({ success: false, message: 'Phản hồi dịch vụ AI không hợp lệ.' }));
  if (!res.ok) {
    handleSessionExpiry(res.status, body?.message);
    throw new ApiError(body.message || 'Đã có lỗi xảy ra', res.status, body.code || 'API_ERROR');
  }
  return body.data as T;
}

export { highlightSegments, materialHref, type SearchResult } from './ai-format';
