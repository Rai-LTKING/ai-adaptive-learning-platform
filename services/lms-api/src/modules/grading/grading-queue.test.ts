import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGradingQueue } from './grading-queue';

const courses = [
  { id: 'c1', title: 'Cơ sở dữ liệu', course_code: 'IT3090' },
  { id: 'c2', title: 'Mạng máy tính', course_code: 'NT1050' },
];
const assignments = [
  { id: 'a1', title: 'BT1', course_id: 'c1', due_date: new Date('2026-10-20'), max_score: 10, pending: 3 },
  { id: 'a2', title: 'BT2', course_id: 'c2', due_date: new Date('2026-10-10'), max_score: 10, pending: 1 },
  { id: 'a3', title: 'BT3', course_id: 'c1', due_date: new Date('2026-10-01'), max_score: 10, pending: 0 },
  { id: 'a4', title: 'Khóa khác', course_id: 'c9', due_date: new Date('2026-10-01'), max_score: 10, pending: 5 },
];
const quizzes = [
  { id: 'q1', title: 'Giữa kỳ', course_id: 'c1', pending: 2 },
  { id: 'q2', title: 'Cuối kỳ', course_id: 'c2', pending: 7 },
  { id: 'q3', title: 'Đã chấm xong', course_id: 'c2', pending: 0 },
];

test('queue keeps pending items of the instructor courses, oldest deadline first', () => {
  const queue = buildGradingQueue(courses, assignments, quizzes);
  assert.deepEqual(queue.assignments.map((a) => a.assignment.id), ['a2', 'a1'], 'graded and foreign-course items are dropped');
  assert.deepEqual(queue.assignments[0].course, courses[1]);
  assert.deepEqual(queue.quizzes.map((q) => q.quiz.id), ['q2', 'q1'], 'quizzes with most waiting attempts first');
  assert.deepEqual(queue.totals, { assignments: 4, quizzes: 9 });
  assert.equal('pending' in queue.assignments[0].assignment, false);
});

test('course filter narrows both lists', () => {
  const queue = buildGradingQueue(courses, assignments, quizzes, 'c1');
  assert.deepEqual(queue.assignments.map((a) => a.assignment.id), ['a1']);
  assert.deepEqual(queue.quizzes.map((q) => q.quiz.id), ['q1']);
  assert.deepEqual(queue.totals, { assignments: 3, quizzes: 2 });
});
