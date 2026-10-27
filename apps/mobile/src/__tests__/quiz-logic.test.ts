import { countUnanswered, formatRemaining, isAnswered, remainingSeconds, reviewCounts, toAnswerPayload, wordCount } from '@/lib/quiz-answer';
import { formatAttemptResponse, formatCorrectResponse, partitionAttemptAnswers } from '@/lib/quiz-attempt-review';
import { formatAwayDuration, integrityRuleText, integrityStatusLabel, LeaveMonitor, LEAVE_GRACE_MS, remainingLeavesBeforeSubmit, summarizeIntegrityEvents } from '@/lib/quiz-integrity';
import { attempts, deliver, fullQuestions, gradeAnswer } from '@/mocks/quiz';
import { quizzesService } from '@/services/quizzes';
import type { DeliveredQuestion } from '@/types/quiz';

const byType = (type: string) => deliver(fullQuestions.find((q) => q.type === type)!) as DeliveredQuestion;

describe('isAnswered covers every question type', () => {
  it.each([
    ['SINGLE_CHOICE', { optionId: 'A' }, {}],
    ['MULTIPLE_CHOICE', { optionIds: ['A'] }, { optionIds: [] }],
    ['TRUE_FALSE', { value: 'true' }, {}],
    ['YES_NO', { value: 'no' }, {}],
    ['SHORT_ANSWER', { text: 'const' }, { text: '   ' }],
    ['FILL_BLANK', { blanks: { b1: '404', b2: '201' } }, { blanks: { b1: '404' } }],
    ['ESSAY', { text: 'bài làm' }, { text: '' }],
    ['NUMERIC', { value: 3 }, { value: Number.NaN }],
    ['MATCHING', { pairs: [{ leftId: 'l1', rightId: 'r2' }, { leftId: 'l2', rightId: 'r1' }, { leftId: 'l3', rightId: 'r3' }] }, { pairs: [{ leftId: 'l1', rightId: 'r2' }] }],
    ['ORDERING', { order: ['o1', 'o2'] }, { order: [] }],
    ['DROPDOWN', { selections: { d1: 'x1', d2: 'y2' } }, { selections: { d1: 'x1' } }],
    ['RATING', { value: 4 }, {}],
    ['LIKERT', { responses: { s1: '4', s2: '5' } }, { responses: { s1: '4' } }],
    ['IMAGE_CHOICE', { optionId: 'A' }, {}],
    ['HOTSPOT', { point: { x: 0.5, y: 0.5 } }, { points: [] }],
    ['DRAG_DROP', { placements: [{ itemId: 'i1', zoneId: 'z1' }, { itemId: 'i2', zoneId: 'z3' }, { itemId: 'i3', zoneId: 'z2' }] }, { placements: [] }],
    ['CODE', { code: 'print(1)', language: 'python' }, { code: '' }],
    ['FILE_UPLOAD', { fileUrl: 'https://x/a.pdf', fileName: 'a.pdf' }, {}],
  ])('%s', (type, complete, incomplete) => {
    const q = byType(type);
    expect(isAnswered(q, complete)).toBe(true);
    expect(isAnswered(q, incomplete)).toBe(false);
    expect(isAnswered(q, undefined)).toBe(false);
  });

  it('counts unanswered questions and builds the server payload', () => {
    const qs = [byType('SINGLE_CHOICE'), byType('TRUE_FALSE')];
    const answers = { 'q-sc': { optionId: 'B' } };
    expect(countUnanswered(qs, answers)).toBe(1);
    expect(toAnswerPayload({ ...answers, 'q-tf': undefined })).toEqual([{ questionId: 'q-sc', answer: { optionId: 'B' } }]);
  });
});

describe('timer & text helpers', () => {
  it('derives remaining seconds from the server start time', () => {
    const start = '2026-10-26T10:00:00Z';
    expect(remainingSeconds(start, 15, Date.parse('2026-10-26T10:05:00Z'))).toBe(600);
    expect(remainingSeconds(start, 15, Date.parse('2026-10-26T11:00:00Z'))).toBe(0);
    expect(remainingSeconds(start, 0)).toBeNull();
    expect(formatRemaining(600)).toBe('10:00');
    expect(formatRemaining(59)).toBe('0:59');
    expect(formatRemaining(3725)).toBe('1:02:05');
  });

  it('counts words for essays', () => {
    expect(wordCount('  Kiến trúc   microservices  ')).toBe(3);
    expect(wordCount('')).toBe(0);
  });

  it('counts review outcomes', () => {
    expect(reviewCounts([{ isCorrect: true, maxScore: 1 }, { isCorrect: false, maxScore: 1 }, { isCorrect: null, maxScore: 3 }, { isCorrect: null, maxScore: 0 }])).toEqual({ correct: 1, wrong: 1, pending: 1 });
  });
});

describe('quiz integrity (mobile leave monitor)', () => {
  it('reports leaving the app only beyond the grace period', () => {
    const monitor = new LeaveMonitor();
    expect(monitor.onStateChange('background', 1000)).toBeNull();
    expect(monitor.onStateChange('active', 1000 + LEAVE_GRACE_MS - 1)).toBeNull();
    monitor.onStateChange('inactive', 5000);
    monitor.onStateChange('background', 5100);
    expect(monitor.onStateChange('active', 9000)).toEqual({ awayMs: 4000 });
    expect(monitor.onStateChange('active', 9500)).toBeNull();
  });

  it('describes the rule and remaining leaves', () => {
    expect(remainingLeavesBeforeSubmit(1, 3)).toBe(2);
    expect(remainingLeavesBeforeSubmit(5, 3)).toBe(0);
    expect(remainingLeavesBeforeSubmit(1, 0)).toBeNull();
    expect(integrityStatusLabel(2, 3)).toBe('Rời ứng dụng 2/3');
    expect(integrityRuleText(2)).toMatch(/Quá 2 lần, bài tự nộp/);
    expect(integrityRuleText(2)).toMatch(/Rời ứng dụng/);
    expect(integrityRuleText(0)).not.toMatch(/tự nộp/);
    expect(formatAwayDuration(75_000)).toBe('1 phút 15 giây');
    expect(summarizeIntegrityEvents([{ type: 'LEAVE_WINDOW', at: '', duration_ms: 2000 }, { type: 'COPY', at: '' }])).toEqual({ leaves: 1, totalAwayMs: 2000, copies: 1, pastes: 0 });
  });
});

describe('quiz-attempt-review (ported from web)', () => {
  const sc = fullQuestions.find((q) => q.type === 'SINGLE_CHOICE')!;
  const asReview = (q: typeof sc) => ({ type: q.type as string, options: q.options, interaction_config: q.interaction_config, answer_key: q.answer_key });

  it('formats answers with option labels', () => {
    expect(formatAttemptResponse({ final_score: 1, answer_payload: { optionId: 'B' }, question: asReview(sc) })).toBe('PATCH');
    expect(formatAttemptResponse({ final_score: 0, answer_payload: null, question: asReview(sc) })).toBe('Không trả lời');
    expect(formatCorrectResponse(asReview(sc))).toBe('PATCH');
  });

  it('formats structured answers (matching, ordering, true/false)', () => {
    const ma = fullQuestions.find((q) => q.type === 'MATCHING')!;
    expect(formatAttemptResponse({ final_score: 0, answer_payload: { pairs: [{ leftId: 'l1', rightId: 'r2' }] }, question: asReview(ma) })).toBe('JWT → Token tự chứa thông tin xác thực');
    const or = fullQuestions.find((q) => q.type === 'ORDERING')!;
    expect(formatCorrectResponse(asReview(or))).toBe('Nhận request → Middleware xác thực → Route handler → Gửi response');
    const tf = fullQuestions.find((q) => q.type === 'TRUE_FALSE')!;
    expect(formatAttemptResponse({ final_score: 1, answer_payload: { value: 'true' }, question: asReview(tf) })).toBe('Đúng');
  });

  it('partitions answers that need manual grading', () => {
    const parts = partitionAttemptAnswers([
      { final_score: null, answer_payload: {}, question: { type: 'ESSAY' } },
      { final_score: null, answer_payload: {}, question: { type: 'CODE' } },
      { final_score: 1, answer_payload: {}, question: { type: 'SINGLE_CHOICE' } },
    ]);
    expect(parts.needsGrading).toHaveLength(1);
    expect(parts.needsRetry).toHaveLength(1);
    expect(parts.reviewed).toHaveLength(1);
  });
});

describe('mock quiz flow', () => {
  it('grades objective answers like the backend contract', () => {
    expect(gradeAnswer(fullQuestions[0], { optionId: 'B' })).toBe(true);
    expect(gradeAnswer(fullQuestions[0], { optionId: 'A' })).toBe(false);
    expect(gradeAnswer(fullQuestions.find((q) => q.type === 'SHORT_ANSWER')!, { text: ' CONST ' })).toBe(true);
    expect(gradeAnswer(fullQuestions.find((q) => q.type === 'ESSAY')!, { text: 'x' })).toBeNull();
    expect(gradeAnswer(fullQuestions.find((q) => q.type === 'HOTSPOT')!, { point: { x: 0.5, y: 0.5 } })).toBe(true);
  });

  it('starts, autosaves, submits and polls until code grading completes', async () => {
    const { attempt, questions } = await quizzesService.start('c-web-q2');
    expect(questions).toHaveLength(18);
    expect(questions.every((q) => !('answer_key' in q))).toBe(true);
    await quizzesService.saveAnswers(attempt.id, [{ questionId: 'q-sc', answer: { optionId: 'B' } }]);
    await quizzesService.submit(attempt.id, [{ questionId: 'q-tf', answer: { value: 'true' } }]);
    const first = await quizzesService.gradingStatus(attempt.id);
    expect(first.attempt.status).toBe('AUTO_GRADING');
    expect(first.reviewDetails).toHaveLength(0);
    await quizzesService.gradingStatus(attempt.id);
    const done = await quizzesService.gradingStatus(attempt.id);
    expect(done.attempt.status).not.toBe('AUTO_GRADING');
    expect(done.reviewDetails.find((d) => d.questionId === 'q-sc')?.isCorrect).toBe(true);
    const info = await quizzesService.detail('c-web-q2');
    expect(info.availability?.canStart).toBe(false);
  });

  it('auto-submits when leaving the app more than allowed', async () => {
    const { attempt } = await quizzesService.start('c-web-q1');
    const stored = attempts.find((a) => a.id === attempt.id)!;
    stored.tab_switch_count = 3;
    const result = await quizzesService.integrity(attempt.id, { type: 'LEAVE_WINDOW', duration_ms: 5000 });
    expect(result.auto_submitted).toBe(true);
  });
});

describe('wave 2 helpers', () => {
  const { moveItem } = jest.requireActual('@/components/quiz/renderers/StructuredRenderers') as typeof import('@/components/quiz/renderers/StructuredRenderers');
  const { validateFile } = jest.requireActual('@/services/uploads') as typeof import('@/services/uploads');

  it('moves an item to a new position', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });

  it('validates file extension and size like the web', () => {
    expect(validateFile({ name: 'a.PDF', size: 1000 }, { allowedExtensions: ['pdf'], maxSizeMb: 1 })).toBeNull();
    expect(validateFile({ name: 'a.exe', size: 1000 }, { allowedExtensions: ['.pdf', 'png'] })).toMatch(/\.exe/);
    expect(validateFile({ name: 'a.pdf', size: 3 * 1024 * 1024 }, { allowedExtensions: ['pdf'], maxSizeMb: 2 })).toMatch(/2 MB/);
  });
});

describe('wave 3 helpers', () => {
  const { insertAt, normalizePoint, utf8Bytes } = jest.requireActual('@/components/quiz/renderers/AdvancedRenderers') as typeof import('@/components/quiz/renderers/AdvancedRenderers');

  it('normalises hotspot taps to 0..1', () => {
    expect(normalizePoint(50, 25, 100, 100)).toEqual({ x: 0.5, y: 0.25 });
    expect(normalizePoint(150, -5, 100, 100)).toEqual({ x: 1, y: 0 });
    expect(normalizePoint(10, 10, 0, 0)).toEqual({ x: 0, y: 0 });
  });

  it('inserts keys at the cursor and indents with two spaces', () => {
    expect(insertAt('ab', { start: 1, end: 1 }, '(')).toEqual({ text: 'a(b', cursor: 2 });
    expect(insertAt('ab', { start: 0, end: 2 }, 'Tab')).toEqual({ text: '  ', cursor: 2 });
  });

  it('measures source size in UTF-8 bytes like the backend limit', () => {
    expect(utf8Bytes('abc')).toBe(3);
    expect(utf8Bytes('ạ')).toBe(3);
  });
});
