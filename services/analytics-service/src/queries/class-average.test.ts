import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_CLASS_SIZE_FOR_AVERAGE, summarizeClasses } from './student-queries';

const enroll = (course_id: string, n: number, progress = 50) =>
  Array.from({ length: n }, (_, i) => ({ course_id, user_id: `${course_id}-u${i}`, progress_percentage: progress }));

test('class averages for several courses from one batch', () => {
  const enrollments = [...enroll('c1', 5, 40), ...enroll('c2', MIN_CLASS_SIZE_FOR_AVERAGE - 1)];
  const metrics = [
    { course_id: 'c1', user_id: 'c1-u0', engagement_score: 80, active_minutes_14d: 100 },
    { course_id: 'c1', user_id: 'c1-u1', engagement_score: 20, active_minutes_14d: 50 },
    { course_id: 'c1', user_id: 'dropped-student', engagement_score: 100, active_minutes_14d: 999 },
  ];
  const result = summarizeClasses(enrollments, metrics);
  assert.deepEqual(result.get('c1'), { students: 5, progress_percentage: 40, engagement_score: 20, active_minutes_14d: 30 });
  assert.equal(result.get('c2'), null, 'small classes stay hidden');
  assert.equal(result.has('c3'), false);
});
