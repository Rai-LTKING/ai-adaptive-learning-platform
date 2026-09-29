/**
 * Nhập điểm hàng loạt vào sổ điểm từ vùng ô copy trong Excel (hoặc file CSV).
 *
 * Quy trình:
 *  1. parseSpreadsheetText: tách dữ liệu dán thành bảng (tab / ; / ,), nhận diện dòng tiêu đề.
 *  2. profileColumns + suggestImportConfig: đoán cột MSSV / Email / Họ tên và ghép cột điểm
 *     (TK1, GK, CK...) với các cột trên ma trận điểm.
 *  3. buildImportPreview: khớp từng dòng với sinh viên trong lớp theo cột khóa, đối chiếu thêm
 *     một cột khác (VD: MSSV khớp nhưng họ tên phải trùng), kiểm tra điểm hợp lệ và so với điểm cũ.
 *  4. buildImportPayload: gom các ô được chọn thành payload gửi API.
 */

export type IdentityField = 'student_code' | 'email' | 'full_name';
export type NewAssessmentType = 'REGULAR' | 'MIDTERM' | 'FINAL' | 'PRACTICE';
export type ColumnKind =
  | 'index'
  | 'student_code'
  | 'email'
  | 'full_name'
  | 'last_name'
  | 'first_name'
  | 'class'
  | 'note'
  | 'computed'
  | 'score'
  | 'other';

export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_COLUMNS = 60;

export const IDENTITY_FIELD_LABELS: Record<IdentityField, string> = {
  student_code: 'MSSV',
  email: 'Email',
  full_name: 'Họ và tên',
};

export const NEW_ASSESSMENT_TYPE_LABELS: Record<NewAssessmentType, string> = {
  REGULAR: 'Thường kỳ (20%)',
  MIDTERM: 'Giữa kỳ (30%)',
  FINAL: 'Cuối kỳ (50%)',
  PRACTICE: 'Ôn tập (0%)',
};

export interface SheetRow {
  /** Số thứ tự dòng trong vùng dán (dòng tiêu đề là dòng 1 nếu có). */
  line: number;
  cells: string[];
}

export interface ParsedSheet {
  headers: string[];
  rows: SheetRow[];
  hasHeader: boolean;
  delimiter: string;
}

export interface ColumnProfile {
  index: number;
  letter: string;
  header: string;
  kind: ColumnKind;
  /** Nhận diện từ tên tiêu đề (chắc chắn hơn nhận diện từ dữ liệu). */
  fromHeader: boolean;
  samples: string[];
  filled: number;
  /** Thang điểm đề xuất khi tạo cột mới: 100 nếu đa số giá trị > 10, ngược lại 10 (một ô gõ nhầm không đổi thang). */
  suggestedMaxScore: 10 | 100;
}

export interface MatchRule {
  /** Một hoặc nhiều cột dán, ghép bằng khoảng trắng (VD: "Họ đệm" + "Tên"). */
  columns: number[];
  field: IdentityField;
}

export type ColumnTarget =
  | { kind: 'ignore' }
  | { kind: 'existing'; assessmentId: string }
  | { kind: 'new'; title: string; type: NewAssessmentType; maxScore: number };

export interface GradeImportConfig {
  key: MatchRule;
  verify: MatchRule | null;
  /** Đích của từng cột dán, cùng chỉ số với sheet.headers. */
  targets: ColumnTarget[];
  /** false = chỉ điền ô đang trống, giữ nguyên điểm đã có. */
  overwrite: boolean;
}

export interface GradebookAssessment {
  id: string;
  title: string;
  type: string;
  max_score: number;
  quiz_id?: string | null;
  assignment_id?: string | null;
}

export interface GradebookStudent {
  student_id: string;
  student_code?: string | null;
  full_name: string;
  email?: string | null;
  grades: Record<string, { score: number | null } | undefined>;
}

export type RowStatus =
  | 'ready'
  | 'unchanged'
  | 'has_errors'
  | 'mismatch'
  | 'not_found'
  | 'ambiguous'
  | 'duplicate'
  | 'empty_key';

export type CellState = 'new' | 'changed' | 'same' | 'kept' | 'blank' | 'invalid';

export interface CellPreview {
  raw: string;
  score: number | null;
  previous: number | null;
  state: CellState;
  error?: string;
}

export interface PreviewColumn {
  column: number;
  header: string;
  target: Exclude<ColumnTarget, { kind: 'ignore' }>;
  title: string;
  maxScore: number;
  assessment: GradebookAssessment | null;
}

export interface RowPreview {
  line: number;
  keyRaw: string;
  verifyRaw: string;
  student: GradebookStudent | null;
  status: RowStatus;
  issues: string[];
  cells: CellPreview[];
  writeCount: number;
  errorCount: number;
  selectable: boolean;
  defaultSelected: boolean;
}

export interface ImportPreview {
  columns: PreviewColumn[];
  rows: RowPreview[];
  counts: Record<RowStatus, number>;
  missingStudents: GradebookStudent[];
  configErrors: string[];
  warnings: string[];
}

export interface GradeImportPayload {
  overwrite: boolean;
  columns: Array<{
    assessment_id?: string;
    create?: { title: string; type: NewAssessmentType; max_score: number };
    scores: Array<{ student_id: string; score: number }>;
  }>;
}

export class GradeImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GradeImportError';
  }
}

// ---------------------------------------------------------------------------
// Chuẩn hóa chuỗi
// ---------------------------------------------------------------------------

/** Bỏ dấu tiếng Việt, viết thường, chỉ giữ chữ/số, gộp khoảng trắng. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanCell(value: string): string {
  return value.replace(/ /g, ' ').trim();
}

export function normalizeIdentity(field: IdentityField, value: string | null | undefined): string {
  const raw = cleanCell(value ?? '');
  if (field === 'student_code') {
    const code = raw.replace(/^'/, '').replace(/\s+/g, '').replace(/^(\d+)\.0+$/, '$1').toUpperCase();
    return /[A-Z0-9]/.test(code) ? code : '';
  }
  if (field === 'email') return raw.toLowerCase();
  return normalizeText(raw);
}

export function columnLetter(index: number): string {
  let letter = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

// ---------------------------------------------------------------------------
// Điểm số
// ---------------------------------------------------------------------------

/** Đọc điểm kiểu Excel: "8.5", "8,5", " 7 ". Trả về null nếu ô trống, NaN nếu không phải số. */
export function parseScore(raw: string): number | null {
  const text = cleanCell(raw).replace(/\s+/g, '');
  if (!text) return null;
  const hasComma = text.includes(',');
  const hasDot = text.includes('.');
  if (hasComma && hasDot) return NaN;
  const normalized = hasComma ? text.replace(',', '.') : text;
  if (!/^\+?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return NaN;
  return Math.round(Number(normalized) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Tách dữ liệu dán
// ---------------------------------------------------------------------------

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r\n|\n|\r/).find((line) => line.trim() !== '') ?? '';
  if (firstLine.includes('\t')) return '\t';
  const semicolons = firstLine.split(';').length - 1;
  const commas = firstLine.split(',').length - 1;
  if (!semicolons && !commas) return '\t';
  return semicolons > commas ? ';' : ',';
}

function splitRows(text: string, delimiter: string, honorQuotes: boolean): { rows: string[][]; unclosed: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let cellStarted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && honorQuotes && !cellStarted) {
      quoted = true;
      cellStarted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
      cellStarted = false;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      cellStarted = false;
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
    } else {
      cell += ch;
      if (ch !== ' ') cellStarted = true;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return { rows, unclosed: quoted };
}

const HEADER_KINDS: Array<[ColumnKind, string[]]> = [
  ['index', ['stt', 'tt', 'so tt', 'so thu tu', 'no']],
  ['student_code', ['mssv', 'ma sv', 'masv', 'ma so', 'ma so sv', 'ma so sinh vien', 'ma sinh vien', 'mshv', 'ma hv', 'ma hoc vien', 'ma so hoc vien', 'student code', 'student id', 'studentid', 'ma']],
  ['email', ['email', 'e mail', 'mail', 'dia chi email', 'thu dien tu']],
  ['full_name', ['ho ten', 'ho va ten', 'ho ten sinh vien', 'ho va ten sinh vien', 'ten sinh vien', 'ten hoc vien', 'full name', 'fullname', 'name', 'sinh vien', 'hoc vien']],
  ['last_name', ['ho', 'ho dem', 'ho lot', 'ho va ten dem', 'ho va chu lot', 'last name']],
  ['first_name', ['ten', 'first name', 'given name']],
  ['class', ['lop', 'lop hoc', 'lop sinh hoat', 'lop hoc phan', 'ma lop', 'class']],
  ['note', ['ghi chu', 'note', 'notes', 'nhan xet']],
  ['computed', ['tb', 'dtb', 'diem tb', 'trung binh', 'diem trung binh', 'tbc', 'tbhp', 'tong ket', 'diem tong ket', 'tong', 'diem chu', 'xep loai', 'he 4', 'diem he 4', 'gpa']],
];

function headerKind(header: string): ColumnKind | null {
  const norm = normalizeText(header);
  if (!norm) return null;
  for (const [kind, aliases] of HEADER_KINDS) {
    if (aliases.includes(norm)) return kind;
  }
  return null;
}

function isNumericCell(value: string): boolean {
  const score = parseScore(value);
  return score !== null && !Number.isNaN(score);
}

export function parseSpreadsheetText(text: string, options: { hasHeader?: boolean } = {}): ParsedSheet {
  const source = (text ?? '').replace(/^﻿/, '');
  if (!source.trim()) throw new GradeImportError('Chưa có dữ liệu. Hãy copy vùng ô trong Excel rồi dán vào đây.');

  const delimiter = detectDelimiter(source);
  let split = splitRows(source, delimiter, true);
  // Dấu nháy không đóng: coi như ký tự thường (dữ liệu dán tay, không phải do Excel xuất).
  if (split.unclosed) split = splitRows(source, delimiter, false);

  const numbered = split.rows
    .map((cells, index) => ({ line: index + 1, cells: cells.map(cleanCell) }))
    .filter((row) => row.cells.some((cell) => cell !== ''));
  if (!numbered.length) throw new GradeImportError('Không tìm thấy ô dữ liệu nào trong nội dung đã dán.');

  let width = numbered.reduce((max, row) => Math.max(max, row.cells.length), 0);
  while (width > 0 && numbered.every((row) => !row.cells[width - 1])) width -= 1;
  if (width > MAX_IMPORT_COLUMNS) throw new GradeImportError(`Dữ liệu có ${width} cột, vượt giới hạn ${MAX_IMPORT_COLUMNS} cột. Hãy chỉ copy các cột cần nhập.`);
  const rows = numbered.map((row) => ({
    line: row.line,
    cells: Array.from({ length: width }, (_, index) => row.cells[index] ?? ''),
  }));

  let hasHeader = options.hasHeader;
  if (hasHeader === undefined) {
    const first = rows[0].cells;
    const second = rows[1]?.cells;
    const labelled = first.some((cell) => headerKind(cell) !== null);
    const numericFirst = first.filter(isNumericCell).length;
    const numericSecond = second ? second.filter(isNumericCell).length : 0;
    hasHeader = labelled || (second !== undefined && numericFirst < numericSecond);
  }

  const headerCells = hasHeader ? rows[0].cells : [];
  const dataRows = hasHeader ? rows.slice(1) : rows;
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new GradeImportError(`Dữ liệu có ${dataRows.length} dòng, vượt giới hạn ${MAX_IMPORT_ROWS} dòng mỗi lần nhập.`);
  }

  return {
    headers: Array.from({ length: width }, (_, index) => headerCells[index] || `Cột ${columnLetter(index)}`),
    rows: dataRows,
    hasHeader: Boolean(hasHeader),
    delimiter,
  };
}

// ---------------------------------------------------------------------------
// Nhận diện cột
// ---------------------------------------------------------------------------

const CODE_PATTERN = /^[A-Z]{0,4}\d{5,12}[A-Z]{0,2}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_PATTERN = /^[^\d@]+\s+[^\d@]+$/;

function ratio(values: string[], predicate: (value: string) => boolean): number {
  return values.length ? values.filter(predicate).length / values.length : 0;
}

function dataKind(values: string[]): ColumnKind {
  if (!values.length) return 'other';
  if (values.length >= 3 && values.every((value, index) => value === String(index + 1))) return 'index';
  if (ratio(values, (value) => EMAIL_PATTERN.test(value)) >= 0.8) return 'email';
  const codes = values.map((value) => normalizeIdentity('student_code', value));
  if (ratio(codes, (code) => CODE_PATTERN.test(code)) >= 0.8 && new Set(codes).size === codes.length) return 'student_code';
  if (ratio(values, (value) => {
    const score = parseScore(value);
    return score !== null && !Number.isNaN(score) && score <= 100;
  }) >= 0.8) return 'score';
  if (ratio(values, (value) => NAME_PATTERN.test(value)) >= 0.8) return 'full_name';
  return 'other';
}

export function profileColumns(sheet: ParsedSheet): ColumnProfile[] {
  return sheet.headers.map((header, index) => {
    const values = sheet.rows.map((row) => row.cells[index]).filter((value) => value !== '');
    const labelled = sheet.hasHeader ? headerKind(header) : null;
    const numbers = values.map(parseScore).filter((value): value is number => value !== null && !Number.isNaN(value));
    return {
      index,
      letter: columnLetter(index),
      header,
      kind: labelled ?? dataKind(values),
      fromHeader: labelled !== null,
      samples: values.slice(0, 4),
      filled: values.length,
      suggestedMaxScore: numbers.filter((value) => value > 10).length > numbers.length / 2 ? 100 : 10,
    };
  });
}

// ---------------------------------------------------------------------------
// Ghép cột điểm với cột trên ma trận điểm
// ---------------------------------------------------------------------------

const NOISE_PREFIX = /^(diem|cot|bai kiem tra|kiem tra|bai thi|thi)\s+/;
const MIDTERM_ALIASES = ['gk', 'giuaky', 'giuahocky', 'midterm'];
const FINAL_ALIASES = ['ck', 'cuoiky', 'cuoihocky', 'final', 'ketthuc', 'ketthuchocphan'];
const PRACTICE_ALIASES = ['ontap', 'luyentap', 'practice'];
const PREFIX_MATCH = 60;

function coreName(value: string): string {
  let norm = normalizeText(value);
  // "Điểm giữa kỳ" -> "giua ky", nhưng "Kiểm tra 1" giữ nguyên để không trùng với "Thi 1".
  let stripped = norm.replace(NOISE_PREFIX, '');
  while (stripped !== norm && /[a-z]/.test(stripped)) {
    norm = stripped;
    stripped = norm.replace(NOISE_PREFIX, '');
  }
  // "tk01" -> "tk1", "tk 1" giữ nguyên dạng chữ số.
  return norm.replace(/(^|[^\d])0+(\d)/g, '$1$2');
}

function compactOf(core: string): string {
  return core.replace(/\s+/g, '');
}

function acronymOf(core: string): string {
  return core
    .split(' ')
    .filter(Boolean)
    .map((word) => (/^\d+$/.test(word) ? word : word[0] + (word.match(/\d+$/)?.[0] ?? '')))
    .join('');
}

function matchScore(header: string, assessment: GradebookAssessment): number {
  const h = coreName(header);
  const t = coreName(assessment.title);
  if (!h || !t) return 0;
  const hCompact = compactOf(h);
  const tCompact = compactOf(t);
  if (hCompact === tCompact) return 100;
  if (hCompact === acronymOf(t) || tCompact === acronymOf(h)) return 90;
  if (acronymOf(h).length >= 2 && acronymOf(h) === acronymOf(t)) return 80;
  // "Bài tập lớn" ~ "Bài tập lớn - Microservices" (chỉ nhận khi duy nhất, xem matchAssessmentsToColumns).
  if (hCompact.length >= 4 && (t.startsWith(`${h} `) || h.startsWith(`${t} `))) return PREFIX_MATCH;
  return 0;
}

export function guessAssessmentType(header: string): NewAssessmentType {
  const compact = compactOf(coreName(header));
  if (MIDTERM_ALIASES.includes(compact)) return 'MIDTERM';
  if (FINAL_ALIASES.includes(compact)) return 'FINAL';
  if (PRACTICE_ALIASES.includes(compact)) return 'PRACTICE';
  return 'REGULAR';
}

/** Ghép cột dán với cột điểm có sẵn: khớp tên/viết tắt trước, sau đó GK/CK theo loại nếu chỉ có một cột. */
export function matchAssessmentsToColumns(
  columns: Array<{ index: number; header: string }>,
  assessments: GradebookAssessment[],
): Map<number, string> {
  const candidates: Array<{ column: number; assessmentId: string; score: number }> = [];
  for (const column of columns) {
    const scored = assessments
      .map((assessment) => ({ column: column.index, assessmentId: assessment.id, score: matchScore(column.header, assessment) }))
      .filter((candidate) => candidate.score > 0);
    const prefixOnly = scored.filter((candidate) => candidate.score === PREFIX_MATCH);
    candidates.push(...scored.filter((candidate) => candidate.score !== PREFIX_MATCH || prefixOnly.length === 1));
  }
  candidates.sort((a, b) => b.score - a.score || a.column - b.column);

  const result = new Map<number, string>();
  const taken = new Set<string>();
  for (const candidate of candidates) {
    if (result.has(candidate.column) || taken.has(candidate.assessmentId)) continue;
    result.set(candidate.column, candidate.assessmentId);
    taken.add(candidate.assessmentId);
  }

  for (const column of columns) {
    if (result.has(column.index)) continue;
    const type = guessAssessmentType(column.header);
    if (type !== 'MIDTERM' && type !== 'FINAL') continue;
    const sameType = assessments.filter((assessment) => assessment.type === type);
    if (sameType.length === 1 && !taken.has(sameType[0].id)) {
      result.set(column.index, sameType[0].id);
      taken.add(sameType[0].id);
    }
  }
  return result;
}

const NON_SCORE_KINDS: ColumnKind[] = ['index', 'student_code', 'email', 'full_name', 'last_name', 'first_name', 'class', 'note', 'computed'];

export function suggestImportConfig(
  sheet: ParsedSheet,
  profiles: ColumnProfile[],
  assessments: GradebookAssessment[],
): GradeImportConfig {
  const find = (kind: ColumnKind) => profiles.find((profile) => profile.kind === kind && profile.fromHeader)
    ?? profiles.find((profile) => profile.kind === kind);
  const codeColumn = find('student_code');
  const emailColumn = find('email');
  const nameColumn = find('full_name');
  const lastNameColumn = find('last_name');
  const firstNameColumn = find('first_name');

  let key: MatchRule;
  if (codeColumn) key = { columns: [codeColumn.index], field: 'student_code' };
  else if (emailColumn) key = { columns: [emailColumn.index], field: 'email' };
  else if (nameColumn) key = { columns: [nameColumn.index], field: 'full_name' };
  else key = { columns: [0], field: 'student_code' };

  let verify: MatchRule | null = null;
  if (key.field !== 'full_name' && nameColumn) verify = { columns: [nameColumn.index], field: 'full_name' };
  else if (key.field !== 'full_name' && lastNameColumn && firstNameColumn) {
    verify = { columns: [lastNameColumn.index, firstNameColumn.index], field: 'full_name' };
  } else if (key.field !== 'email' && emailColumn) verify = { columns: [emailColumn.index], field: 'email' };

  const identityColumns = new Set([...key.columns, ...(verify?.columns ?? [])]);
  const scoreColumns = profiles.filter((profile) => !identityColumns.has(profile.index) && !NON_SCORE_KINDS.includes(profile.kind));
  const matched = sheet.hasHeader ? matchAssessmentsToColumns(scoreColumns, assessments) : new Map<number, string>();

  const targets: ColumnTarget[] = profiles.map((profile) => {
    const assessmentId = matched.get(profile.index);
    if (assessmentId) return { kind: 'existing', assessmentId };
    // Sổ điểm chưa có cột nào: đề xuất tạo cột mới theo tiêu đề Excel.
    if (!assessments.length && sheet.hasHeader && profile.kind === 'score' && !identityColumns.has(profile.index)) {
      return newColumnTarget(profile);
    }
    return { kind: 'ignore' };
  });

  return { key, verify, targets, overwrite: true };
}

export function newColumnTarget(profile: ColumnProfile): ColumnTarget {
  return {
    kind: 'new',
    title: profile.header.trim().slice(0, 200),
    type: guessAssessmentType(profile.header),
    maxScore: profile.suggestedMaxScore,
  };
}

// ---------------------------------------------------------------------------
// Xem trước & kiểm tra
// ---------------------------------------------------------------------------

function joinColumns(row: SheetRow, columns: number[]): string {
  return columns.map((column) => row.cells[column] ?? '').filter(Boolean).join(' ');
}

function studentIdentity(field: IdentityField, student: GradebookStudent): string {
  if (field === 'student_code') return normalizeIdentity(field, student.student_code);
  if (field === 'email') return normalizeIdentity(field, student.email);
  return normalizeIdentity(field, student.full_name);
}

function studentFieldDisplay(field: IdentityField, student: GradebookStudent): string {
  if (field === 'student_code') return student.student_code || '';
  if (field === 'email') return student.email || '';
  return student.full_name;
}

/** Đối chiếu tên chấp nhận trùng cả họ tên hoặc chỉ trùng tên (khi file tách riêng cột "Tên"). */
function verifyMatches(field: IdentityField, pasted: string, expected: string): boolean {
  if (field !== 'full_name') return pasted === expected;
  return pasted === expected || expected.endsWith(` ${pasted}`);
}

const TYPE_LABEL_FOR_WARNING: Record<string, string> = { MIDTERM: 'Giữa kỳ', FINAL: 'Cuối kỳ' };

function validateConfig(
  sheet: ParsedSheet,
  config: GradeImportConfig,
  assessments: GradebookAssessment[],
  columns: PreviewColumn[],
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const header = (index: number) => `"${sheet.headers[index] ?? columnLetter(index)}"`;

  if (!config.key.columns.length) errors.push('Chưa chọn cột dùng để nhận diện sinh viên.');
  if (!columns.length) errors.push('Chưa liên kết cột dữ liệu nào với cột điểm trên ma trận.');

  const byAssessment = new Map<string, number[]>();
  columns.forEach((column) => {
    if (column.target.kind !== 'existing') return;
    byAssessment.set(column.target.assessmentId, [...(byAssessment.get(column.target.assessmentId) ?? []), column.column]);
  });
  byAssessment.forEach((sourceColumns, assessmentId) => {
    if (sourceColumns.length < 2) return;
    const title = assessments.find((assessment) => assessment.id === assessmentId)?.title ?? '';
    errors.push(`Các cột ${sourceColumns.map(header).join(', ')} cùng liên kết tới "${title}". Mỗi cột điểm chỉ nhận một cột dữ liệu.`);
  });

  const existingTitles = new Set(assessments.map((assessment) => normalizeText(assessment.title)));
  const typeCounts: Record<string, number> = {};
  assessments.forEach((assessment) => {
    typeCounts[assessment.type] = (typeCounts[assessment.type] ?? 0) + 1;
  });
  columns.forEach((column) => {
    const target = column.target;
    if (target.kind === 'new') {
      if (target.title.trim().length < 2) errors.push(`Cột mới từ ${header(column.column)} cần tên tối thiểu 2 ký tự.`);
      else if (existingTitles.has(normalizeText(target.title))) warnings.push(`Đã có cột điểm tên "${target.title}" trên ma trận; cột mới sẽ bị trùng tên.`);
      if (!(target.maxScore >= 1 && target.maxScore <= 100)) errors.push(`Thang điểm của cột mới ${header(column.column)} phải từ 1 đến 100.`);
      typeCounts[target.type] = (typeCounts[target.type] ?? 0) + 1;
    } else {
      const linked = column.assessment;
      if (linked && (linked.quiz_id || linked.assignment_id)) {
        const source = linked.quiz_id ? 'Quiz' : 'Bài tập';
        warnings.push(`"${column.title}" gắn với ${source}: điểm nhập vào có thể bị hệ thống ghi đè khi sinh viên làm lại hoặc được chấm lại.`);
      }
    }
  });
  Object.keys(TYPE_LABEL_FOR_WARNING).forEach((type) => {
    if ((typeCounts[type] ?? 0) > 1 && columns.some((column) => column.target.kind === 'new' && column.target.type === type)) {
      warnings.push(`Sổ điểm sẽ có nhiều hơn một cột ${TYPE_LABEL_FOR_WARNING[type]}; điểm tổng kết chỉ tính một cột ${TYPE_LABEL_FOR_WARNING[type]}.`);
    }
  });

  return { errors, warnings };
}

function emptyCounts(): Record<RowStatus, number> {
  return { ready: 0, unchanged: 0, has_errors: 0, mismatch: 0, not_found: 0, ambiguous: 0, duplicate: 0, empty_key: 0 };
}

export function buildImportPreview(
  sheet: ParsedSheet,
  config: GradeImportConfig,
  students: GradebookStudent[],
  assessments: GradebookAssessment[],
): ImportPreview {
  const identityColumns = new Set([...config.key.columns, ...(config.verify?.columns ?? [])]);
  const assessmentById = new Map(assessments.map((assessment) => [assessment.id, assessment]));

  const columns: PreviewColumn[] = [];
  config.targets.forEach((target, column) => {
    if (target.kind === 'ignore' || identityColumns.has(column) || column >= sheet.headers.length) return;
    if (target.kind === 'existing') {
      const assessment = assessmentById.get(target.assessmentId);
      if (!assessment) return;
      columns.push({ column, header: sheet.headers[column], target, title: assessment.title, maxScore: assessment.max_score, assessment });
    } else {
      columns.push({ column, header: sheet.headers[column], target, title: target.title.trim(), maxScore: target.maxScore, assessment: null });
    }
  });

  const { errors: configErrors, warnings } = validateConfig(sheet, config, assessments, columns);

  const index = new Map<string, GradebookStudent[]>();
  students.forEach((student) => {
    const identity = studentIdentity(config.key.field, student);
    if (!identity) return;
    index.set(identity, [...(index.get(identity) ?? []), student]);
  });

  const rows: RowPreview[] = sheet.rows.map((row) => {
    const keyRaw = joinColumns(row, config.key.columns);
    const verifyRaw = config.verify ? joinColumns(row, config.verify.columns) : '';
    const identity = normalizeIdentity(config.key.field, keyRaw);
    const found = identity ? index.get(identity) ?? [] : [];
    const student = found.length === 1 ? found[0] : null;

    const cells: CellPreview[] = columns.map((column) => {
      const raw = row.cells[column.column] ?? '';
      const score = parseScore(raw);
      const previous = student && column.assessment ? student.grades[column.assessment.id]?.score ?? null : null;
      if (score === null) return { raw, score: null, previous, state: 'blank' };
      if (Number.isNaN(score)) return { raw, score: null, previous, state: 'invalid', error: `"${raw}" không phải là điểm số` };
      if (score > column.maxScore) {
        return { raw, score, previous, state: 'invalid', error: `${score} vượt thang điểm ${column.maxScore}` };
      }
      if (previous === null) return { raw, score, previous, state: 'new' };
      if (previous === score) return { raw, score, previous, state: 'same' };
      return { raw, score, previous, state: config.overwrite ? 'changed' : 'kept' };
    });

    const writeCount = cells.filter((cell) => cell.state === 'new' || cell.state === 'changed').length;
    const errorCount = cells.filter((cell) => cell.state === 'invalid').length;
    const issues: string[] = [];
    let status: RowStatus;

    if (!identity) {
      status = 'empty_key';
      issues.push(`Thiếu ${IDENTITY_FIELD_LABELS[config.key.field]}`);
    } else if (!found.length) {
      status = 'not_found';
      issues.push(`Không có sinh viên ${IDENTITY_FIELD_LABELS[config.key.field]} "${keyRaw}" trong danh sách lớp`);
    } else if (found.length > 1) {
      status = 'ambiguous';
      issues.push(`${found.length} sinh viên trong lớp cùng ${IDENTITY_FIELD_LABELS[config.key.field]} "${keyRaw}"`);
    } else {
      const verify = config.verify;
      const pasted = verify ? normalizeIdentity(verify.field, verifyRaw) : '';
      if (verify && pasted && !verifyMatches(verify.field, pasted, studentIdentity(verify.field, student!))) {
        status = 'mismatch';
        issues.push(`${IDENTITY_FIELD_LABELS[verify.field]} không khớp: dữ liệu "${verifyRaw}" ≠ hệ thống "${studentFieldDisplay(verify.field, student!)}"`);
      } else if (errorCount) {
        status = 'has_errors';
      } else {
        status = writeCount ? 'ready' : 'unchanged';
      }
    }
    cells.forEach((cell, cellIndex) => {
      if (cell.error) issues.push(`${columns[cellIndex].header}: ${cell.error}`);
    });

    return {
      line: row.line,
      keyRaw,
      verifyRaw,
      student,
      status,
      issues,
      cells,
      writeCount,
      errorCount,
      selectable: false,
      defaultSelected: false,
    };
  });

  // Một sinh viên xuất hiện ở nhiều dòng: không tự chọn dòng nào để tránh ghi nhầm.
  const linesByStudent = new Map<string, RowPreview[]>();
  rows.forEach((row) => {
    if (!row.student) return;
    linesByStudent.set(row.student.student_id, [...(linesByStudent.get(row.student.student_id) ?? []), row]);
  });
  linesByStudent.forEach((sameStudent) => {
    if (sameStudent.length < 2) return;
    const lines = sameStudent.map((row) => row.line).join(', ');
    sameStudent.forEach((row) => {
      row.status = 'duplicate';
      row.issues.unshift(`Sinh viên xuất hiện ở nhiều dòng: ${lines}`);
    });
  });

  const counts = emptyCounts();
  rows.forEach((row) => {
    row.selectable = row.writeCount > 0 && (row.status === 'ready' || row.status === 'has_errors' || row.status === 'mismatch');
    row.defaultSelected = row.selectable && row.status !== 'mismatch';
    counts[row.status] += 1;
  });

  const matchedIds = new Set(rows.flatMap((row) => (row.student ? [row.student.student_id] : [])));
  const missingStudents = students.filter((student) => !matchedIds.has(student.student_id));

  return { columns, rows, counts, missingStudents, configErrors, warnings };
}

export function buildImportPayload(
  preview: ImportPreview,
  config: GradeImportConfig,
  isSelected: (row: RowPreview) => boolean,
): GradeImportPayload {
  const selectedRows = preview.rows.filter((row) => row.selectable && row.student && isSelected(row));
  const columns: GradeImportPayload['columns'] = [];
  preview.columns.forEach((column, cellIndex) => {
    const scores = selectedRows.flatMap((row) => {
      const cell = row.cells[cellIndex];
      return (cell.state === 'new' || cell.state === 'changed') && cell.score !== null
        ? [{ student_id: row.student!.student_id, score: cell.score }]
        : [];
    });
    if (column.target.kind === 'existing') {
      if (scores.length) columns.push({ assessment_id: column.target.assessmentId, scores });
    } else {
      columns.push({ create: { title: column.target.title.trim(), type: column.target.type, max_score: column.target.maxScore }, scores });
    }
  });
  return { overwrite: config.overwrite, columns };
}

// ---------------------------------------------------------------------------
// Sao chép danh sách lớp ra Excel (mẫu để điền điểm rồi dán lại)
// ---------------------------------------------------------------------------

function tsvCell(value: string): string {
  return /[\t\r\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildGradebookTsv(
  students: GradebookStudent[],
  assessments: GradebookAssessment[],
  decimalSeparator: '.' | ',' = '.',
): string {
  const formatScore = (score: number | null | undefined) =>
    score === null || score === undefined ? '' : String(score).replace('.', decimalSeparator);
  const header = ['MSSV', 'Họ và tên', 'Email', ...assessments.map((assessment) => assessment.title)];
  const lines = students.map((student) => [
    student.student_code && normalizeIdentity('student_code', student.student_code) ? student.student_code : '',
    student.full_name,
    student.email || '',
    ...assessments.map((assessment) => formatScore(student.grades[assessment.id]?.score)),
  ]);
  return [header, ...lines].map((cells) => cells.map(tsvCell).join('\t')).join('\r\n');
}
