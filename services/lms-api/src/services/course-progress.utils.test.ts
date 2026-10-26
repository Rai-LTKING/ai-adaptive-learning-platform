import assert from 'node:assert/strict';
import test from 'node:test';
import { AttemptStatus } from '@prisma/client';
import { submittedQuizStatuses, summarizeCourseProgress } from './course-progress.utils';

test('submitted quizzes count toward progress even when failed or awaiting manual grading', () => {
  assert.deepEqual(submittedQuizStatuses, [AttemptStatus.COMPLETED, AttemptStatus.PENDING_MANUAL, AttemptStatus.FAILED]);
  const terminalStatuses = new Set<AttemptStatus>(submittedQuizStatuses);
  assert.equal(terminalStatuses.has(AttemptStatus.IN_PROGRESS), false);
  assert.equal(terminalStatuses.has(AttemptStatus.AUTO_GRADING), false);
});

test('lessons, submitted assignments and submitted quizzes each add one progress item', () => {
  const base = { totalLessons: 1, totalAssignments: 1, totalQuizzes: 1, completedLessons: 0, completedAssignments: 0, completedQuizzes: 0 };
  assert.equal(summarizeCourseProgress(base).progressPercentage, 0);
  assert.equal(summarizeCourseProgress({ ...base, completedLessons: 1 }).progressPercentage, 33);
  assert.equal(summarizeCourseProgress({ ...base, completedLessons: 1, completedAssignments: 1 }).progressPercentage, 67);
  assert.deepEqual(summarizeCourseProgress({ ...base, completedLessons: 1, completedAssignments: 1, completedQuizzes: 1 }), {
    totalItems: 3,
    completedItems: 3,
    completedLessons: 1,
    completedAssignments: 1,
    completedQuizzes: 1,
    progressPercentage: 100,
    isCompleted: true,
  });
  assert.equal(summarizeCourseProgress({ ...base, totalLessons: 0, totalAssignments: 0, totalQuizzes: 0 }).progressPercentage, 0);
});

test('enrollment is rewritten only when progress or completion actually changes', async () => {
  const { progressChanged } = await import('./course-progress.utils');
  assert.equal(progressChanged({ progress_percentage: 50, status: 'ACTIVE' }, { progressPercentage: 50, isCompleted: false }), false, 'viewing a course no longer writes');
  assert.equal(progressChanged({ progress_percentage: 50, status: 'ACTIVE' }, { progressPercentage: 40, isCompleted: false }), true, 'a new lesson lowers progress');
  assert.equal(progressChanged({ progress_percentage: 100, status: 'ACTIVE' }, { progressPercentage: 100, isCompleted: true }), true);
  assert.equal(progressChanged({ progress_percentage: 30, status: 'DROPPED' }, { progressPercentage: 30, isCompleted: false }), false, 'dropped enrollments stay dropped');
});
