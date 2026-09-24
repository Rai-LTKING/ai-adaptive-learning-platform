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

test('multiple choice supports all-or-nothing and no-penalty modes', () => {
  const base = { type: 'MULTIPLE_CHOICE' as const, points: 4, answerKey: { optionIds: ['A', 'C'] } };
  assert.equal(gradeQuestion({ ...base, gradingConfig: { mode: 'ALL_OR_NOTHING' } }, { optionIds: ['A'] }).score, 0);
  assert.equal(gradeQuestion({ ...base, gradingConfig: { mode: 'PARTIAL_NO_PENALTY' } }, { optionIds: ['A', 'B'] }).score, 2);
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

test('dropdown, image choice and drag-drop use their structured contracts', () => {
  const dropdown = gradeQuestion({
    type: 'DROPDOWN', points: 2,
    answerKey: { selections: { 'blank-1': 'A', 'blank-2': 'C' } },
  }, { selections: { 'blank-1': 'A', 'blank-2': 'B' } });
  assert.equal(dropdown.score, 1);

  const image = gradeQuestion({
    type: 'IMAGE_CHOICE', points: 4,
    answerKey: { optionIds: ['A', 'C'] },
    interactionConfig: { selectionMode: 'MULTIPLE' },
    gradingConfig: { mode: 'PARTIAL_NO_PENALTY' },
  }, { optionIds: ['A'] });
  assert.equal(image.score, 2);

  const dragDrop = gradeQuestion({
    type: 'DRAG_DROP', points: 2,
    answerKey: { placements: [{ itemId: 'one', zoneId: 'left' }, { itemId: 'two', zoneId: 'right' }] },
  }, { placements: [{ itemId: 'one', zoneId: 'left' }, { itemId: 'two', zoneId: 'left' }] });
  assert.equal(dragDrop.score, 1);
});

test('all 18 question types have an explicit grading outcome', () => {
  const cases: Array<[any, any]> = [
    [{ type: 'SINGLE_CHOICE', points: 1, answerKey: { optionId: 'A' } }, { optionId: 'A' }],
    [{ type: 'MULTIPLE_CHOICE', points: 1, answerKey: { optionIds: ['A'] } }, { optionIds: ['A'] }],
    [{ type: 'TRUE_FALSE', points: 1, answerKey: { value: 'true' } }, { value: 'true' }],
    [{ type: 'YES_NO', points: 1, answerKey: { value: 'yes' } }, { value: 'yes' }],
    [{ type: 'SHORT_ANSWER', points: 1, answerKey: { acceptedAnswers: ['đúng'] } }, { text: 'đúng' }],
    [{ type: 'FILL_BLANK', points: 1, answerKey: { blanks: [{ id: 'b1', acceptedAnswers: ['x'] }] } }, { blanks: { b1: 'x' } }],
    [{ type: 'ESSAY', points: 1, answerKey: {} }, { text: 'Bài làm' }],
    [{ type: 'NUMERIC', points: 1, answerKey: { value: 2 } }, { value: 2 }],
    [{ type: 'MATCHING', points: 1, answerKey: { pairs: [{ leftId: 'a', rightId: 'b' }] } }, { pairs: [{ leftId: 'a', rightId: 'b' }] }],
    [{ type: 'ORDERING', points: 1, answerKey: { order: ['A', 'B'] } }, { order: ['A', 'B'] }],
    [{ type: 'DROPDOWN', points: 1, answerKey: { selections: { b1: 'A' } } }, { selections: { b1: 'A' } }],
    [{ type: 'RATING', points: 1, answerKey: { value: 5 }, gradingConfig: { scored: true } }, { value: 5 }],
    [{ type: 'LIKERT', points: 1, answerKey: { scores: { s1: { agree: 1 } } }, gradingConfig: { scored: true } }, { responses: { s1: 'agree' } }],
    [{ type: 'IMAGE_CHOICE', points: 1, answerKey: { optionId: 'A' } }, { optionId: 'A' }],
    [{ type: 'HOTSPOT', points: 1, answerKey: { regions: [{ shape: 'rect', x: 0, y: 0, width: 0.5, height: 0.5 }] } }, { point: { x: 0.25, y: 0.25 } }],
    [{ type: 'DRAG_DROP', points: 1, answerKey: { placements: [{ itemId: 'a', zoneId: 'b' }] } }, { placements: [{ itemId: 'a', zoneId: 'b' }] }],
    [{ type: 'CODE', points: 1, answerKey: {} }, { language: 'java', code: '' }],
    [{ type: 'FILE_UPLOAD', points: 1, answerKey: {} }, { fileUrl: 'https://example.com/a.pdf' }],
  ];
  assert.equal(cases.length, 18);
  for (const [question, payload] of cases) {
    const result = gradeQuestion(question, payload);
    assert.equal(result.detail?.unsupportedType, undefined, question.type);
  }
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

test('Judge0 internal errors are retriable infrastructure failures, not wrong answers', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.JUDGE0_URL;
  process.env.JUDGE0_URL = 'https://judge0.test';
  global.fetch = (async (url: string | URL | Request) => new Response(
    JSON.stringify(String(url).includes('tokens=')
      ? { submissions: [{ token: 'one', status_id: 13, message: Buffer.from('No such file or directory @ rb_sysopen - /box/main.c').toString('base64') }] }
      : [{ token: 'one' }]),
    { status: String(url).includes('tokens=') ? 200 : 201, headers: { 'Content-Type': 'application/json' } },
  )) as typeof fetch;
  try {
    await assert.rejects(
      Judge0Service.grade('int main() { return 0; }', 'c', [{ expectedOutput: 'YES' }], 1),
      /Judge0.*sandbox/i,
    );
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.JUDGE0_URL; else process.env.JUDGE0_URL = originalUrl;
  }
});
