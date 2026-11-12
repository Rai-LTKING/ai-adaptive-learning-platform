/**
 * Sinh lại hình ERD (docs/diagrams/database.png và erd.png) từ packages/database/prisma/schema.prisma.
 * Mỗi bảng là một thẻ: tên model (tên bảng), dòng khóa (PK / FK / UK) và các cột còn lại; các bảng xếp theo
 * 6 phân vùng nghiệp vụ dùng trong báo cáo. Số bảng, số enum đọc thẳng từ schema nên không bao giờ lệch.
 *
 *   node scripts/render-erd.mjs            # cần Microsoft Edge hoặc Google Chrome (chạy headless)
 *   node scripts/render-erd.mjs --html     # chỉ ghi file HTML (docs/diagrams/database.html) để xem trước
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schemaPath = path.join(root, 'packages/database/prisma/schema.prisma');
const outDir = path.join(root, 'docs/diagrams');
const htmlPath = path.join(outDir, 'database.html');
const pngPath = path.join(outDir, 'database.png');

/** 6 phân vùng nghiệp vụ (thứ tự = thứ tự trên hình). Model không có trong danh sách sẽ báo lỗi để không bị sót. */
const PARTITIONS = [
  {
    title: 'Người dùng, xác thực & thông báo',
    color: '#2563eb',
    models: ['Users', 'Students', 'Instructors', 'Otp_Codes', 'Notifications', 'System_Settings'],
  },
  {
    title: 'Khóa học, bài giảng, bài tập, bảng điểm & lịch học',
    color: '#15803d',
    models: ['Categories', 'Courses', 'Enrollments', 'Lessons', 'Course_Materials', 'Lesson_Completions', 'Lesson_Video_Progress', 'Assignments', 'Assignment_Submissions', 'Assessments', 'Grades', 'Calendar_Events'],
  },
  {
    title: 'Kiểm tra đánh giá, ngân hàng câu hỏi, ma trận đề & mẫu đề chia sẻ',
    color: '#c2410c',
    models: [
      'Quizzes', 'Questions', 'Quiz_Attempts', 'Quiz_Attempt_Answers', 'Code_Grading_Jobs', 'Quiz_Versions', 'Answer_Key_Revisions',
      'Question_Bank_Items', 'Question_Bank_Revisions', 'Course_Question_Topics', 'Course_Learning_Outcomes', 'Quiz_Blueprints', 'Quiz_Blueprint_Rows',
      'Quiz_Xml_Snapshots', 'Shared_Quiz_Templates', 'Shared_Quiz_Template_Versions', 'Shared_Quiz_Template_Access', 'Shared_Quiz_Template_Reports', 'Shared_Quiz_Template_Copies',
    ],
  },
  {
    title: 'Cộng tác nhóm, lớp học trực tuyến & điểm danh',
    color: '#7e22ce',
    models: [
      'Workspaces', 'Workspace_Members', 'Workspace_Channels', 'Workspace_Canvas', 'Shared_Notes', 'Shared_Note_Links', 'Workspace_Tasks',
      'Direct_Conversations', 'Direct_Conversation_Members', 'Chat_Messages', 'Polls', 'Poll_Options', 'Poll_Votes', 'Virtual_Classes', 'Attendance_Logs',
    ],
  },
  {
    title: 'Phân tích dữ liệu học tập & dự báo nguy cơ',
    color: '#0f766e',
    models: ['Activity_Logs', 'Learning_Daily_Stats', 'Student_Course_Metrics', 'AI_Analytics_Predictions', 'Risk_Interventions'],
  },
  {
    title: 'AI Tutor (RAG), học thích ứng, sinh học liệu & flashcard',
    color: '#b91c1c',
    models: ['Vector_Store_Chunks', 'AI_Tutor_Conversations', 'AI_Tutor_Messages', 'Lesson_Topics', 'Student_Topic_Mastery', 'Adaptive_Learning_Paths', 'AI_Generated_Contents', 'Practice_Sessions', 'AI_Usage_Logs', 'Flashcards'],
  },
];

// ---------------------------------------------------------------- đọc schema
const schema = readFileSync(schemaPath, 'utf8');
const enumNames = [...schema.matchAll(/^enum\s+(\w+)\s*\{/gm)].map((m) => m[1]);
const modelBlocks = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
const modelNames = new Set(modelBlocks.map((m) => m[1]));

function parseModel(name, body) {
  const lines = body.split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
  const table = (/@@map\("([^"]+)"\)/.exec(body) ?? [, name.toLowerCase()])[1];
  const fk = new Set();
  const uniqueBlock = new Set();
  // Khóa chính ghép: @@id([a, b])
  const compositeId = new Set(((/@@id\(\[([^\]]+)\]/.exec(body) ?? [])[1] ?? '').split(',').map((f) => f.trim()).filter(Boolean));
  for (const l of lines) {
    const rel = /@relation\([^)]*fields:\s*\[([^\]]+)\]/.exec(l);
    if (rel) rel[1].split(',').forEach((f) => fk.add(f.trim()));
    const uq = /^@@unique\(\[([^\]]+)\]/.exec(l);
    if (uq && !uq[1].includes(',')) uniqueBlock.add(uq[1].trim());
  }
  const fields = [];
  for (const l of lines) {
    if (l.startsWith('@@')) continue;
    const m = /^(\w+)\s+([\w]+)(\[\])?(\?)?(.*)$/.exec(l);
    if (!m) continue;
    const [, field, type, list, , attrs] = m;
    if (modelNames.has(type)) continue; // trường quan hệ, không phải cột
    fields.push({
      field,
      type: list ? `${type}[]` : type,
      pk: /@id\b/.test(attrs) || compositeId.has(field),
      uk: /@unique\b/.test(attrs) || uniqueBlock.has(field),
      fk: fk.has(field),
      isEnum: enumNames.includes(type),
    });
  }
  return { name, table, fields };
}

const models = new Map(modelBlocks.map((m) => [m[1], parseModel(m[1], m[2])]));
const placed = PARTITIONS.flatMap((p) => p.models);
const missing = [...models.keys()].filter((n) => !placed.includes(n));
const unknown = placed.filter((n) => !models.has(n));
if (missing.length || unknown.length) {
  console.error(`Chưa xếp phân vùng: ${missing.join(', ') || '-'} | Không có trong schema: ${unknown.join(', ') || '-'}`);
  process.exit(1);
}

// ---------------------------------------------------------------- HTML
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const SHORT_TYPE = { String: 'text', Int: 'int', Float: 'float', Boolean: 'bool', DateTime: 'timestamp', Json: 'jsonb', Decimal: 'decimal', BigInt: 'bigint' };
const typeLabel = (f) => (f.isEnum ? 'enum' : SHORT_TYPE[f.type.replace('[]', '')] ? SHORT_TYPE[f.type.replace('[]', '')] + (f.type.endsWith('[]') ? '[]' : '') : f.type);

function card(model, color) {
  const keys = model.fields.filter((f) => f.pk || f.fk || f.uk);
  const rest = model.fields.filter((f) => !(f.pk || f.fk || f.uk));
  const keyHtml = keys
    .map((f) => {
      const tags = [f.pk && 'PK', f.fk && 'FK', f.uk && 'UK'].filter(Boolean).join(' ');
      return `<span class="k"><b>${tags}</b> ${esc(f.field)}</span>`;
    })
    .join('');
  const restHtml = rest.map((f) => `<span>${esc(f.field)}<i>:${esc(typeLabel(f))}</i></span>`).join(', ');
  return `<div class="card" style="--c:${color}">
    <div class="head">${esc(model.name)} <small>(${esc(model.table)})</small></div>
    <div class="body"><div class="keys">${keyHtml}</div><div class="rest">${restHtml}</div></div>
  </div>`;
}

const sections = PARTITIONS.map(
  (p, i) => `<section style="--c:${p.color}">
    <h2>${i + 1}. ${esc(p.title.toUpperCase())} <span>(${p.models.length} bảng)</span></h2>
    <div class="grid">${p.models.map((n) => card(models.get(n), p.color)).join('')}</div>
  </section>`,
).join('');

const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>ERD</title><style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; width: 2400px; background: #fff; font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
  header { background: #0f172a; color: #fff; border-radius: 14px; padding: 16px 24px; text-align: center; margin-bottom: 18px; }
  header h1 { margin: 0; font-size: 28px; letter-spacing: .3px; }
  header p { margin: 6px 0 0; color: #cbd5e1; font-size: 15px; }
  main { columns: 2; column-gap: 18px; }
  section { break-inside: avoid; border: 2px solid var(--c); border-radius: 14px; padding: 12px; margin-bottom: 18px;
            background: color-mix(in srgb, var(--c) 5%, white); }
  h2 { margin: 2px 4px 12px; font-size: 17px; color: var(--c); }
  h2 span { font-weight: normal; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .card { border: 1.5px solid var(--c); border-radius: 8px; background: #fff; overflow: hidden; }
  .head { background: var(--c); color: #fff; font-weight: bold; font-size: 13.5px; padding: 6px 8px; text-align: center; }
  .head small { font-weight: normal; opacity: .9; }
  .body { padding: 6px 8px; font-size: 12px; line-height: 1.45; }
  .keys { display: flex; flex-wrap: wrap; gap: 2px 10px; margin-bottom: 3px; }
  .k b { color: var(--c); }
  .rest { color: #334155; }
  .rest i { color: #94a3b8; font-style: normal; }
</style></head><body>
  <header>
    <h1>LƯỢC ĐỒ THỰC THỂ LIÊN KẾT — POSTGRESQL 16 (${models.size} BẢNG, ${enumNames.length} KIỂU LIỆT KÊ)</h1>
    <p>Sinh tự động từ packages/database/prisma/schema.prisma bằng scripts/render-erd.mjs · PK: khóa chính · FK: khóa ngoại · UK: duy nhất</p>
  </header>
  <main>${sections}</main>
  <script>document.body.setAttribute('data-height', String(Math.ceil(document.querySelector('main').getBoundingClientRect().bottom + 6)));</script>
</body></html>`;

writeFileSync(htmlPath, html);
console.log(`✓ ${path.relative(root, htmlPath)}: ${models.size} bảng, ${enumNames.length} enum, ${PARTITIONS.length} phân vùng`);
for (const [i, p] of PARTITIONS.entries()) console.log(`   ${i + 1}. ${p.title}: ${p.models.length}`);
if (process.argv.includes('--html')) process.exit(0);

// ---------------------------------------------------------------- chụp PNG bằng trình duyệt headless
const browsers = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const browser = browsers.find((b) => existsSync(b));
if (!browser) {
  console.error('Không tìm thấy Edge/Chrome. Đặt CHROME_PATH hoặc mở database.html và chụp thủ công.');
  process.exit(1);
}
const url = pathToFileURL(htmlPath).href;
const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1'];
const dom = spawnSync(browser, [...common, '--window-size=2448,2000', '--dump-dom', url], { encoding: 'utf8' });
const height = Number((/data-height="(\d+)"/.exec(dom.stdout ?? '') ?? [])[1]) || 3000;
const shot = spawnSync(browser, [...common, `--window-size=2448,${height}`, `--screenshot=${pngPath}`, url], { encoding: 'utf8' });
if (shot.status !== 0 || !existsSync(pngPath)) {
  console.error(shot.stderr || 'Chụp màn hình thất bại.');
  process.exit(1);
}
copyFileSync(pngPath, path.join(root, 'erd.png'));
console.log(`✓ ${path.relative(root, pngPath)} (2448×${height}) và erd.png`);
