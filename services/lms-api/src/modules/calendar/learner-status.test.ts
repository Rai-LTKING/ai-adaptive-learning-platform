import test from 'node:test';
import assert from 'node:assert/strict';
import { indexAttempts, indexSubmissions, quizAttemptStatus, submissionStatus } from './learner-status';

test('submission status for submitted and missing assignments', () => {
  const at = new Date('2026-10-20T10:00:00Z');
  const subs = indexSubmissions([{ assignment_id: 'a1', status: 'GRADED', score: 8.5, submitted_at: at }]);
  assert.deepEqual(submissionStatus(subs.get('a1')), { submission_status: 'GRADED', score: 8.5, is_submitted: true, submitted_at: at });
  assert.deepEqual(submissionStatus(subs.get('a2')), { submission_status: 'NOT_SUBMITTED', score: null, is_submitted: false, submitted_at: null });
});

test('quiz status keeps the best score and passes if any attempt passed', () => {
  const attempts = indexAttempts([
    { quiz_id: 'q1', score: 4, is_passed: false },
    { quiz_id: 'q1', score: 7.5, is_passed: true },
    { quiz_id: 'q2', score: 3, is_passed: null },
  ]);
  assert.deepEqual(quizAttemptStatus(attempts.get('q1')), { attempts_count: 2, is_submitted: true, is_passed: true, score: 7.5 });
  assert.deepEqual(quizAttemptStatus(attempts.get('q2')), { attempts_count: 1, is_submitted: true, is_passed: false, score: 3 });
  assert.deepEqual(quizAttemptStatus(attempts.get('q3')), { attempts_count: 0, is_submitted: false, is_passed: false, score: null });
});
