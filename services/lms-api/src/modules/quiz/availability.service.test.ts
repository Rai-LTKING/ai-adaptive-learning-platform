import assert from 'node:assert/strict';
import test from 'node:test';
import { AttemptStatus, EnrollmentStatus } from '@prisma/client';
import { assertQuizAvailable, availabilityFromAttempts, evaluateQuizAvailability, hasLearningAccess, QuizAccessError } from './availability.service';

const now = new Date('2026-09-23T12:00:00.000Z');
const base = { status: 'PUBLISHED' as const, allowRetake: true, maxAttempts: 2, completedAttempts: 0, now };

test('distinguishes draft, scheduled, closed and attempt-limit states', () => {
  assert.equal(evaluateQuizAvailability({ ...base, status: 'DRAFT' }).code, 'QUIZ_DRAFT');
  assert.equal(evaluateQuizAvailability({ ...base, startDate: new Date('2026-09-24T00:00:00.000Z') }).code, 'QUIZ_NOT_OPEN');
  assert.equal(evaluateQuizAvailability({ ...base, dueDate: new Date('2026-09-22T00:00:00.000Z') }).code, 'QUIZ_CLOSED');
  assert.equal(evaluateQuizAvailability({ ...base, completedAttempts: 2 }).code, 'MAX_ATTEMPTS_REACHED');
  assert.equal(evaluateQuizAvailability({ ...base, allowRetake: false, completedAttempts: 1 }).code, 'RETAKE_DISABLED');
});

test('allows an in-progress attempt to resume without consuming a new attempt', () => {
  const availability = evaluateQuizAvailability({ ...base, completedAttempts: 2, hasActiveAttempt: true });
  assert.equal(availability.canStart, true);
  assert.equal(availability.canResume, true);
  assert.equal(availability.attemptsRemaining, 0);
});

test('raises a stable coded error for unavailable quizzes', () => {
  const availability = evaluateQuizAvailability({ ...base, status: 'DRAFT' });
  assert.throws(() => assertQuizAvailable(availability), (error: unknown) => error instanceof QuizAccessError && error.code === 'QUIZ_DRAFT' && error.status === 409);
});

test('course quiz status distinguishes submitted, resumable and exhausted attempts', () => {
  assert.equal(availabilityFromAttempts({ ...base, allowRetake: false }, [AttemptStatus.COMPLETED]).code, 'RETAKE_DISABLED');
  assert.equal(availabilityFromAttempts(base, [AttemptStatus.PENDING_MANUAL]).attemptsUsed, 1);
  assert.equal(availabilityFromAttempts(base, [AttemptStatus.COMPLETED, AttemptStatus.IN_PROGRESS]).canResume, true);
  assert.equal(availabilityFromAttempts(base, [AttemptStatus.COMPLETED, AttemptStatus.FAILED]).code, 'MAX_ATTEMPTS_REACHED');
  assert.equal(availabilityFromAttempts(base, []).attemptsUsed, 0);
});

test('two submitted attempts out of three leave exactly one new attempt', () => {
  const availability = availabilityFromAttempts({ ...base, maxAttempts: 3 }, [AttemptStatus.COMPLETED, AttemptStatus.COMPLETED]);
  assert.equal(availability.canStart, true);
  assert.equal(availability.canResume, false);
  assert.equal(availability.attemptsUsed, 2);
  assert.equal(availability.attemptsRemaining, 1);
});

test('course completion preserves learner access to quizzes', () => {
  assert.equal(hasLearningAccess(EnrollmentStatus.ACTIVE), true);
  assert.equal(hasLearningAccess(EnrollmentStatus.COMPLETED), true);
  assert.equal(hasLearningAccess(null), false);
});
