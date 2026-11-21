import { ApiError } from './api';
import { normalizeAiBaseUrl } from './ai-admin';
import { GATEWAY_BASE_URL, authorizedFetch, clearTokens, getAccessToken, isTokenError } from './session';

export { normalizeAiBaseUrl };

export const DEFAULT_AI_BASE_URL = (process.env.NEXT_PUBLIC_AI_URL || `${GATEWAY_BASE_URL}/api/ai`).replace(/\/+$/, '');
/** Giữ tương thích ngược cho các module import hằng số AI_BASE_URL; thực tế gọi hàm getAiBaseUrl() để nhận URL động. */
export const AI_BASE_URL = DEFAULT_AI_BASE_URL;

export const CUSTOM_AI_URL_STORAGE_KEY = 'lms_custom_ai_url';

/** Lấy URL tùy chỉnh đang lưu trên trình duyệt (chuỗi rỗng nếu đang dùng mặc định). */
export function getCustomAiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return normalizeAiBaseUrl(window.localStorage.getItem(CUSTOM_AI_URL_STORAGE_KEY));
  } catch {
    return '';
  }
}

/** Lấy URL gốc của ai-service đang có hiệu lực (ưu tiên URL tùy chỉnh trên giao diện, dự phòng DEFAULT_AI_BASE_URL). */
export function getAiBaseUrl(): string {
  return getCustomAiBaseUrl() || DEFAULT_AI_BASE_URL;
}

/** Lưu hoặc xóa URL máy chủ ai-service tùy chỉnh trên trình duyệt (và đồng bộ sang API Gateway nếu có). */
export function setCustomAiBaseUrl(url: string | null | undefined): string {
  if (typeof window === 'undefined') return DEFAULT_AI_BASE_URL;
  const normalized = normalizeAiBaseUrl(url);
  try {
    if (normalized && normalized !== DEFAULT_AI_BASE_URL) {
      window.localStorage.setItem(CUSTOM_AI_URL_STORAGE_KEY, normalized);
      void authorizedFetch(`${GATEWAY_BASE_URL}/api/gateway/upstreams/ai`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ url: normalized }),
      }).catch(() => {});
    } else {
      window.localStorage.removeItem(CUSTOM_AI_URL_STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent('lms:ai_url_changed', { detail: { url: normalized || DEFAULT_AI_BASE_URL } }));
  } catch {
    /* ignore storage errors */
  }
  return getAiBaseUrl();
}

export interface AiHealthProbeResult {
  ok: boolean;
  latencyMs: number;
  baseUrl: string;
  data?: Record<string, any>;
  error?: string;
}

/** Kiểm tra kết nối trực tiếp tới `/api/ai/health` của một máy chủ AI bất kỳ. */
export async function probeAiServerHealth(candidateUrl?: string): Promise<AiHealthProbeResult> {
  const baseUrl = normalizeAiBaseUrl(candidateUrl) || getAiBaseUrl();
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    const data = await res.json().catch(() => ({}));
    const ok = res.ok && (data?.status === 'ok' || data?.status === 'degraded' || data?.service === 'ai-service');
    return {
      ok,
      latencyMs,
      baseUrl,
      data,
      error: ok ? undefined : data?.message || `Máy chủ phản hồi mã ${res.status}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      baseUrl,
      error: err?.name === 'AbortError' ? 'Quá thời gian chờ (6 giây).' : err?.message || 'Không kết nối được tới máy chủ AI.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function authHeaders(extra?: HeadersInit): Record<string, string> {
  const token = getAccessToken();
  return { 'Content-Type': 'application/json', ...(extra as Record<string, string>), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function handleSessionExpiry(status: number, message?: string, code?: string) {
  if (isTokenError(status, { message, code }) && typeof window !== 'undefined') {
    clearTokens();
    window.dispatchEvent(new CustomEvent('lms:session_expired'));
  }
}

/** Gọi ai-service (cùng token và cách xử lý hết phiên như fetchApi). Trả về trường `data`. */
export async function fetchAi<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  const baseUrl = getAiBaseUrl();
  try {
    res = await authorizedFetch(`${baseUrl}${endpoint}`, { ...options, headers: authHeaders(options.headers) });
  } catch {
    throw new ApiError('Không kết nối được dịch vụ AI. Vui lòng kiểm tra địa chỉ AI Server hoặc thử lại sau.', 503, 'AI_UNAVAILABLE');
  }
  const body = await res.json().catch(() => ({ success: false, message: 'Phản hồi dịch vụ AI không hợp lệ.' }));
  if (!res.ok) {
    handleSessionExpiry(res.status, body?.message, body?.code);
    throw new ApiError(body.message || 'Đã có lỗi xảy ra', res.status, body.code || 'API_ERROR');
  }
  return body.data as T;
}

export { highlightSegments, materialHref, type SearchResult } from './ai-format';
