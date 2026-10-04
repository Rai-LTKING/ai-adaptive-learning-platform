import assert from 'node:assert/strict';
import test from 'node:test';
import { filterStudentRows, formatMinutes, formatRelativeTime, mergeStudentRow, prependFeed, sortStudentRows } from './analytics-format.ts';
import type { FeedItem, StudentMetrics, StudentRow } from './analytics-types.ts';

const metrics = (overrides: Partial<StudentMetrics> = {}): StudentMetrics => ({
  id: 'm', user_id: 'u1', course_id: 'c', engagement_score: 50, engagement_level: 'MEDIUM', engagement_breakdown: null,
  progress_percentage: 40, expected_progress: 50, avg_score: 7, on_time_rate: 1, submitted_count: 1, due_count: 1,
  active_days_14d: 3, active_minutes_14d: 90, last_active_at: '2026-10-05T00:00:00.000Z', computed_at: '2026-10-05T00:00:00.000Z',
  updated_at: '2026-10-05T00:00:00.000Z', ...overrides,
});

const row = (id: string, name: string, overrides: Partial<StudentRow> = {}): StudentRow => ({
  student: { id, full_name: name, student_code: id.toUpperCase(), avatar_url: null },
  enrollment: { status: 'ACTIVE', enrolled_at: '2026-09-01T00:00:00.000Z' },
  progress_percentage: 40,
  metrics: metrics({ user_id: id }),
  inactive_days: 0,
  behind_schedule: false,
  ...overrides,
});

test('formats minutes and relative times in Vietnamese', () => {
  assert.equal(formatMinutes(45), '45 phút');
  assert.equal(formatMinutes(120), '2 giờ');
  assert.equal(formatMinutes(135), '2 giờ 15 phút');
  const now = new Date('2026-10-05T12:00:00Z').getTime();
  assert.equal(formatRelativeTime(null, now), 'Chưa hoạt động');
  assert.equal(formatRelativeTime('2026-10-05T11:59:40Z', now), 'Vừa xong');
  assert.equal(formatRelativeTime('2026-10-05T11:30:00Z', now), '30 phút trước');
  assert.equal(formatRelativeTime('2026-10-03T12:00:00Z', now), '2 ngày trước');
});

test('realtime updates replace the row but never with an older snapshot', () => {
  const rows = [row('u1', 'An'), row('u2', 'Bình')];
  const now = new Date('2026-10-05T12:00:00Z').getTime();
  const newer = mergeStudentRow(rows, { student: rows[0].student, metrics: metrics({ engagement_score: 80, progress_percentage: 10, updated_at: '2026-10-05T10:00:00.000Z' }) }, now);
  assert.equal(newer[0].metrics?.engagement_score, 80);
  assert.equal(newer[0].behind_schedule, true); // 10 - 50 < -20
  const stale = mergeStudentRow(newer, { student: rows[0].student, metrics: metrics({ engagement_score: 5, updated_at: '2026-10-05T09:00:00.000Z' }) }, now);
  assert.equal(stale[0].metrics?.engagement_score, 80);
  const added = mergeStudentRow(rows, { student: { id: 'u3', full_name: 'Cường', student_code: null, avatar_url: null }, metrics: metrics({ user_id: 'u3' }) }, now);
  assert.equal(added.length, 3);
});

test('the activity feed drops duplicates and keeps newest first', () => {
  const item = (id: string, at: string): FeedItem => ({ event_id: id, event_type: 'LESSON_VIEW', occurred_at: at, student: { id: 'u', full_name: 'An', student_code: null, avatar_url: null }, entity: { type: 'LESSON', id: 'l', title: 'Bài 1' }, detail: {} });
  let feed = prependFeed([], item('a', '2026-10-05T10:00:00Z'));
  feed = prependFeed(feed, item('b', '2026-10-05T11:00:00Z'));
  feed = prependFeed(feed, item('a', '2026-10-05T10:00:00Z'));
  feed = prependFeed(feed, item('c', '2026-10-05T09:00:00Z'), 2);
  assert.deepEqual(feed.map((entry) => entry.event_id), ['b', 'a']);
});

test('filters and sorts the student table', () => {
  const rows = [
    row('u1', 'An', { progress_percentage: 90, metrics: metrics({ user_id: 'u1', engagement_score: 20, engagement_level: 'LOW' }) }),
    row('u2', 'Bình', { progress_percentage: 30, behind_schedule: true, inactive_days: 9 }),
    row('u3', 'Cường', { progress_percentage: 60, metrics: null, inactive_days: null }),
  ];
  assert.deepEqual(filterStudentRows(rows, 'low', new Set()).map((r) => r.student.id), ['u1', 'u3']);
  assert.deepEqual(filterStudentRows(rows, 'behind', new Set()).map((r) => r.student.id), ['u2']);
  assert.deepEqual(filterStudentRows(rows, 'inactive', new Set()).map((r) => r.student.id), ['u2', 'u3']);
  assert.deepEqual(filterStudentRows(rows, 'online', new Set(['u3'])).map((r) => r.student.id), ['u3']);
  assert.deepEqual(filterStudentRows(rows, 'all', new Set(), 'bình').map((r) => r.student.id), ['u2']);
  assert.deepEqual(sortStudentRows(rows, 'progress', 'desc').map((r) => r.student.id), ['u1', 'u3', 'u2']);
  assert.deepEqual(sortStudentRows(rows, 'engagement', 'asc').map((r) => r.student.id), ['u3', 'u1', 'u2']);
});
