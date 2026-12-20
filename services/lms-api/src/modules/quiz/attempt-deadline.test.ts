import assert from 'node:assert/strict';
import test from 'node:test';
import { attemptDeadline, DEADLINE_GRACE_MS, isPastDeadline } from './attempt-deadline';

const start = new Date('2026-12-20T08:00:00.000Z');

test('deadline is the start time plus the time limit in minutes', () => {
  assert.equal(attemptDeadline(start, 45)?.toISOString(), '2026-12-20T08:45:00.000Z');
});

test('no time limit means no deadline', () => {
  for (const limit of [0, -5, null, undefined]) assert.equal(attemptDeadline(start, limit), null);
});

test('accepts work until the grace period ends, then rejects it', () => {
  const deadline = attemptDeadline(start, 15)!;
  const at = (ms: number) => new Date(deadline.getTime() + ms);
  assert.equal(isPastDeadline(deadline, at(-1)), false);
  assert.equal(isPastDeadline(deadline, at(DEADLINE_GRACE_MS)), false);
  assert.equal(isPastDeadline(deadline, at(DEADLINE_GRACE_MS + 1)), true);
});

test('attempts created before the column existed are never treated as expired', () => {
  assert.equal(isPastDeadline(null, new Date('2030-01-01T00:00:00.000Z')), false);
});
