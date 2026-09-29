import assert from 'node:assert/strict';
import test from 'node:test';
import { mapLimited } from './limited-map';

test('parallel tasks preserve result order and enforce a concurrency cap', async () => {
  let active = 0;
  let peak = 0;
  const result = await mapLimited([1, 2, 3, 4, 5], 2, async (value) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, value % 2 ? 5 : 1));
    active--;
    return value * 2;
  });
  assert.deepEqual(result, [2, 4, 6, 8, 10]);
  assert.equal(peak, 2);
});

test('a failure waits for running tasks before rejecting', async () => {
  let finished = false;
  await assert.rejects(mapLimited([1, 2, 3], 2, async (value) => {
    if (value === 1) throw new Error('Docker unavailable');
    await new Promise((resolve) => setTimeout(resolve, 10));
    finished = true;
    return value;
  }), /Docker unavailable/);
  assert.equal(finished, true);
});

test('invalid concurrency is rejected', async () => {
  await assert.rejects(mapLimited([1], 0, async (value) => value), RangeError);
});
