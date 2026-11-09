import { config, collabApiUrl } from '@/lib/config';
import { useAuth } from '@/stores/auth';
import { updateBiometricRefreshToken } from '@/lib/biometric';
import { ApiError, classifyAuthFailure, lockReasonOf, payloadMessage } from './errors';

type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  /** Gửi kèm Bearer token (mặc định có). */
  auth?: boolean;
  /** Token tạm thời (luồng đăng nhập lần đầu). */
  token?: string;
  signal?: AbortSignal;
}

export function buildUrl(base: string, path: string, query?: Query): string {
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return params.length ? `${url}${url.includes('?') ? '&' : '?'}${params.join('&')}` : url;
}

/** Bóc envelope `{ success, data }` của backend. */
export function unwrapEnvelope<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'success' in payload && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

/** Kết thúc phiên theo loại lỗi xác thực (dùng chung cho REST và luồng SSE của AI Tutor). */
export async function endSessionFor(failure: 'EXPIRED' | 'LOCKED' | 'DISABLED', payload: unknown): Promise<void> {
  const auth = useAuth.getState();
  if (failure === 'LOCKED') return auth.endSession({ kind: 'LOCKED', reason: lockReasonOf(payload as { lock_reason?: unknown }) });
  if (failure === 'DISABLED') return auth.endSession({ kind: 'DISABLED' });
  return auth.endSession({ kind: 'EXPIRED' });
}

let refreshing: Promise<boolean> | null = null;

/** Làm mới access token đúng một lần cho mọi request đang chờ. */
export function refreshAccessToken(): Promise<boolean> {
  if (refreshing) return refreshing;
  const { refreshToken } = useAuth.getState();
  if (!refreshToken) return Promise.resolve(false);
  refreshing = fetch(`${config.apiUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refreshToken }),
  })
    .then(async (res) => {
      if (!res.ok) return false;
      const data = unwrapEnvelope<{ accessToken?: string; refreshToken?: string }>(await res.json());
      if (!data?.accessToken) return false;
      // lms-api xoay vòng refresh token: lưu token mới (và cập nhật bản dùng cho đăng nhập sinh trắc học).
      await useAuth.getState().setTokens(data.accessToken, data.refreshToken);
      if (data.refreshToken) void updateBiometricRefreshToken(data.refreshToken);
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function request<T>(base: string, path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const { method = 'GET', body, query, auth = true, token, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const bearer = token ?? (auth ? useAuth.getState().accessToken : null);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  let res: Response;
  const fullUrl = buildUrl(base, path, query);
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log("[API Request] " + method + " " + fullUrl);
  }
  try {
    res = await fetch(fullUrl, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    const msg = (error as Error)?.message || "Network request failed";
    console.error("[API Network Error] " + method + " " + fullUrl + " ->", error);
    throw new ApiError("Không kết nối được máy chủ (" + method + " " + fullUrl + "): " + msg, 0, "NETWORK", {
      url: fullUrl,
      method,
      error: msg,
    });
  }
  const text = await res.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text };
  }

  if (!res.ok) {
    const failure = auth && !token ? classifyAuthFailure(res.status, payload) : null;
    if (failure === 'EXPIRED' && !retried && (await refreshAccessToken())) {
      return request<T>(base, path, options, true);
    }
    if (failure) await endSessionFor(failure, payload);
    throw new ApiError(payloadMessage(payload) ?? `Yêu cầu thất bại (${res.status}).`, res.status, payload?.code, payload);
  }
  return unwrapEnvelope<T>(payload);
}

function client(base: string) {
  return {
    get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(base, path, { ...options, method: 'GET' }),
    post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(base, path, { ...options, method: 'POST', body }),
    put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(base, path, { ...options, method: 'PUT', body }),
    patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(base, path, { ...options, method: 'PATCH', body }),
    del: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(base, path, { ...options, method: 'DELETE', body }),
  };
}

export const lmsApi = client(config.apiUrl);
export const collabApi = client(collabApiUrl);
export const analyticsApi = client(config.analyticsUrl);
export const aiApi = client(config.aiUrl);

function fileForm(file: { uri: string; name: string; mimeType?: string | null }, folder?: string): FormData {
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as unknown as Blob);
  if (folder) form.append('folder', folder);
  return form;
}

/** Tải tệp lên lms-api (multipart, trường `file`) → Cloudinary. */
export function uploadToLms(file: { uri: string; name: string; mimeType?: string | null }, folder?: string) {
  return lmsApi.post<{ secure_url?: string; url?: string }>('/upload', fileForm(file, folder));
}

/** Tải ảnh (ảnh đại diện, ảnh bìa) lên `/upload/image` → Cloudinary. */
export function uploadImageToLms(file: { uri: string; name: string; mimeType?: string | null }, folder: string) {
  return lmsApi.post<{ secure_url?: string; url?: string }>('/upload/image', fileForm(file, folder));
}

/** Tải tệp đính kèm chat lên collab-service (qua API Gateway `/api/collab/upload`). */
export function uploadToCollab(file: { uri: string; name: string; mimeType?: string | null }) {
  return collabApi.post<{ url: string; fileName: string; fileSize: number; mimeType: string }>('/collab/upload', fileForm(file));
}
