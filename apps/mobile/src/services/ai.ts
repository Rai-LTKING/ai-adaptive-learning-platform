import { fetch as expoFetch } from 'expo/fetch';
import { aiApi } from '@/lib/api/client';
import { ApiError, classifyAuthFailure } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { createSseParser, type SseEvent, type TutorConversation, type TutorMessage, type TutorStatus } from '@/lib/ai-tutor-state';
import { mockAi } from '@/mocks/ai';
import { mockMutation, mockQuery, wait } from '@/mocks/runtime';
import { useAuth } from '@/stores/auth';

export type AiJobKind = 'SUMMARY' | 'NOTES' | 'QUIZ_DRAFT' | 'FLASHCARD_SET' | 'PRACTICE_SET';
export type AiJobStatus = 'QUEUED' | 'RUNNING' | 'READY' | 'FAILED' | 'APPROVED' | 'REJECTED';

export interface AiJob<C = Record<string, any>> {
  id: string;
  course_id: string;
  lesson_id: string | null;
  kind: AiJobKind;
  status: AiJobStatus;
  progress: number;
  content?: C | null;
  error: string | null;
  created_at: string;
}

export interface NotesContent {
  concepts: { term: string; definition: string; example?: string | null }[];
  takeaways: string[];
}

export interface CardSetContent {
  cards: { key: string; front: string; back: string }[];
}

export type FlashGrade = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';

export interface Flashcard {
  id: string;
  course_id: string;
  lesson_id: string | null;
  lesson_title?: string | null;
  front: string;
  back: string;
  repetitions: number;
  interval: number;
  ease: number;
  next_review_at: string | null;
  /** Khoảng lặp lại dự kiến (ngày) cho từng mức đánh giá. */
  preview?: Partial<Record<FlashGrade, number>>;
}

export interface FlashStats {
  total: number;
  due: number;
  due_today: number;
  new: number;
  reviewed_today: number;
}

export interface PracticeQuestion {
  id: string;
  type: string;
  content: string;
  options: { id: string; displayLetter: string; cleanedText: string; rawText: string }[];
  interactionConfig: Record<string, any>;
  correct?: boolean;
  answer?: unknown;
  correct_answer?: string | null;
  explanation?: string;
}

export interface PracticeSession {
  id: string;
  course_id: string;
  topic_id: string | null;
  lesson_id: string | null;
  topic_name?: string | null;
  status: 'IN_PROGRESS' | 'COMPLETED';
  score: number | null;
  correct_count: number | null;
  created_at: string;
  questions: PracticeQuestion[];
}

/** Phản hồi `POST /api/ai/practice`: phiên sẵn sàng, hoặc AI đang soạn thêm câu hỏi. */
interface PracticeStart {
  status: 'READY' | 'GENERATING';
  session?: PracticeSession;
  topic_name?: string | null;
  job?: AiJob;
}

export interface SearchResult {
  n?: number;
  title: string;
  snippet: string;
  lesson_id: string | null;
  lesson_title?: string | null;
  file_url: string | null;
  page: number | null;
  source_type: 'MATERIAL' | 'LESSON_CONTENT';
}

export const ACTIVE_JOB = new Set<AiJobStatus>(['QUEUED', 'RUNNING']);

export function jobStatusText(job: Pick<AiJob, 'status' | 'progress'>): string {
  if (job.status === 'QUEUED') return 'Đang xếp hàng…';
  if (job.status === 'RUNNING') return `AI đang soạn… ${Math.round(job.progress ?? 0)}%`;
  if (job.status === 'FAILED') return 'Chưa tạo được nội dung.';
  if (job.status === 'REJECTED') return 'Giảng viên đã ẩn nội dung này.';
  return 'Đã sẵn sàng';
}

/** Mã lỗi trước khi stream của AI Tutor → thông điệp hiển thị. */
export function tutorErrorText(status: number, fallback?: string): string {
  switch (status) {
    case 423:
      return 'Bạn đang làm bài kiểm tra của khóa này — AI Tutor tạm khóa cho tới khi nộp bài.';
    case 403:
      return fallback || 'Giảng viên đã tắt AI Tutor cho khóa học này.';
    case 429:
      return 'Bạn đã dùng hết lượt hỏi AI hôm nay. Hãy quay lại vào ngày mai.';
    case 409:
      return 'AI đang trả lời câu trước, vui lòng đợi một chút.';
    case 503:
      return 'Trợ lý AI đang khởi động hoặc bận. Thử lại sau ít phút.';
    default:
      return fallback || 'AI Tutor không phản hồi. Vui lòng thử lại.';
  }
}

export const tutorService = {
  status: async (courseId: string): Promise<TutorStatus> => {
    if (config.useMock) return mockQuery(() => mockAi.status(courseId));
    return aiApi.get<TutorStatus>('/tutor/status', { query: { course_id: courseId } });
  },
  conversations: async (courseId: string): Promise<TutorConversation[]> => {
    if (config.useMock) return mockQuery(() => mockAi.conversations.filter((c) => c.course_id === courseId), () => []);
    return aiApi.get<TutorConversation[]>('/tutor/conversations', { query: { course_id: courseId } });
  },
  create: async (courseId: string, lessonId?: string | null): Promise<TutorConversation> => {
    if (config.useMock) return mockMutation(() => mockAi.createConversation(courseId, lessonId ?? null));
    return aiApi.post<TutorConversation>('/tutor/conversations', { course_id: courseId, lesson_id: lessonId || null });
  },
  get: async (id: string): Promise<{ conversation: { id: string; title: string; lesson_id: string | null }; messages: TutorMessage[] }> => {
    if (config.useMock) return mockQuery(() => mockAi.getConversation(id));
    return aiApi.get(`/tutor/conversations/${id}`);
  },
  remove: async (id: string) => {
    if (config.useMock) return mockMutation(() => mockAi.removeConversation(id));
    return aiApi.del(`/tutor/conversations/${id}`);
  },
  feedback: async (messageId: string, value: -1 | 0 | 1) => {
    if (config.useMock) return mockMutation(() => true);
    return aiApi.post(`/tutor/messages/${messageId}/feedback`, { value });
  },

  /**
   * Gửi câu hỏi và đọc câu trả lời dạng SSE (POST + JSON, nên không dùng EventSource).
   * `expo/fetch` hỗ trợ đọc luồng trên Android/iOS. Lỗi trước khi stream ném ApiError (423, 403, 429, 409, 503).
   */
  stream: async (conversationId: string, body: { question: string; lesson_id?: string | null }, onEvent: (event: SseEvent) => void, signal?: AbortSignal): Promise<void> => {
    if (config.useMock) return mockAi.stream(conversationId, body.question, onEvent, signal);
    let res: Awaited<ReturnType<typeof expoFetch>>;
    try {
      res = await expoFetch(`${config.aiUrl}/tutor/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${useAuth.getState().accessToken ?? ''}` },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error;
      throw new ApiError('Không kết nối được dịch vụ AI. Vui lòng thử lại sau.', 503, 'AI_UNAVAILABLE');
    }
    if (!res.ok || !res.body) {
      const payload = (await res.json().catch(() => ({}))) as { message?: string; detail?: string; code?: string };
      const message = payload.message ?? payload.detail;
      const failure = classifyAuthFailure(res.status, payload);
      if (failure === 'EXPIRED') await useAuth.getState().endSession({ kind: 'EXPIRED' });
      throw new ApiError(tutorErrorText(res.status, message), res.status, payload.code ?? 'AI_ERROR');
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser(onEvent);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
  },
};

export const flashcardsService = {
  list: async (courseId: string, due = true): Promise<{ items: Flashcard[]; stats: FlashStats }> => {
    if (config.useMock) return mockQuery(() => mockAi.flashcards(courseId, due), () => ({ items: [], stats: { total: 0, due: 0, due_today: 0, new: 0, reviewed_today: 0 } }));
    return aiApi.get('/flashcards', { query: { course_id: courseId, due, limit: 100 } });
  },
  review: async (cardId: string, grade: FlashGrade) => {
    if (config.useMock) return mockMutation(() => mockAi.review(cardId, grade));
    return aiApi.post(`/flashcards/${cardId}/review`, { grade });
  },
  fromSet: async (jobId: string, keys?: string[]) => {
    if (config.useMock) return mockMutation(() => ({ added: keys?.length ?? 5 }));
    return aiApi.post<{ added: number }>('/flashcards/from-set', { job_id: jobId, keys });
  },
};

export const contentService = {
  /** Nội dung AI đã có của bài (ghi chú, bộ thẻ). */
  latest: async <C>(lessonId: string, kind: AiJobKind): Promise<AiJob<C> | null> => {
    if (config.useMock) return mockQuery(() => (mockAi.content(lessonId, kind) as AiJob<C> | null), () => null);
    const data = await aiApi.get<{ items: AiJob<C>[] }>('/contents', { query: { lesson_id: lessonId, kind, limit: 1 } });
    return data.items[0] ?? null;
  },
  generate: async <C>(kind: AiJobKind, courseId: string, lessonId: string): Promise<AiJob<C>> => {
    if (config.useMock) return mockMutation(() => mockAi.generate(kind, courseId, lessonId) as AiJob<C>);
    return (await aiApi.post<{ job: AiJob<C> }>('/generate', { kind, course_id: courseId, lesson_id: lessonId })).job;
  },
  job: async <C>(id: string): Promise<AiJob<C>> => {
    if (config.useMock) return mockQuery(() => mockAi.job(id) as AiJob<C>);
    return (await aiApi.get<{ job: AiJob<C> }>(`/jobs/${id}`)).job;
  },
};

export const practiceService = {
  /**
   * Bắt đầu phiên luyện tập. Khi ngân hàng câu hỏi chưa đủ, ai-service trả `GENERATING` kèm job AI đang soạn câu:
   * chờ job xong (hỏi lại 4 giây/lần, tối đa ~2 phút) rồi gọi lại — giống web.
   */
  start: async (
    input: { course_id: string; topic_id?: string | null; lesson_id?: string | null; count: number },
    onGenerating?: (topicName: string | null) => void,
  ): Promise<PracticeSession> => {
    if (config.useMock) return mockMutation(() => mockAi.startPractice(input));
    for (let round = 0; round < 3; round += 1) {
      const data = await aiApi.post<PracticeStart>('/practice', input);
      if (data.status === 'READY' && data.session) return data.session;
      if (data.status !== 'GENERATING' || !data.job) break;
      onGenerating?.(data.topic_name ?? null);
      const deadline = Date.now() + 120_000;
      let job = data.job;
      while (ACTIVE_JOB.has(job.status) && Date.now() < deadline) {
        await wait(4000);
        job = await contentService.job(job.id);
      }
      if (job.status === 'FAILED') throw new ApiError(job.error || 'AI chưa soạn được câu luyện tập, vui lòng thử lại sau.', 503);
      if (ACTIVE_JOB.has(job.status)) throw new ApiError('AI vẫn đang soạn câu hỏi. Vui lòng thử lại sau ít phút.', 504);
    }
    throw new ApiError('Chưa bắt đầu được phiên luyện tập. Vui lòng thử lại.', 503);
  },
  get: async (id: string): Promise<PracticeSession> => {
    if (config.useMock) return mockQuery(() => mockAi.practice(id));
    return (await aiApi.get<{ session: PracticeSession }>(`/practice/${id}`)).session;
  },
  list: async (courseId: string): Promise<PracticeSession[]> => {
    if (config.useMock) return mockQuery(() => mockAi.practices.filter((p) => p.course_id === courseId), () => []);
    const data = await aiApi.get<PracticeSession[] | { items: PracticeSession[] }>('/practice', { query: { course_id: courseId } });
    return Array.isArray(data) ? data : data.items;
  },
  submit: async (id: string, answers: Record<string, unknown>): Promise<PracticeSession> => {
    if (config.useMock) return mockMutation(() => mockAi.submitPractice(id, answers));
    return (await aiApi.post<{ session: PracticeSession }>(`/practice/${id}/submit`, { answers })).session;
  },
  report: async (id: string, questionId: string, reason: string) => {
    if (config.useMock) return mockMutation(() => true);
    return aiApi.post(`/practice/${id}/report`, { question_id: questionId, reason });
  },
};

export const searchService = {
  search: async (q: string, courseId?: string): Promise<SearchResult[]> => {
    if (config.useMock) {
      await wait(300);
      return mockAi.search(q);
    }
    const data = await aiApi.get<{ results: SearchResult[] }>('/search', { query: { q, course_id: courseId, limit: 10 } });
    return data.results;
  },
};
