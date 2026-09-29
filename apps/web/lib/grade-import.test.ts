import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGradebookTsv,
  buildImportPayload,
  buildImportPreview,
  columnLetter,
  GradeImportError,
  matchAssessmentsToColumns,
  normalizeIdentity,
  parseScore,
  parseSpreadsheetText,
  profileColumns,
  suggestImportConfig,
  type GradebookAssessment,
  type GradebookStudent,
  type GradeImportConfig,
} from './grade-import.ts';

const assessments: GradebookAssessment[] = [
  { id: 'tk1', title: 'Thường kỳ 1', type: 'REGULAR', max_score: 10 },
  { id: 'tk2', title: 'Thường kỳ 2', type: 'REGULAR', max_score: 10 },
  { id: 'gk', title: 'Kiểm tra giữa kỳ', type: 'MIDTERM', max_score: 10 },
  { id: 'ck', title: 'Thi cuối kỳ', type: 'FINAL', max_score: 10, quiz_id: 'quiz-1' },
];

const students: GradebookStudent[] = [
  { student_id: 's1', student_code: '22692271', full_name: 'Nguyễn Văn An', email: 'an@lms.edu.vn', grades: { tk1: { score: 7 } } },
  { student_id: 's2', student_code: '22692272', full_name: 'Trần Thị Bình', email: 'binh@lms.edu.vn', grades: {} },
  { student_id: 's3', student_code: '22692273', full_name: 'Lê Văn Cường', email: 'cuong@lms.edu.vn', grades: { gk: { score: 6 } } },
  { student_id: 's4', student_code: '---', full_name: 'Phạm Dũng', email: 'dung@lms.edu.vn', grades: {} },
];

function setup(text: string, overrides: Partial<GradeImportConfig> = {}) {
  const sheet = parseSpreadsheetText(text);
  const config = { ...suggestImportConfig(sheet, profileColumns(sheet), assessments), ...overrides };
  return { sheet, config, preview: buildImportPreview(sheet, config, students, assessments) };
}

test('parses an Excel clipboard block with quoted multiline cells and trailing empty columns', () => {
  const sheet = parseSpreadsheetText('﻿STT\tMSSV\tHọ và tên\tTK1\t\r\n1\t22692271\t"Nguyễn\nVăn An"\t8,5\t\r\n\t\t\t\t\r\n2\t22692272\tTrần Thị Bình\t9\t\r\n');
  assert.equal(sheet.hasHeader, true);
  assert.equal(sheet.delimiter, '\t');
  assert.deepEqual(sheet.headers, ['STT', 'MSSV', 'Họ và tên', 'TK1']);
  assert.deepEqual(sheet.rows, [
    { line: 2, cells: ['1', '22692271', 'Nguyễn\nVăn An', '8,5'] },
    { line: 4, cells: ['2', '22692272', 'Trần Thị Bình', '9'] },
  ]);
});

test('detects data-only pastes and semicolon CSV exported by Vietnamese Excel', () => {
  const dataOnly = parseSpreadsheetText('22692271\tNguyễn Văn An\t8\n22692272\tTrần Thị Bình\t7,5');
  assert.equal(dataOnly.hasHeader, false);
  assert.deepEqual(dataOnly.headers, ['Cột A', 'Cột B', 'Cột C']);
  assert.equal(dataOnly.rows[0].line, 1);

  const csv = parseSpreadsheetText('Mã SV;Họ tên;GK\n22692271;Nguyễn Văn An;8,5');
  assert.equal(csv.delimiter, ';');
  assert.deepEqual(csv.rows[0].cells, ['22692271', 'Nguyễn Văn An', '8,5']);

  assert.equal(parseSpreadsheetText('MSSV\tTK1\n22692271\t8', { hasHeader: false }).rows.length, 2);
  assert.throws(() => parseSpreadsheetText('  \n\t\n'), GradeImportError);
  assert.equal(parseSpreadsheetText('a\t"b\n22692271\t8').rows.length, 1, 'unclosed quotes fall back to literal text');
});

test('reads scores the way Excel displays them', () => {
  assert.equal(parseScore('8,5'), 8.5);
  assert.equal(parseScore(' 7 '), 7);
  assert.equal(parseScore('9.333333'), 9.33);
  assert.equal(parseScore(''), null);
  assert.ok(Number.isNaN(parseScore('V')));
  assert.ok(Number.isNaN(parseScore('-1')));
  assert.ok(Number.isNaN(parseScore('1.234,5')));
});

test('normalizes identity values from spreadsheets', () => {
  assert.equal(normalizeIdentity('student_code', "'22692271 "), '22692271');
  assert.equal(normalizeIdentity('student_code', '22692271.0'), '22692271');
  assert.equal(normalizeIdentity('student_code', '---'), '');
  assert.equal(normalizeIdentity('full_name', '  NGUYỄN  văn   Đạt '), 'nguyen van dat');
  assert.equal(normalizeIdentity('email', ' An@LMS.edu.vn '), 'an@lms.edu.vn');
  assert.equal(columnLetter(0), 'A');
  assert.equal(columnLetter(27), 'AB');
});

test('suggests MSSV as key, name as cross-check and links TK/GK/CK headers to gradebook columns', () => {
  const { config } = setup('STT\tMSSV\tHọ và tên\tTK1\tTK 2\tĐiểm GK\tCK\tĐiểm TB\n1\t22692271\tNguyễn Văn An\t8\t7\t6\t9\t8');
  assert.deepEqual(config.key, { columns: [1], field: 'student_code' });
  assert.deepEqual(config.verify, { columns: [2], field: 'full_name' });
  assert.deepEqual(config.targets, [
    { kind: 'ignore' },
    { kind: 'ignore' },
    { kind: 'ignore' },
    { kind: 'existing', assessmentId: 'tk1' },
    { kind: 'existing', assessmentId: 'tk2' },
    { kind: 'existing', assessmentId: 'gk' },
    { kind: 'existing', assessmentId: 'ck' },
    { kind: 'ignore' },
  ]);
});

test('combines split "Họ đệm" + "Tên" columns for the cross-check', () => {
  const { config, preview } = setup('MSSV\tHọ đệm\tTên\tTK1\n22692271\tNguyễn Văn\tAn\t8\n22692272\tTrần Thị\tBích\t9');
  assert.deepEqual(config.verify, { columns: [1, 2], field: 'full_name' });
  assert.equal(preview.rows[0].status, 'ready');
  assert.equal(preview.rows[1].status, 'mismatch');
  assert.match(preview.rows[1].issues[0], /Trần Thị Bích.*Trần Thị Bình/);
});

test('matches headers by exact title, acronym and unique exam type', () => {
  const matched = matchAssessmentsToColumns(
    [{ index: 0, header: 'Giữa kỳ' }, { index: 1, header: 'thường kỳ 02' }, { index: 2, header: 'Kiểm tra 1' }],
    assessments,
  );
  assert.equal(matched.get(0), 'gk');
  assert.equal(matched.get(1), 'tk2');
  assert.equal(matched.has(2), false);

  const courseTitled: GradebookAssessment[] = [
    { id: 'btl', title: 'Bài tập lớn - Microservices', type: 'ASSIGNMENT', max_score: 10 },
    { id: 'q1', title: 'Quiz chương 1', type: 'QUIZ', max_score: 10 },
    { id: 'q2', title: 'Quiz chương 2', type: 'QUIZ', max_score: 10 },
  ];
  const prefixed = matchAssessmentsToColumns([{ index: 0, header: 'Bài tập lớn' }, { index: 1, header: 'Quiz' }], courseTitled);
  assert.equal(prefixed.get(0), 'btl');
  assert.equal(prefixed.has(1), false, 'an ambiguous prefix must not pick a column');
});

test('proposes new gradebook columns when the course has none yet', () => {
  const sheet = parseSpreadsheetText('MSSV\tTK1\tGK\tCK\tThực hành\n22692271\t8\t7\t9\t85\n22692272\t11\t6\t8\t90\n22692273\t9\t5\t7\t8');
  const config = suggestImportConfig(sheet, profileColumns(sheet), []);
  assert.deepEqual(config.targets.slice(1), [
    { kind: 'new', title: 'TK1', type: 'REGULAR', maxScore: 10 },
    { kind: 'new', title: 'GK', type: 'MIDTERM', maxScore: 10 },
    { kind: 'new', title: 'CK', type: 'FINAL', maxScore: 10 },
    { kind: 'new', title: 'Thực hành', type: 'REGULAR', maxScore: 100 },
  ]);
  const typo = buildImportPreview(sheet, config, students, []);
  assert.equal(typo.rows[1].cells[0].state, 'invalid', 'a single 11 on a 10-point column stays an error');
});

test('preview classifies rows and cells against the current gradebook', () => {
  const { preview } = setup([
    'MSSV\tHọ và tên\tTK1\tGK',
    '22692271\tNguyen Van An\t8,5\t',
    '22692272\tTrần Thị Bình\t11\t7',
    '99999999\tAi Đó\t5\t5',
    '22692273\tLê Văn Cường\t\t6',
    '\tDòng tổng\t\t',
    '22692271\tNguyễn Văn An\t9\t',
  ].join('\n'));

  assert.deepEqual(preview.rows.map((row) => [row.line, row.status]), [
    [2, 'duplicate'],
    [3, 'has_errors'],
    [4, 'not_found'],
    [5, 'unchanged'],
    [6, 'empty_key'],
    [7, 'duplicate'],
  ]);
  const binh = preview.rows[1];
  assert.deepEqual(binh.cells.map((cell) => cell.state), ['invalid', 'new']);
  assert.equal(binh.selectable, true);
  assert.equal(binh.defaultSelected, true);
  assert.equal(preview.rows[0].selectable, false);
  assert.equal(preview.counts.duplicate, 2);
  assert.deepEqual(preview.missingStudents.map((student) => student.student_id), ['s4']);
  assert.match(preview.warnings.join('\n'), /^$/);
});

test('mismatched cross-check rows are opt-in and diacritics do not count as mismatch', () => {
  const { preview } = setup('MSSV\tHọ và tên\tTK1\n22692271\tnguyen van an\t8\n22692272\tLê Văn Cường\t8');
  assert.equal(preview.rows[0].status, 'ready');
  assert.equal(preview.rows[1].status, 'mismatch');
  assert.equal(preview.rows[1].selectable, true);
  assert.equal(preview.rows[1].defaultSelected, false);
});

test('overwrite=false keeps existing scores and only fills empty cells', () => {
  const text = 'MSSV\tTK1\n22692271\t9\n22692272\t8';
  const kept = setup(text, { overwrite: false }).preview;
  assert.deepEqual(kept.rows.map((row) => row.cells[0].state), ['kept', 'new']);
  assert.equal(kept.rows[0].status, 'unchanged');
  const replaced = setup(text).preview;
  assert.deepEqual(replaced.rows.map((row) => row.cells[0].state), ['changed', 'new']);
});

test('matches by email or name when the sheet has no MSSV and flags ambiguous names', () => {
  const byEmail = setup('Email\tTK1\nAN@lms.edu.vn\t8');
  assert.equal(byEmail.config.key.field, 'email');
  assert.equal(byEmail.preview.rows[0].student?.student_id, 's1');

  const twins = [...students, { student_id: 's5', student_code: '22692275', full_name: 'Nguyen Van An', grades: {} }];
  const sheet = parseSpreadsheetText('Họ và tên\tTK1\nNguyễn Văn An\t8');
  const config = suggestImportConfig(sheet, profileColumns(sheet), assessments);
  assert.equal(config.key.field, 'full_name');
  assert.equal(buildImportPreview(sheet, config, twins, assessments).rows[0].status, 'ambiguous');
});

test('reports mapping errors and warnings', () => {
  const { preview } = setup('MSSV\tA\tB\n22692271\t1\t2', {
    targets: [
      { kind: 'ignore' },
      { kind: 'existing', assessmentId: 'ck' },
      { kind: 'existing', assessmentId: 'ck' },
    ],
  });
  assert.match(preview.configErrors[0], /"A", "B" cùng liên kết tới "Thi cuối kỳ"/);
  assert.match(preview.warnings[0], /gắn với Quiz/);

  const extraMidterm = setup('MSSV\tGK2\n22692271\t8', {
    targets: [{ kind: 'ignore' }, { kind: 'new', title: 'GK2', type: 'MIDTERM', maxScore: 10 }],
  }).preview;
  assert.match(extraMidterm.warnings.join('\n'), /nhiều hơn một cột Giữa kỳ/);

  const nothing = setup('MSSV\tGhi chú\n22692271\tok').preview;
  assert.match(nothing.configErrors.join('\n'), /Chưa liên kết cột dữ liệu nào/);
});

test('payload contains only selected writes and always carries requested new columns', () => {
  const { preview, config } = setup('MSSV\tHọ và tên\tTK1\tMới\n22692271\tNguyễn Văn An\t7\t5\n22692272\tTrần Thị Bình\t8\t\n22692273\tSai Tên\t9\t6', {
    targets: [{ kind: 'ignore' }, { kind: 'ignore' }, { kind: 'existing', assessmentId: 'tk1' }, { kind: 'new', title: 'Chuyên cần', type: 'REGULAR', maxScore: 10 }],
  });
  const payload = buildImportPayload(preview, config, (row) => row.defaultSelected);
  assert.deepEqual(payload, {
    overwrite: true,
    columns: [
      { assessment_id: 'tk1', scores: [{ student_id: 's2', score: 8 }] },
      { create: { title: 'Chuyên cần', type: 'REGULAR', max_score: 10 }, scores: [{ student_id: 's1', score: 5 }] },
    ],
  });

  const withMismatch = buildImportPayload(preview, config, () => true);
  assert.deepEqual(withMismatch.columns[0].scores.map((score) => score.student_id), ['s2', 's3']);
});

test('copies the class list as a tab-separated template that parses back', () => {
  const tsv = buildGradebookTsv(students.slice(0, 2), assessments.slice(0, 1), ',');
  assert.equal(tsv, 'MSSV\tHọ và tên\tEmail\tThường kỳ 1\r\n22692271\tNguyễn Văn An\tan@lms.edu.vn\t7\r\n22692272\tTrần Thị Bình\tbinh@lms.edu.vn\t');
  const { preview } = setup(tsv.replace(/\t$/, '\t8,5'));
  assert.deepEqual(preview.rows.map((row) => row.status), ['unchanged', 'ready']);
  assert.equal(buildGradebookTsv([students[3]], []).split('\r\n')[1], '\tPhạm Dũng\tdung@lms.edu.vn');
});
