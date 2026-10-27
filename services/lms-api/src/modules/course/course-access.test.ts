import test from 'node:test';
import assert from 'node:assert/strict';
import { EnrollmentStatus, Role } from '@prisma/client';
import { courseAccessDecision } from './course-access';

const course = { id: 'c1', instructor_id: 'gv1', status: 'PUBLISHED', is_private: false };

test('instructor of the course and admins manage it', () => {
  assert.equal(courseAccessDecision(course, { id: 'gv1', role: Role.INSTRUCTOR }, null).manage, true);
  assert.equal(courseAccessDecision(course, { id: 'ad', role: Role.ADMIN }, null).manage, true);
  assert.equal(courseAccessDecision(course, { id: 'gv2', role: Role.INSTRUCTOR }, null).manage, false);
});

test('only active or completed enrollments count as learning', () => {
  const sv = { id: 'sv', role: Role.STUDENT };
  assert.equal(courseAccessDecision(course, sv, EnrollmentStatus.ACTIVE).learn, true);
  assert.equal(courseAccessDecision(course, sv, EnrollmentStatus.COMPLETED).learn, true);
  assert.equal(courseAccessDecision(course, sv, EnrollmentStatus.DROPPED).learn, false);
  assert.equal(courseAccessDecision(course, sv, null).learn, false);
});

test('drafts and private courses are hidden from outsiders', () => {
  const outsider = { id: 'sv', role: Role.STUDENT };
  assert.equal(courseAccessDecision(course, outsider, null).preview, true);
  assert.equal(courseAccessDecision({ ...course, status: 'DRAFT' }, outsider, null).preview, false);
  assert.equal(courseAccessDecision({ ...course, is_private: true }, outsider, null).preview, false);
  assert.equal(courseAccessDecision({ ...course, is_private: true }, outsider, EnrollmentStatus.ACTIVE).preview, true);
  assert.equal(courseAccessDecision({ ...course, status: 'DRAFT' }, null, null).preview, false);
});
