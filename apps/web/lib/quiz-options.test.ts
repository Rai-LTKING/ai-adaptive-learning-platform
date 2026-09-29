import assert from 'node:assert/strict';
import test from 'node:test';
import { deterministicNonIdentityShuffle, deterministicShuffle, prepareQuizOptions } from './quiz-options.ts';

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

test('ordering questions never start in the exact answer-key order', () => {
  const items = ['first', 'second', 'third', 'fourth'];
  const first = deterministicNonIdentityShuffle(items, 'attempt-that-can-produce-any-order');
  const reloaded = deterministicNonIdentityShuffle(items, 'attempt-that-can-produce-any-order');

  assert.deepEqual(first, reloaded);
  assert.notDeepEqual(first, items);
  assert.deepEqual([...first].sort(), [...items].sort());
});
