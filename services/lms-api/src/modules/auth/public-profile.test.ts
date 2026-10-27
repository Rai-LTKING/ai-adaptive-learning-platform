import test from 'node:test';
import assert from 'node:assert/strict';
import { profileFor } from './public-profile';

const student = {
  id: 'sv1', role: 'STUDENT', full_name: 'Nguyễn Văn A', email: 'a@x.vn', student_code: '22692271', phone: '090', date_of_birth: '2004-01-01',
  address: 'HCM', password_hash: 'hash', is_locked: false, lock_reason: null, student: { student_code: '22692271', major: 'KTPM', class_name: 'DHKTPM18A' },
  enrollments: [{ course: { id: 'c1' } }],
};
const instructor = {
  id: 'gv1', role: 'INSTRUCTOR', full_name: 'GV', email: 'gv@x.vn', phone: '091', password_hash: 'h',
  instructed_courses: [{ id: 'c1', status: 'PUBLISHED', is_private: false }, { id: 'c2', status: 'DRAFT', is_private: false }, { id: 'c3', status: 'PUBLISHED', is_private: true }],
};

test('students see a classmate without contact details or courses', () => {
  const view = profileFor(student, { id: 'sv2', role: 'STUDENT' });
  assert.equal(view.full_name, 'Nguyễn Văn A');
  for (const field of ['email', 'student_code', 'phone', 'date_of_birth', 'address', 'password_hash', 'is_locked', 'enrollments']) assert.equal(field in view, false, field);
  assert.deepEqual(view.student, { major: 'KTPM', class_name: 'DHKTPM18A' });
});

test('instructors see the student code; enrolments only for their own students', () => {
  const other = profileFor(student, { id: 'gv9', role: 'INSTRUCTOR' });
  assert.equal(other.student_code, '22692271');
  assert.equal('enrollments' in other, false);
  assert.equal('phone' in other, false);
  assert.ok(profileFor(student, { id: 'gv1', role: 'INSTRUCTOR' }, { viewerTeachesTarget: true }).enrollments);
});

test('instructor profiles list only public published courses', () => {
  const view = profileFor(instructor, { id: 'sv1', role: 'STUDENT' });
  assert.deepEqual(view.instructed_courses.map((c: { id: string }) => c.id), ['c1']);
  assert.equal(view.email, 'gv@x.vn');
  assert.equal('phone' in view, false);
});

test('admins and the owner see everything except the password hash', () => {
  assert.equal(profileFor(student, { id: 'ad', role: 'ADMIN' }).phone, '090');
  assert.equal(profileFor(student, { id: 'sv1', role: 'STUDENT' }).phone, '090');
  assert.equal('password_hash' in profileFor(student, { id: 'sv1', role: 'STUDENT' }), false);
});
