import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeImportSchema, gradeKey, groupUpdatesByScore, planGradeImport, type GradeImportContext } from './grade-import';

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const S2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OUTSIDER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const context: GradeImportContext = {
  assessments: [
    { id: A1, title: 'Giữa kỳ', max_score: 10 },
    { id: A2, title: 'Thực hành', max_score: 100 },
  ],
  enrolledStudentIds: new Set([S1, S2, S3]),
  existingScores: new Map([
    [gradeKey(A1, S1), 7],
    [gradeKey(A1, S2), 8],
  ]),
};

test('schema requires exactly one of assessment_id or create per column', () => {
  assert.equal(gradeImportSchema.safeParse({ columns: [{ scores: [] }] }).success, false);
  assert.equal(gradeImportSchema.safeParse({ columns: [{ assessment_id: A1, create: { title: 'GK', type: 'MIDTERM', max_score: 10 }, scores: [] }] }).success, false);
  assert.equal(gradeImportSchema.safeParse({ columns: [{ create: { title: 'GK', type: 'OTHER', max_score: 10 }, scores: [] }] }).success, false);
  assert.equal(gradeImportSchema.safeParse({ columns: [{ assessment_id: A1, scores: [{ student_id: S1, score: -1 }] }] }).success, false);
  const parsed = gradeImportSchema.parse({ columns: [{ assessment_id: A1, scores: [] }] });
  assert.equal(parsed.overwrite, true);
});

test('plans creates, updates and unchanged scores against existing grades', () => {
  const plan = planGradeImport(gradeImportSchema.parse({
    columns: [
      { assessment_id: A1, scores: [{ student_id: S1, score: 7 }, { student_id: S2, score: 9 }, { student_id: S3, score: 6.5 }] },
      { create: { title: 'Chuyên cần', type: 'REGULAR', max_score: 10 }, scores: [{ student_id: S1, score: 10 }] },
    ],
  }), context);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.columns[0], { assessmentId: A1, create: null, creates: [{ student_id: S3, score: 6.5 }], updates: [{ student_id: S2, score: 9 }] });
  assert.deepEqual(plan.columns[1].creates, [{ student_id: S1, score: 10 }]);
  assert.deepEqual(plan.summary, { created: 2, updated: 1, unchanged: 1, skipped_existing: 0, new_assessments: 1 });
});

test('overwrite=false only fills empty cells', () => {
  const plan = planGradeImport(gradeImportSchema.parse({
    overwrite: false,
    columns: [{ assessment_id: A1, scores: [{ student_id: S2, score: 9 }, { student_id: S3, score: 5 }] }],
  }), context);
  assert.deepEqual(plan.columns[0].updates, []);
  assert.deepEqual(plan.summary, { created: 1, updated: 0, unchanged: 0, skipped_existing: 1, new_assessments: 0 });
});

test('rejects foreign assessments, repeated columns, outsiders, duplicates and scores above the scale', () => {
  const plan = planGradeImport(gradeImportSchema.parse({
    columns: [
      { assessment_id: '99999999-9999-4999-8999-999999999999', scores: [] },
      { assessment_id: A1, scores: [{ student_id: S1, score: 11 }, { student_id: S2, score: 5 }, { student_id: S2, score: 6 }] },
      { assessment_id: A1, scores: [] },
      { assessment_id: A2, scores: [{ student_id: OUTSIDER, score: 50 }, { student_id: S1, score: 100 }] },
    ],
  }), context);
  assert.deepEqual(plan.errors, [
    'Cột điểm #1 không thuộc khóa học này.',
    'Cột điểm "Giữa kỳ" có 1 sinh viên bị lặp.',
    'Cột điểm "Giữa kỳ" có điểm vượt thang 10: 11.',
    'Cột điểm "Giữa kỳ" được chọn nhiều lần trong cùng một lần nhập.',
    '1 sinh viên không thuộc danh sách lớp của khóa học.',
  ]);
});

test('groups updates with the same score for bulk writes', () => {
  assert.deepEqual(groupUpdatesByScore([
    { student_id: S1, score: 8 },
    { student_id: S2, score: 9 },
    { student_id: S3, score: 8 },
  ]), [
    { score: 8, studentIds: [S1, S3] },
    { score: 9, studentIds: [S2] },
  ]);
});
