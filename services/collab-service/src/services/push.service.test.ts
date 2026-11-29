import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages, chunk, isExpoPushToken, messagePayload, messageRecipients, notificationPayload, staleTokens } from './push.service';

test('accepts only Expo push tokens', () => {
  assert.equal(isExpoPushToken('ExponentPushToken[abc123]'), true);
  assert.equal(isExpoPushToken('ExpoPushToken[xyz]'), true);
  assert.equal(isExpoPushToken('fcm-raw-token'), false);
  assert.equal(isExpoPushToken(42), false);
});

test('group messages show the group name and the sender, direct ones the sender', () => {
  const msg = { conversation_id: 'cv-1', type: 'TEXT', message: 'Tối nay   họp nha', user: { full_name: 'Trần Vy' } };
  assert.deepEqual(messagePayload(msg, { type: 'GROUP', title: 'Nhóm đồ án' }), {
    title: 'Nhóm đồ án',
    body: 'Trần Vy: Tối nay họp nha',
    channelId: 'messages',
    data: { href: '/chat/cv-1' },
  });
  assert.equal(messagePayload(msg, { type: 'DIRECT' }).title, 'Trần Vy');
  assert.equal(messagePayload({ ...msg, type: 'IMAGE', message: '' }, { type: 'DIRECT' }).body, 'Đã gửi một ảnh');
});

test('skips the sender, pending members and muted members (until the mute ends)', () => {
  const now = new Date('2026-11-29T10:00:00Z');
  const members = [
    { user_id: 'me', status: 'ACTIVE', is_muted: false, mute_until: null },
    { user_id: 'a', status: 'ACTIVE', is_muted: false, mute_until: null },
    { user_id: 'b', status: 'PENDING_APPROVAL', is_muted: false, mute_until: null },
    { user_id: 'c', status: 'ACTIVE', is_muted: true, mute_until: null },
    { user_id: 'd', status: 'ACTIVE', is_muted: true, mute_until: new Date('2026-11-29T09:00:00Z') },
  ];
  assert.deepEqual(messageRecipients(members, 'me', now), ['a', 'd']);
});

test('deadline reminders go to the high-priority reminders channel', () => {
  const n = { id: 'n1', title: 'Còn 12 giờ là hết hạn nộp bài tập', message: '…', type: 'ASSIGNMENT_DUE', link_url: '/courses/c1?tab=assignments&assignmentId=a1' };
  assert.equal(notificationPayload(n).channelId, 'reminders');
  assert.deepEqual(notificationPayload(n).data, { link_url: n.link_url, notification_id: 'n1' });
  assert.equal(notificationPayload({ ...n, type: 'ASSIGNMENT_GRADED' }).channelId, 'default');
});

test('builds one message per distinct device, clipped, in batches of 100', () => {
  const messages = buildMessages(['t1', 't1', 't2'], { title: 'x'.repeat(200), body: 'b', channelId: 'messages', data: {} });
  assert.equal(messages.length, 2);
  assert.equal(messages[0].title.length, 120);
  assert.equal(messages[0].priority, 'high');
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('drops tokens Expo reports as no longer registered', () => {
  const messages = [{ to: 't1' }, { to: 't2' }, { to: 't3' }];
  const tickets = [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'error', details: { error: 'MessageRateExceeded' } }];
  assert.deepEqual(staleTokens(messages, tickets), ['t2']);
});
