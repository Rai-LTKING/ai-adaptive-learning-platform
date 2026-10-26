import type { SseEvent, TutorConversation, TutorMessage, TutorSource, TutorStatus } from '@/lib/ai-tutor-state';
import { ApiError } from '@/lib/api/errors';
import type { AiJob, AiJobKind, CardSetContent, Flashcard, FlashGrade, NotesContent, PracticeQuestion, PracticeSession, SearchResult } from '@/services/ai';
import { useQuizDrafts } from '@/stores/quiz-draft';
import { courses } from './data';
import { isoInDays, isoMinutesAgo, mockId, wait } from './runtime';

const DAILY_LIMIT = 20;
let usedToday = 5;

const sources: TutorSource[] = [
  { n: 1, source_type: 'MATERIAL', material_id: 'm-1', lesson_id: 'c-web-l1', lesson_title: 'Tổng quan kiến trúc Web', title: 'Slide-Chuong1-KienTrucWeb.pdf', file_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', page: 12, snippet: 'Promise đại diện cho một giá trị sẽ có trong tương lai…', similarity: 0.82, cited: true },
  { n: 2, source_type: 'LESSON_CONTENT', material_id: null, lesson_id: 'c-web-l3', lesson_title: 'JavaScript bất đồng bộ', title: 'JavaScript bất đồng bộ', file_url: null, page: null, snippet: 'async/await là cú pháp viết Promise theo phong cách tuần tự…', similarity: 0.77, cited: true },
];

const ANSWER = `**Promise** là đối tượng đại diện cho kết quả của một tác vụ bất đồng bộ [1].

Có 3 trạng thái:
- *pending* — đang chờ
- *fulfilled* — thành công
- *rejected* — thất bại

Ví dụ với \`async/await\` [2]:

\`\`\`js
async function load() {
  const res = await fetch('/api/courses');
  return res.json();
}
\`\`\`

Mẹo: luôn bọc \`await\` trong \`try/catch\` để xử lý lỗi.`;

export const conversations: (TutorConversation & { course_id: string; messages: TutorMessage[] })[] = [
  {
    id: 'tc-1',
    course_id: 'c-web',
    title: 'Promise khác callback thế nào?',
    lesson_id: 'c-web-l3',
    lesson_title: 'JavaScript bất đồng bộ',
    updated_at: isoMinutesAgo(60 * 20),
    question_count: 1,
    messages: [
      { id: 'tm-1', sender: 'USER', message: 'Promise khác callback thế nào?', sources: [], mode: null, status: 'COMPLETED', feedback: null, created_at: isoMinutesAgo(60 * 20) },
      { id: 'tm-2', sender: 'AI_ASSISTANT', message: ANSWER, sources, mode: 'ANSWER', status: 'COMPLETED', feedback: 1, created_at: isoMinutesAgo(60 * 20 - 1) },
    ],
  },
];

const cards: Flashcard[] = [
  { id: 'fc-1', course_id: 'c-ds', lesson_id: 'c-ds-l2', lesson_title: 'pandas căn bản', front: 'DataFrame là gì?', back: 'Cấu trúc bảng 2 chiều có nhãn hàng và cột trong pandas.', repetitions: 1, interval: 1, ease: 2.5, next_review_at: isoInDays(-1), preview: { AGAIN: 0, HARD: 1, GOOD: 3, EASY: 6 } },
  { id: 'fc-2', course_id: 'c-ds', lesson_id: 'c-ds-l2', lesson_title: 'pandas căn bản', front: 'Hàm nào đọc file CSV?', back: 'pd.read_csv("ten_file.csv")', repetitions: 0, interval: 0, ease: 2.5, next_review_at: null, preview: { AGAIN: 0, HARD: 1, GOOD: 1, EASY: 4 } },
  { id: 'fc-3', course_id: 'c-ds', lesson_id: 'c-ds-l3', lesson_title: 'Trực quan hóa', front: 'Biểu đồ nào phù hợp để xem phân phối?', back: 'Histogram (biểu đồ tần suất).', repetitions: 2, interval: 6, ease: 2.6, next_review_at: isoInDays(-2), preview: { AGAIN: 0, HARD: 7, GOOD: 15, EASY: 21 } },
  { id: 'fc-4', course_id: 'c-web', lesson_id: 'c-web-l3', lesson_title: 'JavaScript bất đồng bộ', front: 'Promise có mấy trạng thái?', back: 'Ba: pending, fulfilled, rejected.', repetitions: 0, interval: 0, ease: 2.5, next_review_at: null, preview: { AGAIN: 0, HARD: 1, GOOD: 1, EASY: 4 } },
  { id: 'fc-5', course_id: 'c-web', lesson_id: 'c-web-l3', lesson_title: 'JavaScript bất đồng bộ', front: 'await chỉ dùng được ở đâu?', back: 'Trong hàm async (hoặc top-level của ES module).', repetitions: 1, interval: 1, ease: 2.4, next_review_at: isoInDays(-1), preview: { AGAIN: 0, HARD: 1, GOOD: 3, EASY: 5 } },
];

const jobs: AiJob[] = [
  {
    id: 'job-notes-1',
    course_id: 'c-web',
    lesson_id: 'c-web-l3',
    kind: 'NOTES',
    status: 'READY',
    progress: 100,
    error: null,
    created_at: isoInDays(-3),
    content: {
      concepts: [
        { term: 'Promise', definition: 'Đối tượng biểu diễn kết quả tương lai của tác vụ bất đồng bộ.', example: 'fetch(url).then(r => r.json())' },
        { term: 'async/await', definition: 'Cú pháp viết code bất đồng bộ như tuần tự.', example: 'const data = await load();' },
        { term: 'Event loop', definition: 'Cơ chế điều phối callback, microtask và macrotask trong JavaScript.' },
      ],
      takeaways: ['Luôn xử lý lỗi với try/catch hoặc .catch()', 'Dùng Promise.all để chạy song song', 'Tránh lồng callback nhiều tầng'],
    } satisfies NotesContent,
  },
  {
    id: 'job-cards-1',
    course_id: 'c-web',
    lesson_id: 'c-web-l3',
    kind: 'FLASHCARD_SET',
    status: 'READY',
    progress: 100,
    error: null,
    created_at: isoInDays(-3),
    content: {
      cards: [
        { key: 'k1', front: 'Promise.all bị từ chối khi nào?', back: 'Ngay khi một promise con bị từ chối.' },
        { key: 'k2', front: 'Microtask chạy trước hay sau macrotask?', back: 'Trước — sau mỗi tác vụ đồng bộ.' },
        { key: 'k3', front: 'setTimeout(fn, 0) chạy ngay lập tức?', back: 'Không, nó được xếp vào hàng macrotask.' },
      ],
    } satisfies CardSetContent,
  },
];

const practiceBank: PracticeQuestion[] = [
  { id: 'p1', type: 'SINGLE_CHOICE', content: 'Kết quả của `await Promise.resolve(2) * 3`?', options: ['6', 'NaN', 'Promise', 'Lỗi'].map((t, i) => ({ id: 'ABCD'[i], displayLetter: 'ABCD'[i], cleanedText: t, rawText: t })), interactionConfig: {} },
  { id: 'p2', type: 'TRUE_FALSE', content: 'async function luôn trả về một Promise.', options: [], interactionConfig: {} },
  { id: 'p3', type: 'MULTIPLE_CHOICE', content: 'Những API nào trả về Promise?', options: ['fetch', 'setTimeout', 'Promise.all', 'JSON.parse'].map((t, i) => ({ id: 'ABCD'[i], displayLetter: 'ABCD'[i], cleanedText: t, rawText: t })), interactionConfig: {} },
  { id: 'p4', type: 'SHORT_ANSWER', content: 'Từ khóa để chờ một Promise trong hàm async?', options: [], interactionConfig: {} },
  { id: 'p5', type: 'SINGLE_CHOICE', content: 'Promise.race trả về khi nào?', options: ['Promise đầu tiên hoàn tất', 'Tất cả thành công', 'Không bao giờ'].map((t, i) => ({ id: 'ABC'[i], displayLetter: 'ABC'[i], cleanedText: t, rawText: t })), interactionConfig: {} },
];
const practiceKey: Record<string, { answer: unknown; text: string; explanation: string }> = {
  p1: { answer: { optionId: 'A' }, text: '6', explanation: 'await lấy giá trị 2 rồi nhân 3.' },
  p2: { answer: { value: 'true' }, text: 'Đúng', explanation: 'Giá trị return được bọc trong Promise.' },
  p3: { answer: { optionIds: ['A', 'C'] }, text: 'fetch, Promise.all', explanation: 'setTimeout dùng callback; JSON.parse đồng bộ.' },
  p4: { answer: { text: 'await' }, text: 'await', explanation: 'await chờ Promise được giải quyết.' },
  p5: { answer: { optionId: 'A' }, text: 'Promise đầu tiên hoàn tất', explanation: 'race kết thúc theo promise về đích đầu tiên.' },
};

const practices: PracticeSession[] = [];

function quizInProgress(courseId: string): boolean {
  const { activeAttemptId, drafts } = useQuizDrafts.getState();
  return !!activeAttemptId && drafts[activeAttemptId]?.courseId === courseId;
}

export const mockAi = {
  conversations,
  practices,

  status(courseId: string): TutorStatus {
    const course = courses.find((c) => c.id === courseId);
    const disabled = course?.ai_enabled === false;
    return {
      ai_enabled: !disabled,
      is_staff: false,
      blocked: disabled ? { reason: 'DISABLED', message: 'Giảng viên đã tắt AI Tutor cho khóa học này.' } : quizInProgress(courseId) ? { reason: 'QUIZ_IN_PROGRESS', message: 'Bạn đang làm bài kiểm tra của khóa này.' } : null,
      unavailable: null,
      quota: { used_today: usedToday, daily_limit: DAILY_LIMIT, remaining_today: DAILY_LIMIT - usedToday },
      max_question_chars: 1000,
    };
  },

  createConversation(courseId: string, lessonId: string | null) {
    const lesson = courses.flatMap((c) => c.lessons).find((l) => l.id === lessonId);
    const conversation = { id: mockId('tc'), course_id: courseId, title: 'Cuộc trò chuyện mới', lesson_id: lessonId, lesson_title: lesson?.title ?? null, updated_at: new Date().toISOString(), question_count: 0, messages: [] as TutorMessage[] };
    conversations.unshift(conversation);
    return conversation;
  },

  getConversation(id: string) {
    const conversation = conversations.find((c) => c.id === id);
    if (!conversation) throw new ApiError('Không tìm thấy cuộc trò chuyện.', 404);
    return { conversation: { id: conversation.id, title: conversation.title, lesson_id: conversation.lesson_id }, messages: conversation.messages };
  },

  removeConversation(id: string) {
    const index = conversations.findIndex((c) => c.id === id);
    if (index >= 0) conversations.splice(index, 1);
    return true;
  },

  /** Giả lập luồng SSE: status → meta → sources → token… → done, tôn trọng các mã lỗi của backend. */
  async stream(conversationId: string, question: string, onEvent: (event: SseEvent) => void, signal?: AbortSignal) {
    const conversation = conversations.find((c) => c.id === conversationId);
    if (!conversation) throw new ApiError('Không tìm thấy cuộc trò chuyện.', 404);
    const status = mockAi.status(conversation.course_id);
    if (status.blocked?.reason === 'QUIZ_IN_PROGRESS') throw new ApiError('Bạn đang làm bài kiểm tra của khóa này — AI Tutor tạm khóa cho tới khi nộp bài.', 423, 'QUIZ_IN_PROGRESS');
    if (status.blocked?.reason === 'DISABLED') throw new ApiError('Giảng viên đã tắt AI Tutor cho khóa học này.', 403, 'AI_DISABLED');
    if (usedToday >= DAILY_LIMIT) throw new ApiError('Bạn đã dùng hết lượt hỏi AI hôm nay. Hãy quay lại vào ngày mai.', 429, 'QUOTA_EXCEEDED');
    usedToday += 1;
    const hint = /bài tập|làm hộ|giải giúp/i.test(question);
    const messageId = mockId('tm');
    conversation.messages.push({ id: mockId('tm'), sender: 'USER', message: question, sources: [], mode: null, status: 'COMPLETED', feedback: null, created_at: new Date().toISOString() });
    onEvent({ event: 'status', data: { stage: 'searching' } });
    await wait(500);
    onEvent({ event: 'meta', data: { message_id: messageId, mode: hint ? 'HINT' : 'ANSWER', hint_assignment: hint ? 'Xây dựng REST API' : null, title: question.slice(0, 60), quota: { used_today: usedToday, daily_limit: DAILY_LIMIT, remaining_today: DAILY_LIMIT - usedToday } } });
    onEvent({ event: 'sources', data: { sources } });
    onEvent({ event: 'status', data: { stage: 'writing' } });
    const text = hint ? 'Mình sẽ không làm hộ bài tập, nhưng gợi ý hướng làm nhé:\n\n1. Xác định các **route** cần có [2].\n2. Viết middleware kiểm tra dữ liệu.\n3. Thử từng route bằng Postman.' : ANSWER;
    let full = '';
    for (const chunk of text.match(/[\s\S]{1,6}/g) ?? []) {
      if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      full += chunk;
      onEvent({ event: 'token', data: { text: chunk } });
      await wait(25);
    }
    conversation.messages.push({ id: messageId, sender: 'AI_ASSISTANT', message: full, sources, mode: hint ? 'HINT' : 'ANSWER', status: 'COMPLETED', feedback: null, created_at: new Date().toISOString() });
    conversation.question_count += 1;
    conversation.title = conversation.title === 'Cuộc trò chuyện mới' ? question.slice(0, 60) : conversation.title;
    conversation.updated_at = new Date().toISOString();
    onEvent({ event: 'done', data: { message_id: messageId, mode: hint ? 'HINT' : 'ANSWER', sources, latency_ms: 1800 } });
  },

  flashcards(courseId: string, due: boolean) {
    const list = cards.filter((c) => c.course_id === courseId && (!due || !c.next_review_at || new Date(c.next_review_at).getTime() <= Date.now()));
    const all = cards.filter((c) => c.course_id === courseId);
    return { items: list, stats: { total: all.length, due: list.length, due_today: list.length, new: all.filter((c) => c.repetitions === 0).length, reviewed_today: 0 } };
  },

  review(cardId: string, grade: FlashGrade) {
    const card = cards.find((c) => c.id === cardId);
    if (!card) throw new ApiError('Không tìm thấy thẻ.', 404);
    const days = card.preview?.[grade] ?? 1;
    card.repetitions = grade === 'AGAIN' ? 0 : card.repetitions + 1;
    card.interval = days;
    card.next_review_at = isoInDays(Math.max(days, grade === 'AGAIN' ? 0.007 : 1));
    return card;
  },

  content(lessonId: string, kind: AiJobKind) {
    return jobs.find((j) => j.lesson_id === lessonId && j.kind === kind) ?? null;
  },

  generate(kind: AiJobKind, courseId: string, lessonId: string): AiJob {
    const existing = jobs.find((j) => j.lesson_id === lessonId && j.kind === kind);
    if (existing) return existing;
    const job: AiJob = { id: mockId('job'), course_id: courseId, lesson_id: lessonId, kind, status: 'QUEUED', progress: 0, error: null, created_at: new Date().toISOString(), content: null };
    jobs.push(job);
    return job;
  },

  /** Mỗi lần hỏi tiến độ, tác vụ tiến thêm một bước cho tới khi xong. */
  job(id: string) {
    const job = jobs.find((j) => j.id === id);
    if (!job) throw new ApiError('Không tìm thấy nội dung AI.', 404);
    if (job.status === 'QUEUED') Object.assign(job, { status: 'RUNNING', progress: 30 });
    else if (job.status === 'RUNNING' && job.progress < 90) job.progress += 30;
    else if (job.status === 'RUNNING') {
      job.status = 'READY';
      job.progress = 100;
      job.content = job.kind === 'NOTES' ? jobs[0].content : job.kind === 'FLASHCARD_SET' ? jobs[1].content : { text: 'Tóm tắt bài học do AI soạn.' };
    }
    return job;
  },

  startPractice(input: { course_id: string; topic_id?: string | null; lesson_id?: string | null; count: number }): PracticeSession {
    const session: PracticeSession = { id: mockId('ps'), course_id: input.course_id, topic_id: input.topic_id ?? null, lesson_id: input.lesson_id ?? null, topic_name: input.topic_id ? 'JS bất đồng bộ' : null, status: 'IN_PROGRESS', score: null, correct_count: null, created_at: new Date().toISOString(), questions: practiceBank.slice(0, Math.min(input.count, practiceBank.length)) };
    practices.unshift(session);
    return session;
  },

  practice(id: string) {
    const session = practices.find((p) => p.id === id);
    if (!session) throw new ApiError('Không tìm thấy phiên luyện tập.', 404);
    return session;
  },

  submitPractice(id: string, answers: Record<string, unknown>) {
    const session = mockAi.practice(id);
    let correct = 0;
    session.questions = session.questions.map((q) => {
      const key = practiceKey[q.id];
      const ok = JSON.stringify(answers[q.id]) === JSON.stringify(key.answer) || (q.type === 'SHORT_ANSWER' && String((answers[q.id] as { text?: string })?.text ?? '').trim().toLowerCase() === 'await');
      if (ok) correct += 1;
      return { ...q, correct: ok, answer: answers[q.id], correct_answer: key.text, explanation: key.explanation };
    });
    session.status = 'COMPLETED';
    session.correct_count = correct;
    session.score = Math.round((correct / session.questions.length) * 100) / 10;
    return session;
  },

  search(q: string): SearchResult[] {
    if (!q.trim()) return [];
    return sources.map((s) => ({ n: s.n, title: s.title, snippet: s.snippet, lesson_id: s.lesson_id, lesson_title: s.lesson_title, file_url: s.file_url, page: s.page, source_type: s.source_type }));
  },
};
