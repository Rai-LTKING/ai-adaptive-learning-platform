export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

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

  const data = await res.json();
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
    }
    throw new Error(data.message || 'Đã có lỗi xảy ra');
  }

  return data;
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
    throw new Error(data.message || 'Đã có lỗi xảy ra');
  }

  return data;
}

