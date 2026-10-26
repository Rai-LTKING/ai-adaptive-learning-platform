import test from 'node:test';
import assert from 'node:assert/strict';
import { compareRisk, sumDailySeries } from './aggregate-queries';

const row = (date: string, minutes: number, extra: Partial<{ video_seconds: number; events: number; quiz_submits: number; assignment_submits: number; lessons_completed: number }> = {}) => ({
  date: new Date(`${date}T00:00:00.000Z`),
  active_minutes: minutes,
  video_seconds: extra.video_seconds ?? 0,
  events: extra.events ?? 1,
  lessons_completed: extra.lessons_completed ?? 0,
  quiz_submits: extra.quiz_submits ?? 0,
  assignment_submits: extra.assignment_submits ?? 0,
});

test('daily series sums every course per day and fills missing days', () => {
  const now = new Date('2026-10-27T05:00:00.000Z');
  const series = sumDailySeries([
    row('2026-10-27', 10, { quiz_submits: 1 }),
    row('2026-10-27', 5, { video_seconds: 900, assignment_submits: 1 }),
    row('2026-10-25', 20, { lessons_completed: 2 }),
    row('2026-10-01', 99),
  ], 3, now);
  assert.deepEqual(series.map((p) => p.date), ['2026-10-25', '2026-10-26', '2026-10-27']);
  assert.deepEqual(series[2], { date: '2026-10-27', active_minutes: 25, events: 2, lessons_completed: 0, submissions: 2 }, 'video minutes count when larger');
  assert.equal(series[1].active_minutes, 0);
  assert.equal(series[0].lessons_completed, 2);
});

test('risk ordering: higher dropout risk first, then longer inactivity', () => {
  const rows = [
    { id: 'a', dropout_risk: 0.7, inactive_days: 2 },
    { id: 'b', dropout_risk: 0.9, inactive_days: 1 },
    { id: 'c', dropout_risk: 0.7, inactive_days: 9 },
    { id: 'd', dropout_risk: null, inactive_days: null },
  ];
  assert.deepEqual([...rows].sort(compareRisk).map((r) => r.id), ['b', 'c', 'a', 'd']);
});
