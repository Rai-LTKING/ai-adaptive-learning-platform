import test from 'node:test';
import assert from 'node:assert/strict';
import { latestAnswers } from './answer-batch';

test('autosave keeps only the last answer per question, in last-write order', () => {
  const batch = latestAnswers([
    { questionId: 'q1', answer: 'A' },
    { questionId: 'q2', answer: 'B' },
    { questionId: 'q1', answer: 'C' },
  ]);
  assert.deepEqual(batch, [{ questionId: 'q2', answer: 'B' }, { questionId: 'q1', answer: 'C' }]);
  assert.deepEqual(latestAnswers([]), []);
});
