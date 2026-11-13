import test from 'node:test';
import assert from 'node:assert/strict';
import { attendedMinutes, joinWindow, meetingLink, sessionDurationMinutes, summarizeAttendance } from './attendance';

const session = { start_time: new Date('2026-11-12T08:00:00Z'), end_time: new Date('2026-11-12T10:00:00Z') };
const at = (hhmm: string) => new Date(`2026-11-12T${hhmm}:00Z`);

test('join window opens 15 minutes early and closes at the end of the session', () => {
  assert.equal(joinWindow(session, at('07:40')), 'TOO_EARLY');
  assert.equal(joinWindow(session, at('07:45')), 'OPEN');
  assert.equal(joinWindow(session, at('09:59')), 'OPEN');
  assert.equal(joinWindow(session, at('10:01')), 'ENDED');
});

test('meeting link prefers meeting_url and accepts a URL stored as location', () => {
  assert.equal(meetingLink({ meeting_url: 'https://meet.jit.si/abc', location_or_url: 'Phòng A1' }), 'https://meet.jit.si/abc');
  assert.equal(meetingLink({ meeting_url: null, location_or_url: ' https://zoom.us/j/1 ' }), 'https://zoom.us/j/1');
  assert.equal(meetingLink({ meeting_url: '', location_or_url: 'Phòng A1' }), null);
});

test('duration is clipped to the session and an open log counts until now or the end', () => {
  assert.equal(sessionDurationMinutes({ user_id: 'u', joined_at: at('07:50'), left_at: at('08:30') }, session, at('08:30')), 30);
  assert.equal(sessionDurationMinutes({ user_id: 'u', joined_at: at('09:30'), left_at: null }, session, at('09:45')), 15);
  assert.equal(sessionDurationMinutes({ user_id: 'u', joined_at: at('09:30'), left_at: null }, session, at('12:00')), 30);
  assert.equal(sessionDurationMinutes({ user_id: 'u', joined_at: at('07:00'), left_at: at('07:50') }, session, at('12:00')), 0);
});

test('overlapping joins (two tabs, rejoin) are not counted twice', () => {
  const logs = [
    { user_id: 'u', joined_at: at('08:00'), left_at: at('09:00') },
    { user_id: 'u', joined_at: at('08:30'), left_at: at('09:15') },
    { user_id: 'u', joined_at: at('09:45'), left_at: at('10:30') },
  ];
  assert.equal(attendedMinutes(logs, session, at('12:00')), 75 + 15);
});

test('summary marks present, late and absent students', () => {
  const students = [
    { id: 'a', full_name: 'An', email: 'a@x' },
    { id: 'b', full_name: 'Bình', email: 'b@x' },
    { id: 'c', full_name: 'Chi', email: 'c@x' },
  ];
  const logs = [
    { user_id: 'a', joined_at: at('08:05'), left_at: at('10:00') },
    { user_id: 'b', joined_at: at('08:40'), left_at: null },
  ];
  const summary = summarizeAttendance(students, logs, session, at('12:00'));
  assert.equal(summary.total_students, 3);
  assert.deepEqual([summary.present, summary.late, summary.absent], [1, 1, 1]);
  assert.equal(summary.session_minutes, 120);
  assert.deepEqual(summary.rows.map((r) => [r.user_id, r.status, r.attended_minutes]), [
    ['c', 'ABSENT', 0],
    ['b', 'LATE', 80],
    ['a', 'PRESENT', 115],
  ]);
});
