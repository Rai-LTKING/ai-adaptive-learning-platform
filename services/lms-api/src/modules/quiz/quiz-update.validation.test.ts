import assert from 'node:assert/strict';
import test from 'node:test';
import { Role } from '@prisma/client';
import { answerKeysEqual, canManageCourseQuizzes, hasRetroactiveGradingCorrection, normalizeMaxAttempts, quizUpdateSchema, quizVisibilityWhere } from './quiz-update.validation';

const instructorId = '11111111-1111-4111-8111-111111111111';

test('quiz update rejects null strings instead of reaching trim calls', () => {
  assert.equal(quizUpdateSchema.safeParse({ title: null }).success, false);
  assert.equal(quizUpdateSchema.safeParse({ questions: [{ type: 'SINGLE_CHOICE', content: null }] }).success, false);
});

test('quiz delivery and result visibility settings reject invalid values', () => {
  assert.equal(quizUpdateSchema.safeParse({ question_limit: 0 }).success, false);
  assert.equal(quizUpdateSchema.safeParse({ question_limit: 5, shuffle_questions: true, result_visibility: 'AFTER_DUE_DATE' }).success, true);
  assert.equal(quizUpdateSchema.safeParse({ result_visibility: 'PUBLIC' }).success, false);
});

test('quiz update accepts nullable schedules and structured questions', () => {
  const result = quizUpdateSchema.safeParse({
    title: '  Quiz chapter 1  ',
    start_date: null,
    due_date: '',
    questions: [{
      type: 'SINGLE_CHOICE',
      content: 'Question',
      options: [{ id: 'stable-a', text: 'Answer A' }, { id: 'stable-b', text: 'Answer B' }],
      answer_key: { optionId: 'stable-a' },
      points: 1,
    }],
  });
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.title, 'Quiz chapter 1');
});

test('only the course owner or an administrator can see draft quizzes', () => {
  assert.equal(canManageCourseQuizzes(Role.INSTRUCTOR, instructorId, instructorId), true);
  assert.equal(canManageCourseQuizzes(Role.ADMIN, 'admin-id', instructorId), true);
  assert.equal(canManageCourseQuizzes(Role.INSTRUCTOR, 'other-id', instructorId), false);
  assert.deepEqual(quizVisibilityWhere(false), { status: 'PUBLISHED' });
  assert.deepEqual(quizVisibilityWhere(true), {});
});

test('answer key comparison ignores object key order but preserves array order', () => {
  assert.equal(answerKeysEqual({ optionId: 'a', metadata: { exact: true, trim: false } }, { metadata: { trim: false, exact: true }, optionId: 'a' }), true);
  assert.equal(answerKeysEqual({ optionIds: ['a', 'b'] }, { optionIds: ['b', 'a'] }), false);
  assert.equal(answerKeysEqual({ optionId: 'a' }, { optionId: 'b' }), false);
});

test('published quiz corrections include answer-key and grading-config changes', () => {
  assert.equal(hasRetroactiveGradingCorrection({ optionId: 'a' }, { optionId: 'b' }, {}, {}), true);
  assert.equal(hasRetroactiveGradingCorrection({ optionId: 'a' }, { optionId: 'a' }, { partialCredit: false }, { partialCredit: true }), true);
  assert.equal(hasRetroactiveGradingCorrection({ optionId: 'a' }, { optionId: 'a' }, { trim: true }, { trim: true }), false);
});

test('disabling retakes always persists a single-attempt limit', () => {
  assert.equal(normalizeMaxAttempts(false, 0), 1);
  assert.equal(normalizeMaxAttempts(false, 20), 1);
  assert.equal(normalizeMaxAttempts(true, 0), 0);
  assert.equal(normalizeMaxAttempts(true, 3), 3);
});
