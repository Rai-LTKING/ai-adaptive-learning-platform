import assert from 'node:assert/strict';
import test from 'node:test';
import { codeGradingResultUpdate, shouldPollCodeGrading } from './code-grading-status.ts';

test('poll only while automatic Code grading is active', () => {
  assert.equal(shouldPollCodeGrading('AUTO_GRADING'), true);
  for (const status of ['COMPLETED', 'PENDING_MANUAL', 'FAILED', 'IN_PROGRESS', null]) {
    assert.equal(shouldPollCodeGrading(status), false);
  }
});

test('use final score only after Code grading is complete', () => {
  const attempt = { status: 'AUTO_GRADING', score: 0, provisionalScore: 3, totalCorrect: 2, isPassed: false };
  assert.deepEqual(codeGradingResultUpdate({ attempt }), { status: 'AUTO_GRADING', score: 3, totalCorrect: 2, isPassed: false, reviewDetails: [] });
  assert.deepEqual(codeGradingResultUpdate({ attempt: { ...attempt, status: 'COMPLETED', score: 9, isPassed: true }, reviewDetails: [{ questionId: 'q' }] }), {
    status: 'COMPLETED', score: 9, totalCorrect: 2, isPassed: true, reviewDetails: [{ questionId: 'q' }],
  });
});

test('polling preserves a hidden-score policy', () => {
  assert.deepEqual(codeGradingResultUpdate({ attempt: { status: 'COMPLETED', score: null, provisionalScore: null, totalCorrect: null, isPassed: null }, resultAccess: { showScore: false, showReview: false } }), {
    status: 'COMPLETED', score: null, totalCorrect: null, isPassed: null, reviewDetails: [], resultAccess: { showScore: false, showReview: false },
  });
});
