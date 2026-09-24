import assert from 'node:assert/strict';
import test from 'node:test';
import { Role } from '@prisma/client';
import { canManageQuizTemplate, quizTemplateScopeWhere } from './quiz-template.authorization';

test('only the template owner or an administrator can change sharing settings', () => {
  assert.equal(canManageQuizTemplate(Role.INSTRUCTOR, 'owner', 'owner'), true);
  assert.equal(canManageQuizTemplate(Role.ADMIN, 'admin', 'owner'), true);
  assert.equal(canManageQuizTemplate(Role.INSTRUCTOR, 'other', 'owner'), false);
  assert.equal(canManageQuizTemplate(Role.STUDENT, 'owner', 'owner'), false);
});

test('shared template scope includes public and explicitly shared templates but excludes owned templates', () => {
  const where = quizTemplateScopeWhere('shared', 'viewer');
  assert.deepEqual(where, {
    AND: [
      { owner_id: { not: 'viewer' } },
      { OR: [{ visibility: 'PUBLIC' }, { access_entries: { some: { grantee_id: 'viewer', revoked_at: null } } }] },
    ],
  });
  assert.deepEqual(quizTemplateScopeWhere('mine', 'viewer'), { owner_id: 'viewer' });
});
