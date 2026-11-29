import { fireEvent, render, screen } from '@testing-library/react-native';
import { Markdown } from '@/components/ai/Markdown';
import { createSseParser, hasAnswerFor, pendingToMessage, quotaLabel, reduceTutorEvent, sourceLabels, startPending, type SseEvent, type TutorSource } from '@/lib/ai-tutor-state';
import { ApiError } from '@/lib/api/errors';
import { intervalLabel, nextQueue } from '@/lib/flashcards';
import { parseInline, parseMarkdown } from '@/lib/markdown';
import { toDelivered, weakFirst } from '@/lib/practice';
import { mockAi } from '@/mocks/ai';
import { tutorErrorText, tutorService } from '@/services/ai';
import { useQuizDrafts } from '@/stores/quiz-draft';

describe('ai-tutor-state (ported from web)', () => {
  it('parses SSE events split across arbitrary chunks and ignores pings', () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((e) => events.push(e));
    parser.push(': ping\n\nevent: status\ndata: {"stage":"sear');
    parser.push('ching"}\n\nevent: token\r\ndata: {"text":"Xin "}\r\n\r\n');
    parser.push('event: token\ndata: {"text":"chào"}\n\ndata: raw text\n\n');
    expect(events).toEqual([
      { event: 'status', data: { stage: 'searching' } },
      { event: 'token', data: { text: 'Xin ' } },
      { event: 'token', data: { text: 'chào' } },
      { event: 'message', data: 'raw text' },
    ]);
  });

  it('reduces a full streamed answer', () => {
    let state = startPending('Promise là gì?');
    expect(state.stage).toBe('sending');
    state = reduceTutorEvent(state, { event: 'status', data: { stage: 'searching' } });
    expect(state.stage).toBe('searching');
    state = reduceTutorEvent(state, { event: 'meta', data: { message_id: 'm1', mode: 'HINT', hint_assignment: 'BT1', quota: { used_today: 3, daily_limit: 20, remaining_today: 17 } } });
    state = reduceTutorEvent(state, { event: 'token', data: { text: 'Promise ' } });
    expect(state.stage).toBe('writing');
    state = reduceTutorEvent(state, { event: 'token', data: { text: 'là…' } });
    state = reduceTutorEvent(state, { event: 'done', data: { message_id: 'm1', sources: [], latency_ms: 900 } });
    expect(state).toMatchObject({ text: 'Promise là…', stage: 'done', mode: 'HINT', hintAssignment: 'BT1', latencyMs: 900 });
    expect(reduceTutorEvent(state, { event: 'status', data: { stage: 'writing' } }).stage).toBe('done');
    const message = pendingToMessage(state, '2026-10-26T00:00:00Z');
    expect(message).toMatchObject({ id: 'm1', sender: 'AI_ASSISTANT', status: 'COMPLETED', message: 'Promise là…' });
  });

  it('turns a streamed error into a failed message', () => {
    const state = reduceTutorEvent(startPending('x'), { event: 'error', data: { message: 'Hết thời gian' } });
    expect(state).toMatchObject({ stage: 'error', error: 'Hết thời gian' });
    expect(pendingToMessage(state, 'now').status).toBe('FAILED');
  });

  it('labels sources and quota', () => {
    const base = { material_id: null, lesson_id: null, file_url: null, snippet: '', similarity: null, cited: true } as const;
    const sources: TutorSource[] = [
      { ...base, n: 1, source_type: 'MATERIAL', lesson_title: null, title: 'Slide.pdf', page: 3 },
      { ...base, n: 2, source_type: 'MATERIAL', lesson_title: null, title: 'Slide.pdf', page: 3 },
      { ...base, n: 3, source_type: 'LESSON_CONTENT', lesson_title: 'Bài 2', title: 'x', page: null },
    ];
    expect(sourceLabels(sources)).toEqual({ 1: 'Slide.pdf · trang 3 · đoạn 1', 2: 'Slide.pdf · trang 3 · đoạn 2', 3: 'Bài 2' });
    expect(quotaLabel({ used_today: 5, daily_limit: 20, remaining_today: 15 })).toBe('Còn 15/20 câu hỏi hôm nay');
    expect(quotaLabel({ used_today: 5, daily_limit: null, remaining_today: null })).toBeNull();
  });

  it('maps pre-stream error codes to helpful messages', () => {
    expect(tutorErrorText(423)).toMatch(/làm bài kiểm tra/);
    expect(tutorErrorText(429)).toMatch(/hết lượt/);
    expect(tutorErrorText(409)).toMatch(/câu trước/);
    expect(tutorErrorText(403, 'AI đã tắt')).toBe('AI đã tắt');
    expect(tutorErrorText(503)).toMatch(/khởi động/);
  });
});

describe('hasAnswerFor (server copy after a stream)', () => {
  const user = (message: string) => ({ sender: 'USER' as const, message });
  const ai = (message: string) => ({ sender: 'AI_ASSISTANT' as const, message });
  it('needs a non-empty AI reply right after the latest matching question', () => {
    expect(hasAnswerFor([user('Ví dụ?'), ai('Đây là ví dụ [1].')], 'Ví dụ?')).toBe(true);
    expect(hasAnswerFor([user('Ví dụ?')], 'Ví dụ?')).toBe(false);
    expect(hasAnswerFor([user('Ví dụ?'), ai('  ')], 'Ví dụ?')).toBe(false);
    expect(hasAnswerFor([user('Ví dụ?'), ai('cũ'), user('Ví dụ?')], 'Ví dụ?')).toBe(false);
    expect(hasAnswerFor([user('Khác'), ai('x')], 'Ví dụ?')).toBe(false);
  });
});

describe('tutor service (mock streaming)', () => {
  afterEach(() => useQuizDrafts.setState({ activeAttemptId: null, drafts: {} }));

  it('streams tokens and stores the answer with sources', async () => {
    const conversation = mockAi.createConversation('c-web', 'c-web-l3');
    const events: SseEvent[] = [];
    await tutorService.stream(conversation.id, { question: 'Promise là gì?' }, (e) => events.push(e));
    expect(events[0]).toEqual({ event: 'status', data: { stage: 'searching' } });
    expect(events.some((e) => e.event === 'sources')).toBe(true);
    expect(events[events.length - 1].event).toBe('done');
    const saved = mockAi.getConversation(conversation.id).messages;
    expect(saved.map((m) => m.sender)).toEqual(['USER', 'AI_ASSISTANT']);
  });

  it('answers with a hint (not a solution) for assignment questions', async () => {
    const conversation = mockAi.createConversation('c-web', null);
    let state = startPending('Giải giúp bài tập REST API');
    await tutorService.stream(conversation.id, { question: 'Giải giúp bài tập REST API' }, (e) => (state = reduceTutorEvent(state, e)));
    expect(state.mode).toBe('HINT');
  });

  it('is locked (423) while a quiz of the same course is in progress', async () => {
    useQuizDrafts.setState({ activeAttemptId: 'a1', drafts: { a1: { quizId: 'q', courseId: 'c-web', title: 'x', answers: {}, flags: [], index: 0, dirty: [], updatedAt: 0 } } });
    const conversation = mockAi.createConversation('c-web', null);
    await expect(tutorService.stream(conversation.id, { question: 'x' }, () => undefined)).rejects.toMatchObject({ status: 423 });
  });

  it('is disabled (403) when the course turned AI off', async () => {
    const conversation = mockAi.createConversation('c-se', null);
    await expect(tutorService.stream(conversation.id, { question: 'x' }, () => undefined)).rejects.toBeInstanceOf(ApiError);
  });

  it('stops when aborted', async () => {
    const conversation = mockAi.createConversation('c-web', null);
    const controller = new AbortController();
    const promise = tutorService.stream(conversation.id, { question: 'Promise?' }, (e) => e.event === 'token' && controller.abort(), controller.signal);
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('markdown for AI answers', () => {
  it('parses headings, lists and fenced code', () => {
    const blocks = parseMarkdown('## Ý chính\n- một\n- hai\n\n1. a\n2. b\n\n```js\nconst x = 1;\n```\nĐoạn cuối');
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'list', 'list', 'code', 'paragraph']);
    expect(blocks[3]).toEqual({ type: 'code', lang: 'js', code: 'const x = 1;' });
  });

  it('tokenises bold, italic, inline code and citations', () => {
    expect(parseInline('**A** và *B* với `c` [2].')).toEqual([
      { type: 'bold', text: 'A' },
      { type: 'text', text: ' và ' },
      { type: 'italic', text: 'B' },
      { type: 'text', text: ' với ' },
      { type: 'code', text: 'c' },
      { type: 'text', text: ' ' },
      { type: 'cite', n: 2 },
      { type: 'text', text: '.' },
    ]);
  });

  it('opens the cited source when [n] is tapped', async () => {
    const onCite = jest.fn();
    await render(<Markdown text="Xem nguồn [1]." onCite={onCite} />);
    await fireEvent.press(screen.getByRole('link', { name: 'Nguồn 1' }));
    expect(onCite).toHaveBeenCalledWith(1);
  });
});

describe('flashcards & practice helpers', () => {
  it('labels SM-2 intervals and requeues "again" cards', () => {
    expect(intervalLabel(0)).toBe('< 1 ngày');
    expect(intervalLabel(3)).toBe('3 ngày');
    expect(intervalLabel(60)).toBe('2 tháng');
    const a = { id: 'a' };
    const b = { id: 'b' };
    expect(nextQueue([a, b], a, 'AGAIN')).toEqual([b, a]);
    expect(nextQueue([a, b], a, 'GOOD')).toEqual([b]);
  });

  it('reviews a card through the mock SM-2 schedule', () => {
    const card = mockAi.review('fc-2', 'EASY');
    expect(card.repetitions).toBe(1);
    expect(card.interval).toBe(4);
  });

  it('orders weak topics first and adapts practice questions to quiz renderers', () => {
    expect(weakFirst([{ mastery: 0.8 }, { mastery: 0.3 }]).map((t) => t.mastery)).toEqual([0.3, 0.8]);
    const delivered = toDelivered({ id: 'p', type: 'SINGLE_CHOICE', content: 'Q', options: [{ id: 'A', displayLetter: 'A', cleanedText: 'Một', rawText: 'Một' }], interactionConfig: {} }, 0);
    expect(delivered.options).toEqual([{ id: 'A', text: 'Một' }]);
  });

  it('grades a practice session', () => {
    const session = mockAi.startPractice({ course_id: 'c-web', count: 3 });
    const done = mockAi.submitPractice(session.id, { p1: { optionId: 'A' }, p2: { value: 'false' }, p3: { optionIds: ['A', 'C'] } });
    expect(done).toMatchObject({ status: 'COMPLETED', correct_count: 2 });
    expect(done.questions[1]).toMatchObject({ correct: false, correct_answer: 'Đúng' });
  });
});
