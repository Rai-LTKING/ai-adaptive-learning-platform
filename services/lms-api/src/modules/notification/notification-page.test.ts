import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTIFICATION_PAGE_MAX, notificationPage } from './notification-page';

test('limit is defaulted and capped', () => {
  assert.equal(notificationPage({}).take, 30);
  assert.equal(notificationPage({ limit: '50' }).take, 50);
  assert.equal(notificationPage({ limit: '100000' }).take, NOTIFICATION_PAGE_MAX);
  assert.equal(notificationPage({ limit: '0' }).take, 30);
});

test('cursor pages by created_at with an id tie-break', () => {
  const at = new Date('2026-10-27T08:00:00.000Z');
  assert.equal(notificationPage({ before: 'nope' }).cursor, null);
  assert.deepEqual(notificationPage({ before: at.toISOString() }).cursor, { created_at: { lt: at } });
  assert.deepEqual(notificationPage({ before: at.toISOString(), before_id: 'n9' }).cursor, { OR: [{ created_at: { lt: at } }, { created_at: at, id: { lt: 'n9' } }] });
});
