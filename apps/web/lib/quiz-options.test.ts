import assert from 'node:assert/strict';
import test from 'node:test';
import { deterministicShuffle, prepareQuizOptions } from './quiz-options.ts';

test('prepared options preserve stable IDs independently from display letters', () => {
  const options = prepareQuizOptions([{ id: 'answer-red', text: 'A. Red' }, { id: 'answer-blue', text: 'Blue' }]);
  assert.deepEqual(options.map(({ id, displayLetter, cleanedText }) => ({ id, displayLetter, cleanedText })), [
    { id: 'answer-red', displayLetter: 'A', cleanedText: 'Red' },
    { id: 'answer-blue', displayLetter: 'B', cleanedText: 'Blue' },
  ]);
});

test('shuffle order is deterministic for an attempt and changes only display order', () => {
  const options = prepareQuizOptions(['A. One', 'B. Two', 'C. Three', 'D. Four']);
  const first = deterministicShuffle(options, 'attempt-42').map((option) => option.id);
  const reloaded = deterministicShuffle(options, 'attempt-42').map((option) => option.id);
  assert.deepEqual(first, reloaded);
  assert.deepEqual([...first].sort(), ['A', 'B', 'C', 'D']);
});
