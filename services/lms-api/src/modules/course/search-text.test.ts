import test from 'node:test';
import assert from 'node:assert/strict';
import { foldVietnamese, matchesSearch } from './search-text';

test('course search ignores Vietnamese accents and case', () => {
  assert.equal(foldVietnamese('Mạng Máy Tính – Đồ án'), 'mang may tinh – do an');
  assert.equal(matchesSearch(['Mạng máy tính', null, 'NT1050'], 'mang may'), true);
  assert.equal(matchesSearch(['Mạng máy tính', null, 'NT1050'], 'MẠNG'), true);
  assert.equal(matchesSearch(['Mạng máy tính', null, 'NT1050'], 'nt1050'), true);
  assert.equal(matchesSearch(['Cơ sở dữ liệu', 'SQL, giao dịch', 'IT3090'], 'du lieu'), true);
  assert.equal(matchesSearch(['Cơ sở dữ liệu', null, 'IT3090'], 'python'), false);
  assert.equal(matchesSearch(['Cơ sở dữ liệu'], '   '), true);
});
