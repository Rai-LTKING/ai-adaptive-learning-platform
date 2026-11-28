import test from 'node:test';
import assert from 'node:assert/strict';
import { courseCodePrefix, nextCourseCode } from './course-code';

test('course code prefix: initials without diacritics, max 3 letters, skips filler words', () => {
  assert.equal(courseCodePrefix('Mạng máy tính'), 'MMT');
  assert.equal(courseCodePrefix('Lập trình Python cho Khoa học dữ liệu'), 'LTP');
  assert.equal(courseCodePrefix('Đồ họa'), 'DH');
  assert.equal(courseCodePrefix('Kiến Trúc Microservices & Cloud-Native Systems'), 'KTM');
  assert.equal(courseCodePrefix('[TEST] Mạng máy tính nâng cao'), 'MMT');
  assert.equal(courseCodePrefix('(Học kỳ 2) [Lớp A] Cơ sở dữ liệu'), 'CSD');
  assert.equal(courseCodePrefix('Java'), 'MH');
  assert.equal(courseCodePrefix('  '), 'MH');
});

test('next course code: starts at 1001 and continues after the highest code with that prefix', () => {
  assert.equal(nextCourseCode('MMT', []), 'MMT1001');
  assert.equal(nextCourseCode('MMT', ['MMT1001', 'mmt1004', 'NT1050', null, 'MMTX1002']), 'MMT1005');
});
