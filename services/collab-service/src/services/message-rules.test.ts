import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOutgoingMessage, MAX_MESSAGE_LENGTH, replyInSameRoom } from './message-rules';

test('clients can only send text, images, files and voice notes', () => {
  assert.deepEqual(checkOutgoingMessage({ message: 'xin chào' }), { ok: true, type: 'TEXT' });
  assert.deepEqual(checkOutgoingMessage({ fileUrl: 'https://res.cloudinary.com/x/a.png', type: 'IMAGE' }), { ok: true, type: 'IMAGE' });
  assert.deepEqual(checkOutgoingMessage({ message: 'Ghi âm', fileUrl: 'https://res.cloudinary.com/x/a.webm', type: 'AUDIO' }), { ok: true, type: 'AUDIO' });
  assert.equal(checkOutgoingMessage({ message: 'x', type: 'SYSTEM' }).ok, false);
  assert.equal(checkOutgoingMessage({ message: 'x', type: 'POLL' }).ok, false);
  assert.equal(checkOutgoingMessage({ message: '   ' }).ok, false);
  assert.equal(checkOutgoingMessage({ message: 'a'.repeat(MAX_MESSAGE_LENGTH + 1) }).ok, false);
  assert.equal(checkOutgoingMessage({ fileUrl: 'javascript:alert(1)', type: 'FILE' }).ok, false);
  assert.equal(checkOutgoingMessage({ message: 'x', type: 'FILE' }).ok, false);
});

test('replies must stay in the same room', () => {
  const reply = { conversation_id: 'c1', workspace_id: null, channel_id: null };
  assert.equal(replyInSameRoom(reply, { conversationId: 'c1' }), true);
  assert.equal(replyInSameRoom(reply, { conversationId: 'c2' }), false);
  assert.equal(replyInSameRoom({ conversation_id: null, workspace_id: 'w', channel_id: 'ch1' }, { workspaceId: 'w', channelId: 'ch2' }), false);
  assert.equal(replyInSameRoom(null, { conversationId: 'c1' }), false);
});
