import test from 'node:test';
import assert from 'node:assert/strict';
import { localDateKey, localMinuteKey, msUntilNext, windowStartKey } from './time';
import { dailyIncrementFor } from './store/daily-stats';

test('learning days follow Vietnam time, not UTC', () => {
  // 17:30 UTC ngày 5/10 = 00:30 ngày 6/10 giờ Việt Nam
  assert.equal(localDateKey(new Date('2026-10-05T17:30:00Z')), '2026-10-06');
  assert.equal(localDateKey(new Date('2026-10-05T16:59:00Z')), '2026-10-05');
  assert.equal(localMinuteKey(new Date('2026-10-05T17:30:00Z')), '202610060030');
});

test('a 14-day window includes today', () => {
  assert.equal(windowStartKey(new Date('2026-10-14T05:00:00Z'), 14), '2026-10-01');
});

test('nightly job waits until the next local run time', () => {
  // 00:00 giờ VN (17:00 UTC) -> 00:30 còn 30 phút
  assert.equal(msUntilNext('00:30', new Date('2026-10-05T17:00:00Z')), 30 * 60 * 1000);
  // 01:00 giờ VN -> 00:30 hôm sau còn 23 giờ 30 phút
  assert.equal(msUntilNext('00:30', new Date('2026-10-05T18:00:00Z')), (23 * 60 + 30) * 60 * 1000);
});

test('only student learning actions are counted in daily stats', () => {
  const courseId = 'c';
  assert.deepEqual(dailyIncrementFor({ event_type: 'LESSON_COMPLETE', actor_role: 'STUDENT', course_id: courseId }), { events: 1, lessons_completed: 1 });
  assert.equal(dailyIncrementFor({ event_type: 'LESSON_VIEW', actor_role: 'INSTRUCTOR', course_id: courseId }), null);
  assert.equal(dailyIncrementFor({ event_type: 'GRADE_RECORDED', actor_role: 'STUDENT', course_id: courseId }), null);
  assert.equal(dailyIncrementFor({ event_type: 'LOGIN', actor_role: 'STUDENT', course_id: null }), null);
  assert.deepEqual(dailyIncrementFor({ event_type: 'MESSAGE_SENT', actor_role: 'STUDENT', course_id: courseId }), { events: 1, collab_actions: 1 });
  assert.deepEqual(dailyIncrementFor({ event_type: 'VIDEO_WATCH', actor_role: 'STUDENT', course_id: courseId, metadata: { delta_seconds: 8 } }), { video_seconds: 8 });
  assert.deepEqual(dailyIncrementFor({ event_type: 'VIDEO_WATCH', actor_role: 'STUDENT', course_id: courseId, metadata: { delta_seconds: 9999 } }), { video_seconds: 120 });
});
