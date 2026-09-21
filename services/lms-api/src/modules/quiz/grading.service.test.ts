import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeCodeTestResults, gradeQuestion } from './grading.service';
import { Judge0Service } from '../../services/judge0.service';

test('multiple choice awards partial credit and clamps negative scores', () => {
  const question = { type: 'MULTIPLE_CHOICE' as const, points: 4, answerKey: { optionIds: ['A', 'C'] } };
  assert.equal(gradeQuestion(question, { optionIds: ['A'] }).score, 2);
  assert.equal(gradeQuestion(question, { optionIds: ['A', 'B'] }).score, 0);
  assert.equal(gradeQuestion(question, { optionIds: ['B', 'D'] }).score, 0);
});

test('short answer supports configurable Vietnamese normalization', () => {
  const result = gradeQuestion({
    type: 'SHORT_ANSWER',
    points: 1,
    answerKey: { acceptedAnswers: ['Việt Nam'] },
    gradingConfig: { caseSensitive: false, accentSensitive: false },
  }, { text: '  viet   nam ' });
  assert.equal(result.score, 1);
});

test('numeric answers honor relative and absolute tolerance', () => {
  const result = gradeQuestion({
    type: 'NUMERIC',
    points: 2,
    answerKey: { value: 100, unit: 'kg' },
    gradingConfig: { relativeTolerance: 0.01 },
  }, { value: 100.5, unit: 'KG' });
  assert.equal(result.score, 2);
});

test('matching, ordering and code tests award component credit', () => {
  const matching = gradeQuestion({
    type: 'MATCHING',
    points: 2,
    answerKey: { pairs: [{ leftId: 'java', rightId: 'jvm' }, { leftId: 'cs', rightId: 'dotnet' }] },
  }, { pairs: [{ leftId: 'java', rightId: 'jvm' }, { leftId: 'cs', rightId: 'jvm' }] });
  assert.equal(matching.score, 1);

  const ordering = gradeQuestion({ type: 'ORDERING', points: 4, answerKey: { order: ['B', 'A', 'D', 'C'] } }, { order: ['B', 'A', 'C', 'D'] });
  assert.equal(ordering.score, 2);

  const code = gradeCodeTestResults(10, [{ passed: true, weight: 3 }, { passed: false, weight: 1 }]);
  assert.equal(code.score, 7.5);
});

test('manual and unscored interactions are not auto-finalized', () => {
  assert.equal(gradeQuestion({ type: 'ESSAY', points: 5, answerKey: null }, { text: 'answer' }).requiresManualGrading, true);
  assert.equal(gradeQuestion({ type: 'FILE_UPLOAD', points: 5, answerKey: null }, { fileId: 'x' }).requiresManualGrading, true);
  assert.equal(gradeQuestion({ type: 'RATING', points: 5, answerKey: {}, gradingConfig: { scored: false } }, { value: 4 }).excludedFromScore, true);
});

test('Judge0 language mapping rejects unconfigured runtimes', () => {
  assert.equal(Judge0Service.languageId('java'), 62);
  assert.equal(Judge0Service.languageId('PYTHON'), 71);
  assert.throws(() => Judge0Service.languageId('brainfuck'), /Unsupported/);
});

test('Judge0 grading creates and polls a submission batch', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.JUDGE0_URL;
  const originalPoll = process.env.JUDGE0_POLL_INTERVAL_MS;
  process.env.JUDGE0_URL = 'https://judge0.test';
  process.env.JUDGE0_POLL_INTERVAL_MS = '1';
  let call = 0;
  global.fetch = (async (url: string | URL | Request) => {
    call++;
    if (String(url).includes('tokens=')) {
      return new Response(JSON.stringify({ submissions: [
        { token: 'one', status_id: call < 3 ? 2 : 3 },
        { token: 'two', status_id: call < 3 ? 2 : 4 },
      ] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([{ token: 'one' }, { token: 'two' }]), { status: 201, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    const result = await Judge0Service.grade('print(1)', 'python', [
      { expectedOutput: '1', weight: 3 },
      { expectedOutput: '2', weight: 1 },
    ], 10);
    assert.equal(result.score, 7.5);
    assert.equal(call, 3);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.JUDGE0_URL; else process.env.JUDGE0_URL = originalUrl;
    if (originalPoll === undefined) delete process.env.JUDGE0_POLL_INTERVAL_MS; else process.env.JUDGE0_POLL_INTERVAL_MS = originalPoll;
  }
});
