import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationAccessDecision, createAccessCache, parentManagerDecision, workspaceAccessDecision } from './access.service';

const student = { id: 'u-1', role: 'STUDENT' };
const base = { user: student, createdBy: 'u-9', courseInstructorId: 'u-8', membership: null, parentManager: false };

test('workspace access: active members, creator, course instructor, admin and parent managers only', () => {
  assert.equal(workspaceAccessDecision(base), false);
  assert.equal(workspaceAccessDecision({ ...base, membership: { role: 'MEMBER', status: 'ACTIVE' } }), true);
  assert.equal(workspaceAccessDecision({ ...base, membership: { role: 'MEMBER', status: 'PENDING' } }), false, 'pending join requests cannot read');
  assert.equal(workspaceAccessDecision({ ...base, membership: { role: 'MEMBER', status: 'REMOVED' } }), false);
  assert.equal(workspaceAccessDecision({ ...base, createdBy: 'u-1' }), true);
  assert.equal(workspaceAccessDecision({ ...base, courseInstructorId: 'u-1' }), true);
  assert.equal(workspaceAccessDecision({ ...base, user: { id: 'u-1', role: 'ADMIN' } }), true);
  assert.equal(workspaceAccessDecision({ ...base, parentManager: true }), true);
});

test('parent manager: creator, course instructor, OWNER or DEPUTY of the parent workspace', () => {
  const p = { user: student, createdBy: 'x', courseInstructorId: 'y', membership: null };
  assert.equal(parentManagerDecision(p), false);
  assert.equal(parentManagerDecision({ ...p, membership: { role: 'MEMBER', status: 'ACTIVE' } }), false);
  assert.equal(parentManagerDecision({ ...p, membership: { role: 'DEPUTY', status: 'ACTIVE' } }), true);
  assert.equal(parentManagerDecision({ ...p, createdBy: 'u-1' }), true);
});

test('conversation access requires an ACTIVE membership', () => {
  assert.equal(conversationAccessDecision(null), false);
  assert.equal(conversationAccessDecision({ status: 'LEFT' }), false);
  assert.equal(conversationAccessDecision({ status: 'ACTIVE' }), true);
});

test('access cache remembers grants for the TTL but never caches a denial', async () => {
  let now = 0;
  const calls: string[] = [];
  let allow = false;
  const cache = createAccessCache(student, {
    workspace: async (id) => { calls.push(`w:${id}`); return allow; },
    conversation: async (id) => { calls.push(`c:${id}`); return allow; },
  }, 1000, () => now);

  assert.equal(await cache.workspace('w1'), false);
  allow = true;
  assert.equal(await cache.workspace('w1'), true, 'a denial is re-checked so a newly approved member gets in');
  assert.equal(await cache.workspace('w1'), true);
  assert.deepEqual(calls, ['w:w1', 'w:w1'], 'second grant is served from the cache');
  now = 1500;
  allow = false;
  assert.equal(await cache.workspace('w1'), false, 'expired grant is re-checked, removed members lose access');
  assert.equal(await cache.workspace(null), false);
});

test('a message or poll is reachable through either of its rooms', async () => {
  const cache = createAccessCache(student, {
    workspace: async (id) => id === 'w-ok',
    conversation: async (id) => id === 'c-ok',
  });
  assert.equal(await cache.room({ workspace_id: null, conversation_id: 'c-ok' }), true);
  assert.equal(await cache.room({ workspace_id: 'w-ok', conversation_id: 'c-no' }), true, 'mirrored default-channel message');
  assert.equal(await cache.room({ workspace_id: 'w-no', conversation_id: null }), false);
  assert.equal(await cache.room(null), false, 'unknown message');
});
