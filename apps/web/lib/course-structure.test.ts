import assert from 'node:assert/strict';
import test from 'node:test';
import {
  groupCourseContent,
  lessonNeighbors,
  materialKind,
  mergeCourseQuizzes,
  nextLessonId,
  submissionTimeline,
  upcomingDeadlines,
} from './course-structure.ts';

const lessons = [
  { id: 'l1', title: 'Bài 1', quizzes: [{ id: 'legacy', title: 'Quiz cũ' }] },
  { id: 'l2', title: 'Bài 2' },
  { id: 'l3', title: 'Bài 3' },
];

test('quizzes nested in lessons are merged and linked to their lesson', () => {
  const merged = mergeCourseQuizzes([{ id: 'q1', title: 'Quiz 1', lesson_id: 'l2' }, { id: 'legacy', title: 'Quiz cũ', lesson_id: null }], lessons);
  assert.deepEqual(merged.map((quiz) => [quiz.id, quiz.lesson_id]), [['q1', 'l2'], ['legacy', 'l1']]);
  assert.deepEqual(mergeCourseQuizzes(null, [{ id: 'l1', title: 'x', quizzes: [{ id: 'z', title: 'Z' }] }]).map((quiz) => quiz.lesson_id), ['l1']);
});

test('groups materials, quizzes and assignments under their lesson with the rest as general resources', () => {
  const grouped = groupCourseContent({
    lessons,
    materials: [{ id: 'm1', lesson_id: 'l1' }, { id: 'm2', lesson_id: null }, { id: 'm3', lesson_id: 'deleted-lesson' }],
    quizzes: [{ id: 'q1', lesson_id: 'l2' }, { id: 'q2' }],
    assignments: [
      { id: 'a2', lesson_id: 'l1', due_date: '2026-10-10T00:00:00Z' },
      { id: 'a1', lesson_id: 'l1', due_date: '2026-10-05T00:00:00Z' },
      { id: 'a3', lesson_id: null, due_date: null },
    ],
  });
  assert.deepEqual(grouped.sections.map((section) => [section.position, section.materials.map((m) => m.id), section.quizzes.map((q) => q.id), section.assignments.map((a) => a.id)]), [
    [1, ['m1'], [], ['a1', 'a2']],
    [2, [], ['q1'], []],
    [3, [], [], []],
  ]);
  assert.deepEqual(grouped.general.materials.map((m) => m.id), ['m2', 'm3'], 'items linked to a missing lesson fall back to general');
  assert.deepEqual(grouped.general.quizzes.map((q) => q.id), ['q2']);
  assert.deepEqual(grouped.general.assignments.map((a) => a.id), ['a3']);
});

test('finds the next lesson to study and a lesson neighbours', () => {
  assert.equal(nextLessonId(lessons, ['l1']), 'l2');
  assert.equal(nextLessonId(lessons, new Set(['l1', 'l2', 'l3'])), null);
  assert.deepEqual(lessonNeighbors(lessons, 'l2'), { position: 2, total: 3, previous: lessons[0], next: lessons[2] });
  assert.deepEqual(lessonNeighbors(lessons, 'l1').previous, null);
  assert.deepEqual(lessonNeighbors(lessons, 'l3').next, null);
});

test('lists upcoming deadlines, skipping past ones and submitted assignments', () => {
  const now = new Date('2026-10-01T00:00:00Z');
  const deadlines = upcomingDeadlines(
    [
      { id: 'a1', title: 'Đã nộp', due_date: '2026-10-02T00:00:00Z', my_submission: { id: 's' } },
      { id: 'a2', title: 'Cần nộp', due_date: '2026-10-04T00:00:00Z', lesson_id: 'l1' },
      { id: 'a3', title: 'Quá hạn', due_date: '2026-09-20T00:00:00Z' },
    ],
    [{ id: 'q1', title: 'Quiz', due_date: '2026-10-03T00:00:00Z' }, { id: 'q2', title: 'Không hạn' }],
    now,
  );
  assert.deepEqual(deadlines.map((item) => [item.kind, item.id]), [['quiz', 'q1'], ['assignment', 'a2']]);
});

test('submission timeline shows first submission, last edit and warning flags', () => {
  const due = '2026-10-01T17:00:00Z';
  assert.deepEqual(submissionTimeline({ submitted_at: '2026-09-30T08:00:00Z', first_submitted_at: '2026-09-30T08:00:00Z', edit_count: 0 }, due), {
    firstSubmittedAt: '2026-09-30T08:00:00Z',
    lastEditedAt: null,
    editCount: 0,
    lateFirstSubmission: false,
    editedAfterDeadline: false,
    editedAfterGrading: false,
  });
  const edited = submissionTimeline({
    submitted_at: '2026-10-02T09:00:00Z',
    first_submitted_at: '2026-09-30T08:00:00Z',
    last_edited_at: '2026-10-02T09:00:00Z',
    edit_count: 2,
    graded_at: '2026-10-01T10:00:00Z',
  }, due);
  assert.equal(edited.lastEditedAt, '2026-10-02T09:00:00Z');
  assert.equal(edited.editCount, 2);
  assert.equal(edited.editedAfterDeadline, true);
  assert.equal(edited.editedAfterGrading, true);
  const late = submissionTimeline({ submitted_at: '2026-10-03T00:00:00Z' }, due);
  assert.equal(late.firstSubmittedAt, '2026-10-03T00:00:00Z', 'legacy rows fall back to submitted_at');
  assert.equal(late.lateFirstSubmission, true);
  assert.equal(late.editedAfterDeadline, false);
});

test('recognizes material kinds for icons', () => {
  assert.equal(materialKind('pdf', 'De cuong'), 'pdf');
  assert.equal(materialKind('other', 'slide.pptx'), 'slide');
  assert.equal(materialKind(undefined, '', 'https://x/y/data.xlsx?dl=1'), 'sheet');
  assert.equal(materialKind('source_code', 'src'), 'code');
  assert.equal(materialKind('document', 'Tài liệu tham khảo'), 'other');
});
