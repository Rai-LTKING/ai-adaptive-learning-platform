import assert from 'node:assert/strict';
import test from 'node:test';
import { displayedAttemptScore, groupByUser } from './regrade.utils';

test('regrade groups attempts per learner so best-score synchronization is sequential', () => {
  const groups = groupByUser([
    { id: 'a-1', user_id: 'student-a' },
    { id: 'b-1', user_id: 'student-b' },
    { id: 'a-2', user_id: 'student-a' },
  ]);
  assert.deepEqual(groups.map((group) => group.map((attempt) => attempt.id)), [['a-1', 'a-2'], ['b-1']]);
});

test('regrade compares completed and pending-manual attempts using their visible score', () => {
  assert.equal(displayedAttemptScore({ status: 'COMPLETED', score: 8, provisional_score: 7 }), 8);
  assert.equal(displayedAttemptScore({ status: 'PENDING_MANUAL', score: 0, provisional_score: 4.5 }), 4.5);
});
