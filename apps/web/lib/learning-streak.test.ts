import assert from 'node:assert/strict';
import test from 'node:test';
import { learningStreak, vnToday } from './learning-streak.ts';

const day = (date: string, active_minutes: number) => ({ date, active_minutes });

test('streak counts back from today while every day has study minutes', () => {
  assert.equal(learningStreak([day('2026-10-26', 5), day('2026-10-27', 12), day('2026-10-28', 3)], '2026-10-28'), 3);
});

test('a day not studied yet today keeps yesterday’s streak; a gap ends it', () => {
  assert.equal(learningStreak([day('2026-10-26', 5), day('2026-10-27', 12)], '2026-10-28'), 2);
  assert.equal(learningStreak([day('2026-10-25', 5), day('2026-10-27', 0)], '2026-10-28'), 0);
});

test('vnToday uses Vietnam time (UTC+7)', () => {
  assert.equal(vnToday(Date.UTC(2026, 9, 27, 18, 30)), '2026-10-28');
  assert.equal(vnToday(Date.UTC(2026, 9, 27, 16, 59)), '2026-10-27');
});
