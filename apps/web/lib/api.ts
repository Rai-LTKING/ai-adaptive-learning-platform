import { API_BASE_URL, GATEWAY_BASE_URL, authorizedFetch, clearTokens, isTokenError } from './session.ts';

export { API_BASE_URL, GATEWAY_BASE_URL };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    code: string = 'API_ERROR',
    details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function fetchApi(endpoint: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  const res = await authorizedFetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({ success: false, message: 'Phản hồi máy chủ không hợp lệ.' }));
  if (!res.ok) {
    if (res.status === 403 && data.code === 'ACCOUNT_LOCKED') {
      if (typeof window !== 'undefined') {
        clearTokens();
        window.dispatchEvent(
          new CustomEvent('lms:account_locked', {
            detail: { reason: data.lock_reason || data.message },
          })
        );
      }
    } else {
      dispatchIfSessionExpired(res.status, data);
    }
    throw new ApiError(data.message || 'Đã có lỗi xảy ra', res.status, data.code || 'API_ERROR', data.details);
  }

  return data;
}

// authorizedFetch đã thử refresh và báo hết phiên; ở đây chỉ còn trường hợp không có refresh token.
function dispatchIfSessionExpired(status: number, data: any) {
  if (isTokenError(status, data) && typeof window !== 'undefined') {
    clearTokens();
    window.dispatchEvent(new CustomEvent('lms:session_expired'));
  }
}

export async function uploadFileApi(
  file: File,
  options?: { folder?: string; type?: 'image' | 'video' | 'auto' }
) {
  const formData = new FormData();
  formData.append('file', file);
  if (options?.folder) {
    formData.append('folder', options.folder);
  }

  const endpoint =
    options?.type === 'video'
      ? '/upload/video'
      : options?.type === 'image'
      ? '/upload/image'
      : '/upload';

  const res = await authorizedFetch(`${API_BASE_URL}${endpoint}`, {
    method: 'POST',
    body: formData,
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.message || 'Tải tệp lên thất bại. Vui lòng thử lại.');
  }

  return data.data;
}

export async function parseQuizFileApi(file: File) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await authorizedFetch(`${API_BASE_URL}/quizzes/parse-file`, {
    method: 'POST',
    body: formData,
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.message || 'Không thể phân tích tệp trắc nghiệm.');
  }

  return data;
}

export async function uploadQuizTemplateXmlApi(file: File, metadata: {
  title?: string;
  description?: string;
  subject?: string;
  visibility: 'PRIVATE' | 'RESTRICTED' | 'PUBLIC';
}) {
  const formData = new FormData();
  formData.append('file', file);
  Object.entries(metadata).forEach(([key, value]) => {
    if (value) formData.append(key, value);
  });
  const response = await authorizedFetch(`${API_BASE_URL}/quiz-templates/import-xml`, {
    method: 'POST',
    body: formData,
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.message || 'Không thể đưa XML vào ngân hàng đề.');
  return data;
}

export async function downloadQuizXmlApi(quizId: string, kind: 'blueprint' | 'package') {
  const response = await authorizedFetch(`${API_BASE_URL}/quizzes/${quizId}/export/${kind}`);

  if (!response.ok) {
    let message = 'Không thể xuất XML.';
    try {
      const data = await response.json();
      message = data.message || message;
    } catch {
      // The export endpoint may return a non-JSON proxy error.
    }
    throw new Error(message);
  }

  return response.blob();
}

/** Tải tệp đính kèm qua proxy có xác thực rồi lưu với tên gốc (link trần không gửi được token). */
export async function downloadAttachmentApi(fileUrl: string, filename: string) {
  const query = new URLSearchParams({ url: fileUrl, filename });
  const response = await authorizedFetch(`${API_BASE_URL}/upload/download?${query}`);
  if (!response.ok) {
    let message = 'Không tải được tệp.';
    try {
      const data = await response.json();
      message = data.message || message;
    } catch {
      // Proxy có thể trả lỗi không phải JSON.
    }
    throw new ApiError(message, response.status);
  }
  const blob = await response.blob();
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export const COLLAB_BASE_URL = (process.env.NEXT_PUBLIC_COLLAB_URL || GATEWAY_BASE_URL).replace(/\/+$/, '');

export async function fetchCollabApi(endpoint: string, options: RequestInit = {}) {

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  const res = await authorizedFetch(`${COLLAB_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await res.json();
  if (!res.ok) {
    dispatchIfSessionExpired(res.status, data);
    throw new Error(data.message || 'Đã có lỗi xảy ra');
  }

  return data;
}

