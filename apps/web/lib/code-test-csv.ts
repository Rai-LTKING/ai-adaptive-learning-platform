import { MAX_CODE_TEST_CASES } from '@khoaluanlms/quiz-domain';

export { MAX_CODE_TEST_CASES };

export interface CodeTestCaseDraft {
  stdin: string;
  expectedOutput: string;
  weight: number;
  hidden: boolean;
}

export const MAX_CODE_TEST_CSV_BYTES = 1024 * 1024;
export const CODE_TEST_CSV_TEMPLATE = 'stdin,expectedOutput,weight,hidden\n"2 3","5",1,false\n';

export class CodeTestCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CodeTestCsvError';
  }
}

function readCsvRows(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let afterQuote = false;
  const input = source.replace(/^\uFEFF/, '');

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else { cell += char; }
      continue;
    }
    if (char === '"') {
      if (cell !== '' || afterQuote) throw new CodeTestCsvError(`CSV sai định dạng ở dòng ${rows.length + 1}: dấu nháy kép không hợp lệ.`);
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
      afterQuote = false;
    } else if (char === '\n' || char === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      afterQuote = false;
      if (char === '\r' && input[index + 1] === '\n') index += 1;
    } else {
      if (afterQuote) throw new CodeTestCsvError(`CSV sai định dạng ở dòng ${rows.length + 1}: có ký tự sau dấu nháy đóng.`);
      cell += char;
    }
  }
  if (quoted) throw new CodeTestCsvError('CSV có ô chưa đóng dấu nháy kép.');
  if (row.length || cell !== '' || afterQuote) rows.push([...row, cell]);
  return rows;
}

export function parseCodeTestCsv(source: string): CodeTestCaseDraft[] {
  if (new TextEncoder().encode(source).length > MAX_CODE_TEST_CSV_BYTES) throw new CodeTestCsvError('File CSV vượt quá 1 MB.');
  const rows = readCsvRows(source);
  const header = rows.shift()?.map((cell) => cell.trim().toLowerCase());
  const expected = ['stdin', 'expectedoutput', 'weight', 'hidden'];
  if (!header || header.length !== expected.length || header.some((cell, index) => cell !== expected[index])) {
    throw new CodeTestCsvError('Dòng đầu phải là: stdin,expectedOutput,weight,hidden.');
  }
  const dataRows = rows.filter((row) => row.some((cell) => cell !== ''));
  if (dataRows.length === 0) throw new CodeTestCsvError('CSV chưa có test case.');
  if (dataRows.length > MAX_CODE_TEST_CASES) throw new CodeTestCsvError(`Chỉ hỗ trợ tối đa ${MAX_CODE_TEST_CASES} test case.`);

  return dataRows.map((row, index) => {
    const rowNumber = index + 2;
    if (row.length !== 4) throw new CodeTestCsvError(`Dòng ${rowNumber}: cần đúng 4 cột.`);
    const [stdin, expectedOutput, weightText, hiddenText] = row;
    if (expectedOutput === '') throw new CodeTestCsvError(`Dòng ${rowNumber}: cần nhập expectedOutput.`);
    const weight = weightText.trim() === '' ? 1 : Number(weightText);
    if (!Number.isFinite(weight) || weight <= 0) throw new CodeTestCsvError(`Dòng ${rowNumber}: weight phải là số dương.`);
    const normalizedHidden = hiddenText.trim().toLowerCase();
    if (!['', 'false', 'true', '0', '1'].includes(normalizedHidden)) throw new CodeTestCsvError(`Dòng ${rowNumber}: hidden chỉ nhận true/false hoặc 1/0.`);
    return { stdin, expectedOutput, weight, hidden: normalizedHidden === 'true' || normalizedHidden === '1' };
  });
}
