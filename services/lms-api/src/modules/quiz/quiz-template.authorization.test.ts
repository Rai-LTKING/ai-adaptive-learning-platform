import assert from 'node:assert/strict';
import test from 'node:test';
import { Role } from '@prisma/client';
import { canManageQuizTemplate } from './quiz-template.authorization';

test('only the template owner or an administrator can change sharing settings', () => {
  assert.equal(canManageQuizTemplate(Role.INSTRUCTOR, 'owner', 'owner'), true);
  assert.equal(canManageQuizTemplate(Role.ADMIN, 'admin', 'owner'), true);
  assert.equal(canManageQuizTemplate(Role.INSTRUCTOR, 'other', 'owner'), false);
  assert.equal(canManageQuizTemplate(Role.STUDENT, 'owner', 'owner'), false);
});
