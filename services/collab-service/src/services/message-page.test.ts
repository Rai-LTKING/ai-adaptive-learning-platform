import test from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGE_PAGE_MAX, messagePage } from './message-page';

test('limit defaults, is capped and ignores junk', () => {
  assert.equal(messagePage({}).take, 60);
  assert.equal(messagePage({}, 50).take, 50);
  assert.equal(messagePage({ limit: '20' }).take, 20);
  assert.equal(messagePage({ limit: '100000' }).take, MESSAGE_PAGE_MAX);
  assert.equal(messagePage({ limit: '-5' }).take, 60);
  assert.equal(messagePage({ limit: 'abc' }).take, 60);
});

test('cursor uses sent_at with an id tie-break so same-millisecond messages are not skipped', () => {
  assert.equal(messagePage({ before: 'not-a-date' }).cursor, null);
  assert.deepEqual(messagePage({ before: '2026-10-27T10:00:00.000Z' }).cursor, { sent_at: { lt: new Date('2026-10-27T10:00:00.000Z') } });
  const at = new Date('2026-10-27T10:00:00.000Z');
  assert.deepEqual(messagePage({ before: at.toISOString(), beforeId: 'm-5' }).cursor, { OR: [{ sent_at: { lt: at } }, { sent_at: at, id: { lt: 'm-5' } }] });
});
