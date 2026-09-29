import assert from 'node:assert/strict';
import test from 'node:test';
import { CODE_TEST_CSV_TEMPLATE, MAX_CODE_TEST_CASES, parseCodeTestCsv } from './code-test-csv.ts';

test('CSV template imports into the same test case contract as manual entry', () => {
  assert.deepEqual(parseCodeTestCsv(CODE_TEST_CSV_TEMPLATE), [{ stdin: '2 3', expectedOutput: '5', weight: 1, hidden: false }]);
});

test('CSV import preserves multiline input/output, commas, quotes and UTF-8 BOM', () => {
  const cases = parseCodeTestCsv('\uFEFFstdin,expectedOutput,weight,hidden\r\n"a,b\n""c""","xin chào\n2",2.5,true\r\n"","0",,1\r\n');
  assert.deepEqual(cases, [
    { stdin: 'a,b\n"c"', expectedOutput: 'xin chào\n2', weight: 2.5, hidden: true },
    { stdin: '', expectedOutput: '0', weight: 1, hidden: true },
  ]);
});

test('CSV import rejects invalid header, missing output, weight and hidden flag', () => {
  assert.throws(() => parseCodeTestCsv('input,output\na,b'), /Dòng đầu/);
  assert.throws(() => parseCodeTestCsv('stdin,expectedOutput,weight,hidden\na,,1,false'), /Dòng 2: cần nhập expectedOutput/);
  assert.throws(() => parseCodeTestCsv('stdin,expectedOutput,weight,hidden\na,b,0,false'), /Dòng 2: weight/);
  assert.throws(() => parseCodeTestCsv('stdin,expectedOutput,weight,hidden\na,b,1,maybe'), /Dòng 2: hidden/);
  assert.throws(() => parseCodeTestCsv('stdin,expectedOutput,weight,hidden\na,b,1'), /Dòng 2: cần đúng 4 cột/);
  assert.throws(() => parseCodeTestCsv('stdin,expectedOutput,weight,hidden\n"a,b,1,false'), /chưa đóng dấu nháy/);
});

test('CSV import enforces the Code test-case limit and file size', () => {
  const header = 'stdin,expectedOutput,weight,hidden\n';
  assert.equal(parseCodeTestCsv(header + 'x,y,1,false\n'.repeat(MAX_CODE_TEST_CASES)).length, MAX_CODE_TEST_CASES);
  assert.throws(() => parseCodeTestCsv(header + 'x,y,1,false\n'.repeat(MAX_CODE_TEST_CASES + 1)), /tối đa 20/);
  assert.throws(() => parseCodeTestCsv(header + 'x'.repeat(1024 * 1024)), /1 MB/);
});
