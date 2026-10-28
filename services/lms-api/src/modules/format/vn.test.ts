import test from 'node:test';
import assert from 'node:assert/strict';
import { formatVN, roundHalfUp } from './vn';

test('roundHalfUp rounds .5 up without binary float surprises', () => {
  assert.equal(Math.round(1.005 * 100) / 100, 1, 'the old way loses the half');
  assert.equal(roundHalfUp(1.005, 2), 1.01);
  assert.equal(roundHalfUp(8.125, 2), 8.13);
  assert.equal(roundHalfUp(7.45, 1), 7.5);
  assert.equal(roundHalfUp(6.666666, 2), 6.67);
  assert.equal(roundHalfUp(10, 2), 10);
  assert.equal(roundHalfUp(0, 1), 0);
});

test('formatVN shows Vietnam time even on a UTC server', () => {
  // 17:30 UTC = 00:30 ngày hôm sau ở Việt Nam.
  assert.equal(formatVN(new Date('2026-11-04T17:30:00Z')), '00:30 05/11');
  assert.equal(formatVN('2026-11-05T07:05:00Z'), '14:05 05/11');
});
