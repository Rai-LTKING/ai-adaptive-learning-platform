import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogScope } from './catalog-scope';

const student = { id: 's1', role: 'STUDENT' as const };
const instructor = { id: 'i1', role: 'INSTRUCTOR' as const };
const admin = { id: 'a1', role: 'ADMIN' as const };

test('public catalog shows only published, non-private courses', () => {
  assert.deepEqual(catalogScope(undefined, null), { ok: true, where: { status: 'PUBLISHED', is_private: false } });
  assert.deepEqual(catalogScope('PUBLISHED', student), { ok: true, where: { status: 'PUBLISHED', is_private: false } });
  assert.deepEqual(catalogScope('published', instructor), { ok: true, where: { status: 'PUBLISHED', is_private: false } });
});

test('admins see private published courses only when they ask for them', () => {
  assert.deepEqual(catalogScope('PUBLISHED', admin), { ok: true, where: { status: 'PUBLISHED', is_private: false } }, 'web home page keeps its public list');
  assert.deepEqual(catalogScope('PUBLISHED', admin, true), { ok: true, where: { status: 'PUBLISHED' } });
  assert.deepEqual(catalogScope('PUBLISHED', student, true), { ok: true, where: { status: 'PUBLISHED', is_private: false } }, 'flag is ignored for non-admins');
});

test('draft and archived listings need staff rights', () => {
  assert.equal(catalogScope('DRAFT', null).ok, false);
  assert.equal((catalogScope('DRAFT', null) as { status: number }).status, 401);
  assert.equal((catalogScope('DRAFT', student) as { status: number }).status, 403);
  assert.deepEqual(catalogScope('DRAFT', instructor), { ok: true, where: { status: 'DRAFT', instructor_id: 'i1' } }, 'instructors only see their own drafts');
  assert.deepEqual(catalogScope('ARCHIVED', admin), { ok: true, where: { status: 'ARCHIVED' } });
});

test('unknown status is a 400, not a database error', () => {
  assert.equal((catalogScope('DELETED', admin) as { status: number }).status, 400);
});
