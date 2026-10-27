import test from 'node:test';
import assert from 'node:assert/strict';
import { directorySearch, directorySelect } from './user-directory';

test('students see no email or student codes of other users', () => {
  const select = directorySelect('STUDENT') as Record<string, boolean>;
  assert.equal(select.email, undefined);
  assert.equal(select.student_code, undefined);
  assert.equal(select.instructor_code, undefined);
  assert.equal(select.full_name, true);
});

test('students cannot search by partial email or code', () => {
  const where = JSON.stringify(directorySearch('STUDENT', '2269'));
  assert.doesNotMatch(where, /"email"/);
  assert.match(where, /"student_code":\{"equals":"2269"/);
});

test('staff keep full directory search', () => {
  const select = directorySelect('INSTRUCTOR') as Record<string, boolean>;
  assert.equal(select.email, true);
  assert.match(JSON.stringify(directorySearch('ADMIN', 'a@b')), /"email":\{"contains"/);
});
