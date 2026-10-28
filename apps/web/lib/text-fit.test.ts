import assert from 'node:assert/strict';
import test from 'node:test';
import { nbsp } from './text-fit.ts';

test('nbsp keeps every number with the word after it', () => {
  assert.equal(nbsp('1 giờ 20 phút'), '1 giờ 20 phút');
  assert.equal(nbsp('12 khóa học'), '12 khóa học');
});

test('nbsp leaves text without numbers and empty values alone', () => {
  assert.equal(nbsp('Chưa có dữ liệu'), 'Chưa có dữ liệu');
  assert.equal(nbsp(null), '');
  assert.equal(nbsp(7), '7');
  assert.equal(nbsp('7 '), '7 ');
});
