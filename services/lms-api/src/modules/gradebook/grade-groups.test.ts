import test from 'node:test';
import assert from 'node:assert/strict';
import { groupGradesByCourse } from './grade-groups';

test('grades are split per course through their assessment', () => {
  const grades = [
    { assessment_id: 'a1', user_id: 'u1', score: 8 },
    { assessment_id: 'a2', user_id: 'u1', score: 6 },
    { assessment_id: 'b1', user_id: 'u2', score: 9 },
    { assessment_id: 'zz', user_id: 'u3', score: 1 },
  ];
  const byCourse = groupGradesByCourse(grades, [
    { id: 'a1', course_id: 'c1' },
    { id: 'a2', course_id: 'c1' },
    { id: 'b1', course_id: 'c2' },
  ]);
  assert.deepEqual(byCourse.get('c1')?.map((g) => g.score), [8, 6]);
  assert.deepEqual(byCourse.get('c2')?.map((g) => g.score), [9]);
  assert.equal(byCourse.has('c3'), false);
  assert.equal([...byCourse.values()].flat().length, 3, 'grades of unknown assessments are ignored');
});
