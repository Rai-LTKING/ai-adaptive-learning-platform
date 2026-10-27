import assert from 'node:assert/strict';
import test from 'node:test';

import { fromLocalInput, localNowInput, toLocalInput } from './datetime.ts';

// Hàm đọc múi giờ lúc gọi, nên đặt ở đây là đủ (chạy trước mọi test).
process.env.TZ = 'Asia/Ho_Chi_Minh';

test('shows API times in local time, not UTC', () => {
  // 16:59 UTC = 23:59 giờ Việt Nam.
  assert.equal(toLocalInput('2026-10-27T16:59:00.000Z'), '2026-10-27T23:59');
  assert.equal(toLocalInput(null), '');
  assert.equal(toLocalInput('garbage'), '');
});

test('open and save three times keeps the same deadline', () => {
  let stored = '2026-10-27T16:59:00.000Z';
  for (let i = 0; i < 3; i += 1) stored = fromLocalInput(toLocalInput(stored))!;
  assert.equal(stored, '2026-10-27T16:59:00.000Z');
});

test('local input converts to UTC ISO', () => {
  assert.equal(fromLocalInput('2026-10-28T07:00'), '2026-10-28T00:00:00.000Z');
  assert.equal(fromLocalInput(''), null);
  assert.equal(fromLocalInput('28/10/2026'), null);
  assert.equal(localNowInput(new Date('2026-10-27T03:05:00Z')), '2026-10-27T10:05');
});
