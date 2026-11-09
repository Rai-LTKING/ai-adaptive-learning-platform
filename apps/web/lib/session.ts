/**
 * Phiên đăng nhập của web: gắn access token vào mọi request tới 4 service, tự đổi refresh token một lần khi access
 * token hết hạn (nhiều request cùng lúc chỉ gọi /auth/refresh một lần), và báo hết phiên khi refresh thất bại hoặc
 * phiên bị thu hồi (đặt lại mật khẩu, khóa tài khoản).
 */

export const GATEWAY_BASE_URL = (process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:8080').replace(/\/+$/, '');
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || `${GATEWAY_BASE_URL}/api`).replace(/\/+$/, '');

const ACCESS_KEY = 'lms_token';
const REFRESH_KEY = 'lms_refresh';

// lms-api, collab, analytics và ai-service trả đúng chuỗi này khi token sai/hết hạn.
export const SESSION_EXPIRED_MESSAGE = 'Token không hợp lệ hoặc đã hết hạn.';

const isBrowser = () => typeof window !== 'undefined';

export function getAccessToken(): string | null {
  return isBrowser() ? localStorage.getItem(ACCESS_KEY) : null;
}

export function storeTokens(accessToken: string, refreshToken?: string | null) {
  if (!isBrowser()) return;
  localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens() {
  if (!isBrowser()) return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

/** Lỗi do token (hết hạn, sai, bị thu hồi) — không phải lỗi nghiệp vụ 403 như thiếu quyền. */
export function isTokenError(status: number, data: { message?: unknown; code?: unknown } | null | undefined): boolean {
  if (status === 401 && data?.code === 'SESSION_REVOKED') return true;
  return (status === 401 || status === 403) && data?.message === SESSION_EXPIRED_MESSAGE;
}

/** Gộp các lời gọi đồng thời vào một lần chạy. */
export function singleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    if (!inFlight) {
      inFlight = run().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}

function notifySessionExpired() {
  clearTokens();
  if (isBrowser()) window.dispatchEvent(new CustomEvent('lms:session_expired'));
}

/** Đổi refresh token lấy cặp token mới; trả access token mới hoặc null (đã báo hết phiên). */
export const refreshAccessToken = singleFlight(async (): Promise<string | null> => {
  const refreshToken = isBrowser() ? localStorage.getItem(REFRESH_KEY) : null;
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.data?.accessToken) {
      if (res.status === 403 && data?.code === 'ACCOUNT_LOCKED' && isBrowser()) {
        clearTokens();
        window.dispatchEvent(new CustomEvent('lms:account_locked', { detail: { reason: data.lock_reason || data.message } }));
        return null;
      }
      notifySessionExpired();
      return null;
    }
    storeTokens(data.data.accessToken, data.data.refreshToken);
    return data.data.accessToken as string;
  } catch {
    // Mất mạng: giữ nguyên phiên, request sau sẽ thử lại.
    return null;
  }
});

function withAuth(init: RequestInit, token: string | null): RequestInit {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  else headers.delete('Authorization');
  return { ...init, headers };
}

/**
 * fetch có gắn token. Khi gặp lỗi token thì đổi refresh token (một lần cho cả trang) rồi gửi lại đúng một lần;
 * vẫn lỗi thì báo hết phiên. Trả Response gốc để mỗi helper tự đọc JSON/blob.
 */
export async function authorizedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getAccessToken();
  const first = await fetch(url, withAuth(init, token));
  if (!token || (first.status !== 401 && first.status !== 403)) return first;

  const body = await first.clone().json().catch(() => null);
  if (!isTokenError(first.status, body)) return first;

  const renewed = await refreshAccessToken();
  if (!renewed) {
    if (getAccessToken() === token) notifySessionExpired();
    return first;
  }
  return fetch(url, withAuth(init, renewed));
}
