import assert from 'node:assert/strict';
import test from 'node:test';
import { CODE_GRADING_UNAVAILABLE_MESSAGE, gradeCodeTestResults, gradeQuestion, preserveFinalizedCodeGrade } from './grading.service';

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

test('Code grading remains pending while no execution provider is configured', () => {
  const result = gradeQuestion({ type: 'CODE', points: 5, answerKey: {} }, { language: 'c', code: 'int main() { return 0; }' });
  assert.equal(result.score, null);
  assert.equal(result.isCorrect, null);
  assert.equal(result.requiresExternalGrading, true);
  assert.match(CODE_GRADING_UNAVAILABLE_MESSAGE, /Bài làm đã được lưu/);
});

test('previously finalized Code scores survive unrelated regrading', () => {
  const pending = gradeQuestion({ type: 'CODE', points: 5, answerKey: {} }, { language: 'c', code: 'puts("OK");' });
  const preserved = preserveFinalizedCodeGrade(pending, 'COMPLETED', { final_score: 5, is_correct: true });
  assert.equal(preserved.score, 5);
  assert.equal(preserved.isCorrect, true);
  assert.equal(preserved.requiresExternalGrading, false);
  assert.equal(preserveFinalizedCodeGrade(pending, 'PENDING_MANUAL', { final_score: 5, is_correct: true }).score, 5);
  assert.equal(preserveFinalizedCodeGrade(pending, 'FAILED', { final_score: 5, is_correct: true }), pending);
  assert.equal(preserveFinalizedCodeGrade(pending, 'COMPLETED', { final_score: null, is_correct: null }), pending);
});
