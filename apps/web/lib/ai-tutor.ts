import { ApiError } from './api';
import { authorizedFetch } from './session';
import { authHeaders, fetchAi, getAiBaseUrl, handleSessionExpiry } from './ai-api';
import { createSseParser, type SseEvent, type TutorConversation, type TutorMessage, type TutorStatus } from './ai-tutor-state';

export * from './ai-tutor-state';

export const tutorApi = {
  status: (courseId: string) => fetchAi<TutorStatus>(`/tutor/status?course_id=${encodeURIComponent(courseId)}`),
  conversations: (courseId: string) => fetchAi<TutorConversation[]>(`/tutor/conversations?course_id=${encodeURIComponent(courseId)}`),
  create: (courseId: string, lessonId?: string | null) =>
    fetchAi<TutorConversation>('/tutor/conversations', { method: 'POST', body: JSON.stringify({ course_id: courseId, lesson_id: lessonId || null }) }),
  get: (conversationId: string) =>
    fetchAi<{ conversation: { id: string; title: string; lesson_id: string | null }; messages: TutorMessage[] }>(`/tutor/conversations/${conversationId}`),
  remove: (conversationId: string) => fetchAi(`/tutor/conversations/${conversationId}`, { method: 'DELETE' }),
  feedback: (messageId: string, value: -1 | 0 | 1) =>
    fetchAi(`/tutor/messages/${messageId}/feedback`, { method: 'POST', body: JSON.stringify({ value }) }),
};

/**
 * Gửi câu hỏi và đọc câu trả lời dạng SSE. Lỗi trước khi stream (bị khóa, hết lượt, 409...) ném ApiError;
 * hủy `signal` chỉ dừng nhận dữ liệu — server vẫn trả lời xong và lưu vào hội thoại.
 */
export async function streamTutorAnswer(
  conversationId: string,
  body: { question: string; lesson_id?: string | null },
  onEvent: (event: SseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await authorizedFetch(`${getAiBaseUrl()}/tutor/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: authHeaders({ Accept: 'text/event-stream' }),
      body: JSON.stringify(body),
      signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Không kết nối được dịch vụ AI. Vui lòng thử lại sau.', 503, 'AI_UNAVAILABLE');
  }
  if (!res.ok || !res.body) {
    const payload = await res.json().catch(() => ({ message: 'AI Tutor không phản hồi.' }));
    handleSessionExpiry(res.status, payload?.message, payload?.code);
    throw new ApiError(payload?.message || 'AI Tutor không phản hồi.', res.status, payload?.code || 'AI_ERROR');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onEvent);
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parser.push(decoder.decode(value, { stream: true }));
  }
}
