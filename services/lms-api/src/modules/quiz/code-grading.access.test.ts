import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetryCodeGrading, canViewCodeGradingStatus, isRetriableCodeAttempt } from './code-grading.access';

test('only the student, quiz instructor or admin can view grading status', () => {
  assert.equal(canViewCodeGradingStatus('STUDENT', 'student', 'student', 'teacher'), true);
  assert.equal(canViewCodeGradingStatus('INSTRUCTOR', 'teacher', 'student', 'teacher'), true);
  assert.equal(canViewCodeGradingStatus('ADMIN', 'admin', 'student', null), true);
  assert.equal(canViewCodeGradingStatus('STUDENT', 'other', 'student', 'teacher'), false);
  assert.equal(canViewCodeGradingStatus('INSTRUCTOR', 'other', 'student', 'teacher'), false);
});

test('only the quiz instructor or admin can retry a failed Code answer', () => {
  assert.equal(canRetryCodeGrading('INSTRUCTOR', 'teacher', 'teacher'), true);
  assert.equal(canRetryCodeGrading('ADMIN', 'admin', null), true);
  assert.equal(canRetryCodeGrading('INSTRUCTOR', 'other', 'teacher'), false);
  assert.equal(canRetryCodeGrading('STUDENT', 'student', 'student'), false);
  assert.equal(isRetriableCodeAttempt('FAILED', [{ type: 'CODE', finalScore: null }]), true);
  assert.equal(isRetriableCodeAttempt('COMPLETED', [{ type: 'CODE', finalScore: null }]), false);
  assert.equal(isRetriableCodeAttempt('FAILED', [{ type: 'ESSAY', finalScore: null }]), false);
  assert.equal(isRetriableCodeAttempt('FAILED', [{ type: 'CODE', finalScore: 0 }]), false);
});
