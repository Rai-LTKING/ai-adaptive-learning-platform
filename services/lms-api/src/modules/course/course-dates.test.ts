import test from 'node:test';
import assert from 'node:assert/strict';
import { courseDatesInvalid } from './course-dates';

test('course dates: end before start is rejected, missing or same-day dates pass', () => {
  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
  assert.equal(courseDatesInvalid(day('2026-12-01'), day('2026-11-01')), true);
  assert.equal(courseDatesInvalid(day('2026-12-01'), day('2026-12-01')), false);
  assert.equal(courseDatesInvalid(day('2026-09-01'), day('2026-12-31')), false);
  assert.equal(courseDatesInvalid(null, day('2026-12-31')), false);
  assert.equal(courseDatesInvalid(day('2026-09-01'), null), false);
});
