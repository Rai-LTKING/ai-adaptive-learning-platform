import assert from 'node:assert/strict';
import test from 'node:test';
import { attendanceCsv, attendanceRate, formatMinutes, jitsiEmbedUrl, jitsiRoom } from './class-attendance.ts';

test('only meet.jit.si links are embedded', () => {
  assert.equal(jitsiRoom('https://meet.jit.si/LMS_Course_123'), 'LMS_Course_123');
  assert.equal(jitsiRoom(' https://meet.jit.si/abc-1?x=1 '), 'abc-1');
  assert.equal(jitsiRoom('https://zoom.us/j/123'), null);
  assert.equal(jitsiRoom(null), null);
});

test('minutes are shown as hours and minutes', () => {
  assert.equal(formatMinutes(0), '0 phút');
  assert.equal(formatMinutes(45), '45 phút');
  assert.equal(formatMinutes(120), '2 giờ');
  assert.equal(formatMinutes(95), '1 giờ 35 phút');
});

test('attendance rate counts late students as attended', () => {
  assert.equal(attendanceRate({ total_students: 4, present: 2, late: 1 }), 75);
  assert.equal(attendanceRate({ total_students: 0, present: 0, late: 0 }), 0);
});

test('csv escapes commas and starts with a BOM', () => {
  const csv = attendanceCsv([
    { user_id: 'u', full_name: 'Nguyễn, An', email: 'a@x', student_code: '22692271', status: 'LATE', first_joined_at: null, last_left_at: null, join_count: 2, attended_minutes: 80 },
  ]);
  assert.ok(csv.startsWith('﻿MSSV,'));
  assert.match(csv, /22692271,"Nguyễn, An",a@x,Đi muộn,2,80/);
});

test('embedded Jitsi rooms use the Vietnamese interface', () => {
  assert.equal(jitsiEmbedUrl('LMS-428f11-9054'), 'https://meet.jit.si/LMS-428f11-9054?lang=vi');
});
