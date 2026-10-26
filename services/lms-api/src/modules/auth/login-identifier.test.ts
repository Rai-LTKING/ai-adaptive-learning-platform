import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLoginLookup, loginNotFoundMessage } from './login-identifier';

test('an identifier with @ is looked up as a lowercase email', () => {
  const lookup = buildLoginLookup('  Student.One@IUH.edu.vn ');
  assert.equal(lookup.kind, 'EMAIL');
  assert.deepEqual(lookup.where, { email: 'student.one@iuh.edu.vn' });
});

test('a student code matches the user row and the student profile exactly', () => {
  const lookup = buildLoginLookup(' 21012345 ');
  assert.equal(lookup.kind, 'CODE');
  const or = (lookup.where.OR ?? []) as unknown[];
  assert.deepEqual(or[0], { student_code: '21012345' });
  assert.deepEqual(or[1], { student: { student_code: '21012345' } });
});

test('an instructor code matches case-insensitively on user and instructor profile', () => {
  const lookup = buildLoginLookup('gv202601');
  assert.equal(lookup.kind, 'CODE');
  const or = (lookup.where.OR ?? []) as unknown[];
  assert.deepEqual(or[2], { instructor_code: { equals: 'gv202601', mode: 'insensitive' } });
  assert.deepEqual(or[3], { instructor: { instructor_code: { equals: 'gv202601', mode: 'insensitive' } } });
  assert.equal(or.length, 4);
});

test('not-found messages never reveal which part was wrong', () => {
  assert.match(loginNotFoundMessage('EMAIL'), /Email hoặc mật khẩu/);
  assert.match(loginNotFoundMessage('CODE'), /giảng viên hoặc mật khẩu/);
});
