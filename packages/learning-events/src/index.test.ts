import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LearningEvent,
  LearningEventPublisher,
  activityRoutingKey,
  buildLearningEvent,
  clientEventSchema,
  isMetricOnlyEvent,
  toActivityLogRow,
} from './index';

const userId = '7d6f1c1e-3f1c-4a52-9a52-6b1f0b7a1a11';
const courseId = '0b6f9a8e-2c1d-4f7a-8a3b-1c2d3e4f5a6b';

test('buildLearningEvent fills id, time, source and nullable fields', () => {
  const event = buildLearningEvent({ event_type: 'LESSON_COMPLETE', user_id: userId, actor_role: 'STUDENT', course_id: courseId, entity_type: 'LESSON', entity_id: courseId }, 'lms-api');
  assert.match(event.event_id, /^[0-9a-f-]{36}$/);
  assert.equal(event.source, 'lms-api');
  assert.ok(!Number.isNaN(Date.parse(event.occurred_at)));

  const login = buildLearningEvent({ event_type: 'LOGIN', user_id: userId, actor_role: 'STUDENT', entity_type: 'SYSTEM' }, 'lms-api');
  assert.equal(login.course_id, null);
  assert.equal(login.entity_id, null);
});

test('buildLearningEvent rejects unknown event types', () => {
  assert.throws(() => buildLearningEvent({ event_type: 'HACKED' as any, user_id: userId, actor_role: 'STUDENT', entity_type: 'SYSTEM' }, 'web'));
});

test('activityRoutingKey is lower-case entity and event', () => {
  assert.equal(activityRoutingKey({ entity_type: 'QUIZ', event_type: 'QUIZ_GRADED' }), 'activity.quiz.quiz_graded');
});

test('metric-only events are video heartbeats and presence pings', () => {
  assert.equal(isMetricOnlyEvent('VIDEO_WATCH'), true);
  assert.equal(isMetricOnlyEvent('PRESENCE_PING'), true);
  assert.equal(isMetricOnlyEvent('QUIZ_SUBMIT'), false);
});

test('client events cannot forge server-side business events', () => {
  assert.equal(clientEventSchema.safeParse({ event_type: 'MATERIAL_OPEN', course_id: courseId, entity_id: userId }).success, true);
  assert.equal(clientEventSchema.safeParse({ event_type: 'LESSON_COMPLETE', course_id: courseId, entity_id: userId }).success, false);
  assert.equal(clientEventSchema.safeParse({ event_type: 'QUIZ_GRADED', course_id: courseId, entity_id: userId }).success, false);
});

test('toActivityLogRow keeps the idempotency key and occurrence time', () => {
  const event = buildLearningEvent({ event_type: 'QUIZ_SUBMIT', user_id: userId, actor_role: 'STUDENT', course_id: courseId, entity_type: 'QUIZ', entity_id: courseId, occurred_at: '2026-10-05T03:00:00.000Z', metadata: { score: 8 } }, 'lms-api');
  const row = toActivityLogRow(event);
  assert.equal(row.event_id, event.event_id);
  assert.equal(row.course_id, courseId);
  assert.equal(row.created_at.toISOString(), '2026-10-05T03:00:00.000Z');
  assert.deepEqual(row.metadata, { score: 8 });
});

test('publisher writes business events to the fallback when the broker is down', async () => {
  const written: LearningEvent[] = [];
  const publisher = new LearningEventPublisher({
    url: 'amqp://guest:guest@127.0.0.1:1',
    source: 'lms-api',
    fallback: async (event) => { written.push(event); },
    logPrefix: '[test]',
  });
  const business = await publisher.publish({ event_type: 'ASSIGNMENT_SUBMIT', user_id: userId, actor_role: 'STUDENT', course_id: courseId, entity_type: 'ASSIGNMENT', entity_id: courseId });
  const metric = await publisher.publish({ event_type: 'VIDEO_WATCH', user_id: userId, actor_role: 'STUDENT', course_id: courseId, entity_type: 'LESSON', entity_id: courseId, metadata: { delta_seconds: 8 } });
  assert.equal(business, 'fallback');
  assert.equal(metric, 'dropped');
  assert.equal(written.length, 1);
  assert.equal(written[0].event_type, 'ASSIGNMENT_SUBMIT');
});
