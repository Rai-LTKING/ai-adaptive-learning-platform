import assert from 'node:assert/strict';
import test from 'node:test';
import { Role, TemplateStatus } from '@prisma/client';
import { canChangeTemplateStatus, canManageQuizTemplate, quizTemplateReadWhere, quizTemplateScopeWhere } from './quiz-template.authorization';

test('only the template owner or an administrator can change sharing settings', () => {
  assert.equal(canManageQuizTemplate(Role.INSTRUCTOR, 'owner', 'owner'), true);
  assert.equal(canManageQuizTemplate(Role.ADMIN, 'admin', 'owner'), true);
  assert.equal(canManageQuizTemplate(Role.INSTRUCTOR, 'other', 'owner'), false);
  assert.equal(canManageQuizTemplate(Role.STUDENT, 'owner', 'owner'), false);
});

test('shared template scope includes public templates only, not direct grants or link-only templates', () => {
  const where = quizTemplateScopeWhere('shared', 'viewer');
  assert.deepEqual(where, {
    AND: [
      { owner_id: { not: 'viewer' } },
      { visibility: 'PUBLIC' },
    ],
  });
  assert.deepEqual(quizTemplateScopeWhere('available', 'viewer'), { OR: [{ owner_id: 'viewer' }, { visibility: 'PUBLIC' }] });
  assert.deepEqual(quizTemplateScopeWhere('mine', 'viewer'), { owner_id: 'viewer' });
  assert.deepEqual(quizTemplateScopeWhere('removed', 'viewer'), { owner_id: 'viewer', status: TemplateStatus.REMOVED });
});

test('private templates are owner-only and restricted templates require a valid link token', () => {
  const now = new Date('2026-09-25T00:00:00.000Z');
  assert.deepEqual(quizTemplateReadWhere('viewer'), {
    OR: [{ owner_id: 'viewer' }, { visibility: 'PUBLIC' }],
  });
  assert.deepEqual(quizTemplateReadWhere('viewer', 'hashed-link', now), {
    OR: [
      { owner_id: 'viewer' },
      { visibility: 'PUBLIC' },
      { visibility: 'RESTRICTED', access_entries: { some: {
        link_token_hash: 'hashed-link', revoked_at: null,
        OR: [{ expires_at: null }, { expires_at: { gt: now } }],
      } } },
    ],
  });
});

test('templates can be removed and restored without bypassing moderation', () => {
  assert.equal(canChangeTemplateStatus(TemplateStatus.ACTIVE, 'remove'), true);
  assert.equal(canChangeTemplateStatus(TemplateStatus.REMOVED, 'restore'), true);
  assert.equal(canChangeTemplateStatus(TemplateStatus.HIDDEN, 'remove'), false);
  assert.equal(canChangeTemplateStatus(TemplateStatus.HIDDEN, 'restore'), false);
});
