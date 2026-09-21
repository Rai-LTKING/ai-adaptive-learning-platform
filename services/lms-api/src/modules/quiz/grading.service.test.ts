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
