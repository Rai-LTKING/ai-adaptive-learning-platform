import assert from 'node:assert/strict';
import test from 'node:test';
import { canReturnAttemptReview, canRetryExternalGrading } from './quiz-review.utils';

test('submitted attempts expose review details while manual grading is pending', () => {
  assert.equal(canReturnAttemptReview('COMPLETED'), true);
  assert.equal(canReturnAttemptReview('PENDING_MANUAL'), true);
  assert.equal(canReturnAttemptReview('FAILED'), true);
  assert.equal(canReturnAttemptReview('IN_PROGRESS'), false);
  assert.equal(canReturnAttemptReview('AUTO_GRADING'), false);
});

test('only failed attempts with an external grading error can be retried', () => {
  assert.equal(canRetryExternalGrading('FAILED', 'Judge0 unavailable'), true);
  assert.equal(canRetryExternalGrading('FAILED', null), false);
  assert.equal(canRetryExternalGrading('PENDING_MANUAL', 'Judge0 unavailable'), false);
  assert.equal(canRetryExternalGrading('COMPLETED', null), false);
});
