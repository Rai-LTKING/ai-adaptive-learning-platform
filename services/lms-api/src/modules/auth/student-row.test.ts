import test from 'node:test';
import assert from 'node:assert/strict';
import { studentCodeError, validateStudentRow } from './student-row';

test('accepts a well-formed row and normalises it', () => {
  assert.deepEqual(validateStudentRow({ student_code: ' 22692271 ', full_name: '  Nguyễn   Văn An ', email: ' An@LMS.edu.vn ' }), {
    ok: true,
    studentCode: '22692271',
    fullName: 'Nguyễn Văn An',
    email: 'an@lms.edu.vn',
  });
  assert.deepEqual(validateStudentRow({ student_code: '26999901', full_name: 'Trần Bình' }), {
    ok: true,
    studentCode: '26999901',
    fullName: 'Trần Bình',
    email: null,
  });
});

test('rejects junk lines that previously became accounts', () => {
  // A CSV line "abc" was parsed as code "abc" and name "abc".
  const junk = validateStudentRow({ student_code: 'abc', full_name: 'abc' });
  assert.equal(junk.ok, false);
  assert.match((junk as { reason: string }).reason, /8 chữ số/);
});

test('rejects bad codes, names and emails with a readable reason', () => {
  const cases: Array<[Record<string, unknown>, RegExp]> = [
    [{ student_code: '', full_name: 'An' }, /Thiếu mã/],
    [{ student_code: '2269227', full_name: 'An' }, /8 chữ số/],
    [{ student_code: '226922711', full_name: 'An' }, /8 chữ số/],
    [{ student_code: '2269A271', full_name: 'An' }, /8 chữ số/],
    [{ student_code: '22692271', full_name: '' }, /Thiếu họ tên/],
    [{ student_code: '22692271', full_name: '12345' }, /Họ tên/],
    [{ student_code: '22692271', full_name: 'A' }, /Họ tên/],
    [{ student_code: '22692271', full_name: 'An', email: 'not-an-email' }, /Email/],
  ];
  for (const [row, reason] of cases) {
    const result = validateStudentRow(row);
    assert.equal(result.ok, false, JSON.stringify(row));
    assert.match((result as { reason: string }).reason, reason);
  }
});

test('studentCodeError only accepts exactly eight digits', () => {
  assert.equal(studentCodeError('26123456'), null);
  assert.notEqual(studentCodeError('GV202601'), null);
});
