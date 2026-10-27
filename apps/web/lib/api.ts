export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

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
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({ success: false, message: 'Phản hồi máy chủ không hợp lệ.' }));
  if (!res.ok) {
    if (res.status === 403 && data.code === 'ACCOUNT_LOCKED') {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('lms_token');
        localStorage.removeItem('lms_refresh');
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

// Both lms-api and collab-service's auth middleware return this exact message for an
// expired/invalid (but present) token — a missing token is a separate 401 with different
// wording, and business-logic 403s (e.g. role checks) have their own distinct messages, so
// matching on this string precisely avoids treating an unrelated 403 as a session expiry.
const SESSION_EXPIRED_MESSAGE = 'Token không hợp lệ hoặc đã hết hạn.';

function dispatchIfSessionExpired(status: number, data: any) {
  if (status === 403 && data?.message === SESSION_EXPIRED_MESSAGE && typeof window !== 'undefined') {
    localStorage.removeItem('lms_token');
    localStorage.removeItem('lms_refresh');
    window.dispatchEvent(new CustomEvent('lms:session_expired'));
  }
}

export async function uploadFileApi(
  file: File,
  options?: { folder?: string; type?: 'image' | 'video' | 'auto' }
) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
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

  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.message || 'Tải tệp lên thất bại. Vui lòng thử lại.');
  }

  return data.data;
}

export async function parseQuizFileApi(file: File) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
  const formData = new FormData();
  formData.append('file', file);

  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}/quizzes/parse-file`, {
    method: 'POST',
    headers,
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
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
  const formData = new FormData();
  formData.append('file', file);
  Object.entries(metadata).forEach(([key, value]) => {
    if (value) formData.append(key, value);
  });
  const response = await fetch(`${API_BASE_URL}/quiz-templates/import-xml`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.message || 'Không thể đưa XML vào ngân hàng đề.');
  return data;
}

export async function downloadQuizXmlApi(quizId: string, kind: 'blueprint' | 'package') {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
  const response = await fetch(`${API_BASE_URL}/quizzes/${quizId}/export/${kind}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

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
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
  const query = new URLSearchParams({ url: fileUrl, filename });
  const response = await fetch(`${API_BASE_URL}/upload/download?${query}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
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

export const COLLAB_BASE_URL = process.env.NEXT_PUBLIC_COLLAB_URL || 'http://localhost:5002';

export async function fetchCollabApi(endpoint: string, options: RequestInit = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${COLLAB_BASE_URL}${endpoint}`, {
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

