import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingReminders, reminderLink, timeLeftLabel, type DeadlineItem } from './deadline-reminders';

const now = new Date('2026-11-29T00:00:00.000Z');
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);

const assignment: DeadlineItem = { kind: 'ASSIGNMENT', id: 'a1', title: 'REST API', courseId: 'c1', courseTitle: 'Web', dueAt: hours(12) };
const quiz: DeadlineItem = { kind: 'QUIZ', id: 'q1', title: 'Quiz 1', courseId: 'c1', courseTitle: 'Web', dueAt: hours(2.5) };

test('time left reads naturally in Vietnamese', () => {
  assert.equal(timeLeftLabel(hours(12), now), '12 giờ');
  assert.equal(timeLeftLabel(hours(3 + 20 / 60), now), '3 giờ 20 phút');
  assert.equal(timeLeftLabel(hours(0.75), now), '45 phút');
  assert.equal(timeLeftLabel(hours(0), now), '1 phút');
});

test('links match the web routes the app already maps', () => {
  assert.equal(reminderLink(assignment), '/courses/c1?tab=assignments&assignmentId=a1');
  assert.equal(reminderLink(quiz), '/courses/c1/quiz/q1');
});

test('reminds every enrolled student who has not submitted, once', () => {
  const enrolled = new Map([['c1', ['s1', 's2', 's3']]]);
  const done = new Set(['ASSIGNMENT:a1:s2', 'QUIZ:q1:s1']);
  const sent = new Set([`s3 ${reminderLink(assignment)}`]);
  const out = pendingReminders({ items: [assignment, quiz], enrolled, done, sent, now });
  assert.deepEqual(
    out.map((r) => `${r.userId} ${r.type} ${r.title}`),
    [
      's1 ASSIGNMENT_DUE Còn 12 giờ là hết hạn nộp bài tập',
      's2 REMINDER Còn 2 giờ 30 phút là hết hạn làm bài kiểm tra',
      's3 REMINDER Còn 2 giờ 30 phút là hết hạn làm bài kiểm tra',
    ],
  );
});

test('skips deadlines outside the 12 hour window', () => {
  const enrolled = new Map([['c1', ['s1']]]);
  const items = [{ ...assignment, dueAt: hours(13) }, { ...quiz, dueAt: hours(-1) }];
  assert.deepEqual(pendingReminders({ items, enrolled, done: new Set(), sent: new Set(), now }), []);
});
