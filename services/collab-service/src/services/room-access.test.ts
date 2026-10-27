import test from 'node:test';
import assert from 'node:assert/strict';
import { revokeRoomAccess, roomsRevokedBySync, trackAccessCache } from './room-access';

test('removed members leave the room and lose cached access', () => {
  const forgotten: string[] = [];
  const untrack = trackAccessCache('u1', { forget: (key: string) => forgotten.push(key) > 0 });
  const left: { room: string; rooms: string[] }[] = [];
  const io = { in: (room: string) => ({ socketsLeave: (rooms: string[]) => left.push({ room, rooms }) }) } as any;

  revokeRoomAccess(io, 'u1', ['workspace:w1', null, 'conv:c1']);
  assert.deepEqual(forgotten, ['workspace:w1', 'conv:c1']);
  assert.deepEqual(left, [{ room: 'user:u1', rooms: ['workspace:w1', 'conv:c1'] }]);

  untrack();
  revokeRoomAccess(io, 'u1', ['workspace:w2']);
  assert.deepEqual(forgotten, ['workspace:w1', 'conv:c1']);
});

test('sync events from lms-api map to rooms to revoke', () => {
  assert.deepEqual(roomsRevokedBySync('member_removed', { workspaceId: 'w', userId: 'u' }), { userId: 'u', rooms: ['workspace:w'] });
  assert.deepEqual(roomsRevokedBySync('conversation_member_removed', { conversationId: 'c', userId: 'u' }), { userId: 'u', rooms: ['conv:c'] });
  assert.equal(roomsRevokedBySync('member_added', { workspaceId: 'w', userId: 'u' }), null);
  assert.equal(roomsRevokedBySync('member_removed', null), null);
});
