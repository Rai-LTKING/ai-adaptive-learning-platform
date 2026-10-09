import assert from 'node:assert/strict';
import test from 'node:test';
import { highlightSegments, materialHref } from './ai-format.ts';

test('splits a snippet into plain and highlighted parts', () => {
  assert.deepEqual(highlightSegments('Chỉ số Engagement tính trên 14 ngày', [[7, 17]]), [
    { text: 'Chỉ số ', mark: false },
    { text: 'Engagement', mark: true },
    { text: ' tính trên 14 ngày', mark: false },
  ]);
});

test('ignores overlapping or out-of-range highlights', () => {
  assert.deepEqual(highlightSegments('abc', [[0, 2], [1, 3], [2, 9]]), [{ text: 'ab', mark: true }, { text: 'c', mark: false }]);
  assert.deepEqual(highlightSegments('abc', []), [{ text: 'abc', mark: false }]);
});

test('pdf links jump to the matching page', () => {
  assert.equal(materialHref('https://cdn/x/chuong2.pdf', 3), 'https://cdn/x/chuong2.pdf#page=3');
  assert.equal(materialHref('https://cdn/x/chuong2.pdf#page=1', 5), 'https://cdn/x/chuong2.pdf#page=5');
  assert.equal(materialHref('https://cdn/x/slides.pptx', 4), 'https://cdn/x/slides.pptx');
  assert.equal(materialHref('https://cdn/x/a.pdf', null), 'https://cdn/x/a.pdf');
});
