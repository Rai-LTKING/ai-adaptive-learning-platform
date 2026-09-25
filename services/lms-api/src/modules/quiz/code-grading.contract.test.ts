import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCodeJobSnapshot, CodeSubmissionError, parseCodeSubmission } from './code-grading.contract';

test('Code response validates language, source bytes and question language restrictions', () => {
  assert.deepEqual(parseCodeSubmission({ language: 'python', code: 'print(2)' }, { languages: ['python'] }), { language: 'python', code: 'print(2)' });
  assert.equal(parseCodeSubmission({ language: 'python', code: '  ' }, { languages: ['python'] }), null);
  assert.throws(() => parseCodeSubmission({ language: 'python', code: 'print(2)' }, { languages: ['java'] }), CodeSubmissionError);
  assert.throws(() => parseCodeSubmission({ language: 'ruby', code: 'puts 2' }, {}), CodeSubmissionError);
  assert.throws(() => parseCodeSubmission({ language: 'python', code: 'á'.repeat(32769) }, {}), CodeSubmissionError);
});

test('Code job freezes tests and resource limits from question grading config', () => {
  const snapshot = buildCodeJobSnapshot('00000000-0000-4000-8000-000000000001', 2, { language: 'c', code: 'int main() {}' }, {
    testCases: [{ stdin: '2', expectedOutput: 'YES', weight: 2, hidden: true }],
  }, 7.5);
  assert.equal(snapshot.testCases[0].hidden, true);
  assert.equal(snapshot.cpuLimitSeconds, 3);
  assert.equal(snapshot.memoryLimitKb, 1048576);
  assert.equal(snapshot.previousAttemptScore, 7.5);
  assert.throws(() => buildCodeJobSnapshot(snapshot.questionId, 2, { language: 'c', code: 'x' }, { testCases: [] }));
});
