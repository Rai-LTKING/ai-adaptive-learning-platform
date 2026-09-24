import assert from 'node:assert/strict';
import test from 'node:test';
import { getCourseQuizDisplay, type CourseQuizAvailability } from './course-quiz-status.ts';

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
