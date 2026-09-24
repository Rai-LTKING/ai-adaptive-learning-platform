import assert from 'node:assert/strict';
import test from 'node:test';
import { displayedAttemptScore, groupAttemptsByStudent, type GradingAttemptSummary } from './quiz-attempt-groups.ts';

function attempt(overrides: Partial<GradingAttemptSummary> & Pick<GradingAttemptSummary, 'id'>): GradingAttemptSummary {
  return {
    id: overrides.id,
    status: overrides.status || 'PENDING_MANUAL',
    score: overrides.score ?? null,
    provisional_score: overrides.provisional_score ?? null,
    submitted_at: overrides.submitted_at || null,
    created_at: overrides.created_at || null,
    user: overrides.user || {
      id: 'student-1',
      full_name: 'Nguyễn Văn An',
      student_code: '22692271',
      email: 'an@example.com',
    },
  };
}

test('groups repeated attempts into one student card and sorts newest attempt first', () => {
  const attempts = [
    attempt({ id: 'older', submitted_at: '2026-09-20T10:00:00.000Z', status: 'COMPLETED', score: 8 }),
    attempt({ id: 'newer', submitted_at: '2026-09-23T10:00:00.000Z', provisional_score: 7.3 }),
    attempt({
      id: 'other-student',
      submitted_at: '2026-09-22T10:00:00.000Z',
      user: { id: 'student-2', full_name: 'Trần Bình', student_code: '22692272', email: 'binh@example.com' },
    }),
  ];

  const groups = groupAttemptsByStudent(attempts);

  assert.equal(groups.length, 2);
  assert.equal(groups[0].studentId, 'student-1');
  assert.deepEqual(groups[0].attempts.map((item) => item.id), ['newer', 'older']);
  assert.equal(groups[0].pendingCount, 1);
  assert.equal(groups[0].failedCount, 0);
  assert.equal(groups[0].completedCount, 1);
  assert.equal(groups[1].studentId, 'student-2');
});

test('failed auto grading is counted as a retry, not manual grading', () => {
  const groups = groupAttemptsByStudent([attempt({ id: 'failed-code', status: 'FAILED', provisional_score: 0 })]);
  assert.equal(groups[0].pendingCount, 0);
  assert.equal(groups[0].failedCount, 1);
});

test('uses the final score only for completed attempts and preserves zero scores', () => {
  assert.equal(displayedAttemptScore(attempt({ id: 'completed', status: 'COMPLETED', score: 9, provisional_score: 7 })), 9);
  assert.equal(displayedAttemptScore(attempt({ id: 'pending', score: 4, provisional_score: 0 })), 0);
});
