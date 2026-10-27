/**
 * Đo độ "nhiều chữ" và các lỗi trình bày của giao diện (chỉ đọc mã nguồn, không chạy app).
 *
 *   node scripts/ui-copy-audit.mjs                 # in bảng tổng
 *   node scripts/ui-copy-audit.mjs --json out.json # ghi số liệu từng file
 *   node scripts/ui-copy-audit.mjs --top 20        # 20 file nhiều câu giải thích nhất
 *
 * "Câu giải thích" = đoạn chữ tiếng Việt ≥ 6 từ đứng trong JSX (giữa hai thẻ) hoặc trong các prop hiển thị
 * như description/subtitle/hint/helperText/body/placeholder. Thông báo lỗi trong code (showAlert, throw…) không tính.
 * Đây là chỉ số so sánh trước/sau, không phải đếm chính xác chữ hiện trên màn hình.
 *
 * Chữ nằm trong <InfoTip>…</InfoTip> chỉ hiện khi người dùng bấm ⓘ, nên được đếm riêng ở cột onDemandSentences
 * và không cộng vào helperSentences (câu luôn hiện). FirstUseHint và Disclosure vẫn tính là luôn hiện.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = [
  { app: 'web', dir: 'apps/web/app' },
  { app: 'web', dir: 'apps/web/components' },
  { app: 'mobile', dir: 'apps/mobile/src/app' },
  { app: 'mobile', dir: 'apps/mobile/src/components' },
];
// Bộ thành phần dùng chung (định nghĩa kiểu chữ, không phải nội dung màn hình) và test không tính.
const EXCLUDE = [/[\\/]components[\\/]ui[\\/]/, /__tests__/, /\.test\.tsx?$/];

const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const TEXT_PROPS = /\b(description|subtitle|hint|helperText|body|placeholder|caption|note|sub|helper)\s*=\s*(?:\{\s*)?(["'`])((?:\\.|(?!\2).)*)\2/g;

const words = (text) => text.replace(/\{[^}]*\}/g, ' x ').trim().split(/\s+/).filter(Boolean).length;

function role(file) {
  const f = file.replace(/\\/g, '/');
  if (/\/admin\/|\(admin\)|manage\/user|CategoryManagement|AiUsage/.test(f)) return 'admin';
  if (/\/instructor|\(instructor\)|\/manage\/|QuizBuilder|quiz-builder|QuizBlueprint|QuizQuestionEditor|QuizTemplate|LessonModal|lesson\/LessonTopic|RichTextEditor|AddMaterial|CreateAssignment|AssignmentSubmissions|QuizAttemptsGrading|GradeImport|InstructorQuickTools|CoursePicker|EditCourse|CourseAnalytics|StudentRiskPanel|RiskAttention|StudentMetricsTable|QuestionTypeEditor|QuestionContentEditor/.test(f)) return 'instructor';
  if (/Navbar|NotificationBell|FloatingChat|Footer|modal-context|CalendarView|calendar\/|messages|workspace|collab|MediaLightbox|ForwardMessage|layout/.test(f)) return 'shared';
  return 'student';
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, (m, p1) => p1 + ' '.repeat(m.length - p1.length))
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, ' ');
}

const lineOf = (code, index) => code.slice(0, index).split('\n').length;

const ON_DEMAND = /<InfoTip\b[^>]*>([\s\S]*?)<\/InfoTip>/g;

function audit(src) {
  const stripped = stripComments(src);
  let onDemandSentences = 0;
  // Bỏ phần chữ trong InfoTip khỏi mã để đo câu luôn hiện; giữ nguyên số dòng.
  const code = stripped.replace(ON_DEMAND, (block, inner) => {
    for (const part of inner.split(/<[^>]*>/)) {
      const text = part.trim();
      if (text && VI.test(text) && words(text) >= 6) onDemandSentences += 1;
    }
    return block.replace(/[^\n]/g, ' ');
  });
  const sentences = [];
  const located = [];
  const keep = (text, index) => {
    if (text && VI.test(text) && words(text) >= 6) {
      sentences.push(text);
      located.push({ line: lineOf(code, index), text });
    }
  };
  // Chữ nằm giữa hai thẻ JSX: >...<
  for (const m of code.matchAll(/>([^<>{}\n]*(?:\{[^{}<>]*\}[^<>{}\n]*)*)</g)) keep(m[1].trim(), m.index);
  for (const m of code.matchAll(TEXT_PROPS)) keep(m[3].trim(), m.index);
  const count = (re) => (code.match(re) || []).length;
  let emoji = 0;
  for (const line of code.split('\n')) {
    if (/^\s*import\b/.test(line)) continue;
    for (const ch of line) if (EMOJI.test(ch) && !/[©®™]/.test(ch)) emoji += 1;
  }
  return {
    helperSentences: sentences.length,
    helperWords: sentences.reduce((sum, s) => sum + words(s), 0),
    onDemandSentences,
    emoji,
    fontBlack: count(/\bfont-(?:black|extrabold)\b/g),
    tinyText: count(/\btext-\[(?:8|9|10|11)px\]/g) + count(/fontSize:\s*(?:8|9|10|11)\b/g),
    gradients: count(/\bbg-gradient-to-|LinearGradient\b/g),
    tintedBoxes: count(/className=["'`][^"'`]*\bbg-[a-z]+-50\b[^"'`]*\bborder\b[^"'`]*["'`]/g),
    nativeDialogs: count(/\bwindow\.(?:confirm|alert)\s*\(/g),
    uppercase: count(/\buppercase\b|textTransform:\s*['"]uppercase['"]/g),
    samples: sentences.slice(0, 3),
    located,
  };
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(full);
  }
  return out;
}

const files = [];
for (const { app, dir } of SOURCES) {
  for (const full of walk(path.join(ROOT, dir))) {
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (EXCLUDE.some((re) => re.test(rel))) continue;
    files.push({ app, file: rel, role: role(rel), ...audit(readFileSync(full, 'utf8')) });
  }
}

const METRICS = ['helperSentences', 'helperWords', 'onDemandSentences', 'emoji', 'fontBlack', 'tinyText', 'gradients', 'tintedBoxes', 'nativeDialogs', 'uppercase'];
const sum = (rows) => Object.fromEntries(METRICS.map((m) => [m, rows.reduce((total, r) => total + r[m], 0)]));
const groups = {};
for (const row of files) {
  for (const key of [`${row.app}`, `${row.app}:${row.role}`]) (groups[key] ??= []).push(row);
}
const totals = Object.fromEntries(Object.entries(groups).sort().map(([key, rows]) => [key, sum(rows)]));

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json');
if (jsonAt >= 0) {
  writeFileSync(path.resolve(args[jsonAt + 1]), JSON.stringify({ generatedAt: new Date().toISOString(), totals, files: files.map(({ located, ...rest }) => rest) }, null, 2));
}

console.log('Nhóm'.padEnd(20) + METRICS.map((m) => m.padStart(18)).join(''));
for (const [key, row] of Object.entries(totals)) console.log(key.padEnd(20) + METRICS.map((m) => String(row[m]).padStart(18)).join(''));

// --file <đuôi đường dẫn>: liệt kê từng câu giải thích kèm số dòng để sửa.
const fileAt = args.indexOf('--file');
if (fileAt >= 0) {
  const wanted = args[fileAt + 1].replace(/\\/g, '/');
  for (const row of files.filter((f) => f.file.endsWith(wanted))) {
    console.log(`\n${row.file} — ${row.helperSentences} câu`);
    for (const { line, text } of [...row.located].sort((a, b) => a.line - b.line)) console.log(`  ${String(line).padStart(5)}  ${text.slice(0, 160)}`);
  }
}

const topAt = args.indexOf('--top');
if (topAt >= 0) {
  const n = Number(args[topAt + 1]) || 15;
  console.log(`\nTop ${n} file nhiều câu giải thích:`);
  for (const row of [...files].sort((a, b) => b.helperSentences - a.helperSentences).slice(0, n)) {
    console.log(`${String(row.helperSentences).padStart(4)}  ${row.role.padEnd(10)} ${row.file}`);
  }
}
