import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetakeQuiz, completedQuizAttempts, getCourseQuizDisplay, quizOverviewHref, quizTakeHref, type CourseQuizAvailability } from './course-quiz-status.ts';

test('a newly submitted second attempt still leaves one of three attempts available', () => {
  const used = completedQuizAttempts([
    { id: 'first', status: 'COMPLETED' },
    { id: 'second', status: 'IN_PROGRESS' },
  ], 1, { id: 'second' });
  assert.equal(used, 2);
  assert.equal(canRetakeQuiz(true, 3, used), true);
  assert.equal(canRetakeQuiz(true, 2, used), false);
  assert.equal(canRetakeQuiz(false, 3, used), false);
  assert.equal(completedQuizAttempts([{ id: 'second', status: 'COMPLETED' }], 2, { id: 'second' }), 2);
});

test('quiz entry and explicit start use separate routes', () => {
  assert.equal(quizOverviewHref('course-id', 'quiz-id'), '/courses/course-id/quiz/quiz-id');
  assert.equal(quizTakeHref('course-id', 'quiz-id'), '/courses/course-id/quiz/quiz-id/take?start=1');
});

const available: CourseQuizAvailability = {
  canStart: true,
  canResume: false,
  code: 'AVAILABLE',
  message: 'Sẵn sàng',
  attemptsUsed: 0,
  attemptsRemaining: 2,
};

test('quiz cards distinguish new, in-progress, retake and exhausted attempts', () => {
  assert.equal(getCourseQuizDisplay(available).kind, 'new');
  assert.deepEqual(getCourseQuizDisplay({ ...available, canResume: true }).kind, 'resume');
  assert.deepEqual(getCourseQuizDisplay({ ...available, attemptsUsed: 1, attemptsRemaining: 1 }), {
    kind: 'retake', badge: 'Đã làm 1 lần', action: 'Làm lại quiz', canStart: true, explanation: 'Còn 1 lượt làm',
  });
  assert.deepEqual(getCourseQuizDisplay({ ...available, canStart: false, code: 'RETAKE_DISABLED', attemptsUsed: 1, attemptsRemaining: 0 }), {
    kind: 'locked', badge: 'Đã làm', action: 'Không thể làm lại', canStart: false, explanation: 'Sẵn sàng',
  });
  assert.equal(getCourseQuizDisplay({ ...available, canStart: false, code: 'MAX_ATTEMPTS_REACHED', attemptsUsed: 2, attemptsRemaining: 0 }).action, 'Đã hết lượt làm');
});

test('scheduled and closed quizzes do not offer a start action', () => {
  assert.equal(getCourseQuizDisplay({ ...available, canStart: false, code: 'QUIZ_NOT_OPEN' }).action, 'Chưa mở');
  assert.equal(getCourseQuizDisplay({ ...available, canStart: false, code: 'QUIZ_CLOSED' }).canStart, false);
});
