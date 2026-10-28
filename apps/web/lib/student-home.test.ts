import assert from 'node:assert/strict';
import test from 'node:test';
import { greetingFor, pickResumeCourse, upcomingDeadlines } from './student-home.ts';

test('greeting follows Vietnam time', () => {
  assert.equal(greetingFor(Date.UTC(2026, 9, 28, 1, 0)), 'Chào buổi sáng'); // 08:00 VN
  assert.equal(greetingFor(Date.UTC(2026, 9, 28, 5, 0)), 'Chào buổi trưa'); // 12:00 VN
  assert.equal(greetingFor(Date.UTC(2026, 9, 28, 8, 0)), 'Chào buổi chiều'); // 15:00 VN
  assert.equal(greetingFor(Date.UTC(2026, 9, 28, 13, 0)), 'Chào buổi tối'); // 20:00 VN
});

test('resume course is the unfinished course opened most recently', () => {
  const pick = pickResumeCourse([
    { id: 'a', progress_percentage: 100, last_accessed_at: '2026-10-27T10:00:00Z' },
    { id: 'b', progress_percentage: 40, last_accessed_at: '2026-10-20T10:00:00Z' },
    { id: 'c', progress_percentage: 10, last_accessed_at: '2026-10-26T10:00:00Z' },
  ]);
  assert.equal(pick?.id, 'c');
  assert.equal(pickResumeCourse([{ progress_percentage: 100 }]), null);
});

test('upcoming deadlines keep unsubmitted items due within the window, nearest first', () => {
  const now = Date.UTC(2026, 9, 28);
  const day = 86_400_000;
  const at = (offset: number) => new Date(now + offset * day).toISOString();
  const events = [
    { id: '1', event_type: 'ASSIGNMENT_DEADLINE', start_time: at(5) },
    { id: '2', event_type: 'QUIZ_DEADLINE', start_time: at(1) },
    { id: '3', event_type: 'QUIZ_DEADLINE', start_time: at(2), metadata: { attempts_count: 1 } },
    { id: '4', event_type: 'ASSIGNMENT_DEADLINE', start_time: at(-1) },
    { id: '5', event_type: 'CLASS_SESSION', start_time: at(1) },
    { id: '6', event_type: 'ASSIGNMENT_DEADLINE', start_time: at(30) },
    { id: '1', event_type: 'ASSIGNMENT_DEADLINE', start_time: at(5) },
  ];
  assert.deepEqual(upcomingDeadlines(events, now).map((e) => e.id), ['2', '1']);
});
