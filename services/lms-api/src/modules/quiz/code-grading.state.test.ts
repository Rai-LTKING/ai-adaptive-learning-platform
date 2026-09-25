import assert from 'node:assert/strict';
import test from 'node:test';
import { CodeGradingJobStatus } from '@prisma/client';
import { codeAttemptStatus } from './code-grading.state';

test('attempt stays pending while any latest Code job is queued or running', () => {
  assert.equal(codeAttemptStatus([CodeGradingJobStatus.FAILED, CodeGradingJobStatus.RUNNING], true), 'AUTO_GRADING');
  assert.equal(codeAttemptStatus([CodeGradingJobStatus.RETRY_WAIT], false), 'AUTO_GRADING');
});

test('failed Code is not silently scored zero and manual answers remain pending', () => {
  assert.equal(codeAttemptStatus([CodeGradingJobStatus.FAILED], false), 'FAILED');
  assert.equal(codeAttemptStatus([CodeGradingJobStatus.SUCCEEDED], true), 'PENDING_MANUAL');
  assert.equal(codeAttemptStatus([CodeGradingJobStatus.SUCCEEDED], false), 'COMPLETED');
});
