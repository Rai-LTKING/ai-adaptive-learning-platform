import assert from 'node:assert/strict';
import test from 'node:test';
import { resultAccess, studentAttemptResult } from './result-visibility.service';

const due = new Date('2026-09-30T00:00:00Z');
const before = new Date('2026-09-29T00:00:00Z');
const after = new Date('2026-10-01T00:00:00Z');

test('four result modes reveal only the authorized data', () => {
  assert.deepEqual(resultAccess({ result_visibility: 'FULL_REVIEW', due_date: due, grades_released_at: null }, before), { showScore: true, showReview: true });
  assert.deepEqual(resultAccess({ result_visibility: 'SCORE_ONLY', due_date: due, grades_released_at: null }, before), { showScore: true, showReview: false });
  assert.deepEqual(resultAccess({ result_visibility: 'AFTER_DUE_DATE', due_date: due, grades_released_at: null }, before), { showScore: false, showReview: false });
  assert.deepEqual(resultAccess({ result_visibility: 'AFTER_DUE_DATE', due_date: due, grades_released_at: null }, after), { showScore: true, showReview: false });
  assert.deepEqual(resultAccess({ result_visibility: 'HIDDEN', due_date: due, grades_released_at: null }, after), { showScore: false, showReview: false });
  assert.deepEqual(resultAccess({ result_visibility: 'HIDDEN', due_date: due, grades_released_at: before }, after), { showScore: true, showReview: false });
  assert.deepEqual(resultAccess({ result_visibility: 'UNKNOWN', due_date: due, grades_released_at: null }, after), { showScore: false, showReview: false });
});

test('hidden attempts redact all score-derived fields', () => {
  const result = studentAttemptResult({ score: 9, provisional_score: 9, earned_points: 5, total_correct: 5, is_passed: true, status: 'COMPLETED', answers: [{ final_score: 5, is_correct: true }] }, false);
  assert.deepEqual(result, { score: null, provisional_score: null, earned_points: null, total_correct: null, is_passed: null, status: 'COMPLETED' });
  assert.deepEqual(studentAttemptResult({ score: 9, answers: [{ final_score: 5 }] }, true), { score: 9 });
  assert.deepEqual(studentAttemptResult({ score: 9, earned_points: 5, total_correct: 5 }, true, false), { score: 9, earned_points: null, total_correct: null });
});
