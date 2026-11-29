/** Kiểu dữ liệu AI Tutor, bộ đọc SSE và reducer câu trả lời đang stream (port từ apps/web/lib/ai-tutor-state.ts). */

export type TutorMode = 'ANSWER' | 'HINT' | 'NO_SOURCE';
export type TutorStage = 'sending' | 'searching' | 'writing' | 'done' | 'error';

export interface TutorSource {
  n: number;
  source_type: 'MATERIAL' | 'LESSON_CONTENT';
  material_id: string | null;
  lesson_id: string | null;
  lesson_title: string | null;
  title: string;
  file_url: string | null;
  page: number | null;
  snippet: string;
  similarity: number | null;
  cited: boolean;
}

export interface TutorMessage {
  id: string;
  sender: 'USER' | 'AI_ASSISTANT';
  message: string;
  sources: TutorSource[];
  mode: TutorMode | null;
  status: 'STREAMING' | 'COMPLETED' | 'FAILED';
  feedback: number | null;
  created_at: string;
}

export interface TutorConversation {
  id: string;
  title: string;
  lesson_id: string | null;
  lesson_title?: string | null;
  updated_at: string;
  question_count: number;
}

export interface TutorQuota {
  used_today: number;
  daily_limit: number | null;
  remaining_today: number | null;
}

export interface TutorStatus {
  ai_enabled: boolean;
  is_staff: boolean;
  blocked: { reason: 'DISABLED' | 'QUIZ_IN_PROGRESS'; message: string } | null;
  unavailable: string | null;
  quota: TutorQuota;
  max_question_chars: number;
}

export interface SseEvent {
  event: string;
  data: any;
}

/** Đọc luồng text/event-stream theo từng mảnh bất kỳ (một sự kiện có thể bị cắt giữa hai mảnh). */
export function createSseParser(onEvent: (event: SseEvent) => void) {
  let buffer = '';
  return {
    push(chunk: string) {
      buffer += chunk.replace(/\r\n/g, '\n');
      let index = buffer.indexOf('\n\n');
      while (index >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        let event = 'message';
        const data: string[] = [];
        for (const line of block.split('\n')) {
          if (!line || line.startsWith(':')) continue; // ": ping" giữ kết nối
          const colon = line.indexOf(':');
          const field = colon < 0 ? line : line.slice(0, colon);
          let value = colon < 0 ? '' : line.slice(colon + 1);
          if (value.startsWith(' ')) value = value.slice(1);
          if (field === 'event') event = value;
          else if (field === 'data') data.push(value);
        }
        if (data.length) {
          const raw = data.join('\n');
          let parsed: unknown = raw;
          try {
            parsed = JSON.parse(raw);
          } catch {
            /* dữ liệu thô */
          }
          onEvent({ event, data: parsed });
        }
        index = buffer.indexOf('\n\n');
      }
    },
  };
}

export interface PendingAnswer {
  question: string;
  messageId: string | null;
  text: string;
  mode: TutorMode | null;
  hintAssignment: string | null;
  sources: TutorSource[];
  stage: TutorStage;
  error: string | null;
  title: string | null;
  quota: TutorQuota | null;
  latencyMs: number | null;
}

export function startPending(question: string): PendingAnswer {
  return { question, messageId: null, text: '', mode: null, hintAssignment: null, sources: [], stage: 'sending', error: null, title: null, quota: null, latencyMs: null };
}

export function reduceTutorEvent(state: PendingAnswer, { event, data }: SseEvent): PendingAnswer {
  switch (event) {
    case 'status':
      return state.stage === 'done' || state.stage === 'error' ? state : { ...state, stage: data?.stage === 'writing' ? 'writing' : 'searching' };
    case 'meta':
      return { ...state, messageId: data.message_id, mode: data.mode, hintAssignment: data.hint_assignment ?? null, title: data.title ?? null, quota: data.quota ?? null };
    case 'sources':
      return { ...state, sources: data.sources ?? [] };
    case 'token':
      return { ...state, text: state.text + (data?.text ?? ''), stage: state.stage === 'searching' || state.stage === 'sending' ? 'writing' : state.stage };
    case 'done':
      return { ...state, stage: 'done', sources: data.sources ?? state.sources, mode: data.mode ?? state.mode, messageId: data.message_id ?? state.messageId, latencyMs: data.latency_ms ?? null };
    case 'error':
      return { ...state, stage: 'error', error: data?.message ?? 'AI Tutor gặp lỗi, vui lòng thử lại.' };
    default:
      return state;
  }
}

/** Câu trả lời đã kết thúc (xong hoặc lỗi) chuyển thành tin nhắn để hiển thị như tin nhắn đã lưu. */
export function pendingToMessage(state: PendingAnswer, now: string): TutorMessage {
  return {
    id: state.messageId ?? `pending-${now}`,
    sender: 'AI_ASSISTANT',
    message: state.text.trim(),
    sources: state.sources,
    mode: state.mode,
    status: state.stage === 'done' ? 'COMPLETED' : 'FAILED',
    feedback: null,
    created_at: now,
  };
}

/** Nhãn nguồn theo số trích dẫn; nhiều đoạn của cùng một bài / tài liệu được đánh "đoạn 1, 2...". */
export function sourceLabels(sources: TutorSource[]): Record<number, string> {
  const base = (source: TutorSource) => {
    const title = source.source_type === 'MATERIAL' ? source.title : source.lesson_title || source.title;
    return source.page ? `${title} · trang ${source.page}` : title;
  };
  const totals = new Map<string, number>();
  sources.forEach((source) => totals.set(base(source), (totals.get(base(source)) ?? 0) + 1));
  const seen = new Map<string, number>();
  const labels: Record<number, string> = {};
  for (const source of sources) {
    const label = base(source);
    const index = (seen.get(label) ?? 0) + 1;
    seen.set(label, index);
    labels[source.n] = (totals.get(label) ?? 0) > 1 ? `${label} · đoạn ${index}` : label;
  }
  return labels;
}

export function quotaLabel(quota: TutorQuota | null | undefined): string | null {
  if (!quota || quota.daily_limit == null || quota.remaining_today == null) return null;
  return `Còn ${quota.remaining_today}/${quota.daily_limit} câu hỏi hôm nay`;
}

/** Đã có câu trả lời (không rỗng) của AI ngay sau câu hỏi gần nhất trùng `question` chưa. */
export function hasAnswerFor(messages: Pick<TutorMessage, 'sender' | 'message'>[], question: string): boolean {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].sender === 'USER' && messages[i].message.trim() === question.trim()) {
      const next = messages[i + 1];
      return !!next && next.sender !== 'USER' && next.message.trim().length > 0;
    }
  }
  return false;
}
