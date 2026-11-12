/**
 * Chạy toàn bộ bộ kiểm thử của monorepo và ghi bảng tổng hợp vào docs/test-results.md (dùng cho báo cáo).
 *
 *   node scripts/test-summary.mjs                 # unit test các workspace, mobile (jest), ai-service (pytest)
 *   node scripts/test-summary.mjs --integration   # thêm test route lms-api trên lms_db_test
 *                                                 # (tự chạy scripts/test-stack.mjs up / down; cần Docker hạ tầng)
 *   node scripts/test-summary.mjs --skip-mobile   # bỏ qua jest mobile (chạy lâu)
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

/** Đếm kết quả từ output của node:test, jest hoặc pytest. */
function parseCounts(out) {
  const node = (k) => Number((new RegExp(`^# ${k} (\\d+)`, 'm').exec(out) ?? [])[1] ?? NaN);
  if (/^# tests \d+/m.test(out)) return { total: node('tests'), pass: node('pass'), fail: node('fail'), skip: node('skipped') + (node('todo') || 0) };
  const jest = /^Tests:\s+(.*?)(\d+) total/m.exec(out);
  if (jest) {
    const n = (k) => Number((new RegExp(`(\\d+) ${k}`).exec(jest[1]) ?? [])[1] ?? 0);
    return { total: Number(jest[2]), pass: n('passed'), fail: n('failed'), skip: n('skipped') + n('todo') };
  }
  // pytest: "===== 145 passed in 13.36s =====" hoặc dạng -q "145 passed in 13.36s"
  const pyLine = out.split('\n').filter((l) => /\d+ (passed|failed|error)[^\n]* in [\d.]+s/.test(l)).pop() ?? '';
  const py = /^=*\s*(.*?) in [\d.]+s/.exec(pyLine.trim());
  if (py) {
    const n = (k) => Number((new RegExp(`(\\d+) ${k}`).exec(py[1]) ?? [])[1] ?? 0);
    const pass = n('passed');
    const fail = n('failed') + n('error');
    const skip = n('skipped') + n('deselected');
    return { total: pass + fail + skip, pass, fail, skip };
  }
  return null;
}

function run(cmd, cmdArgs, opts = {}) {
  const t0 = Date.now();
  const r = spawnSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8', shell: isWin, maxBuffer: 64 * 1024 * 1024, ...opts });
  return { out: `${r.stdout ?? ''}\n${r.stderr ?? ''}`, status: r.status, seconds: Math.round((Date.now() - t0) / 1000) };
}

const ws = (workspace, script = 'test') => [npm, ['run', script, `--workspace=${workspace}`]];
const venvPython = path.join(root, 'services/ai-service/.venv', isWin ? 'Scripts/python.exe' : 'bin/python');

const suites = [
  { name: 'packages/learning-events', layer: 'Gói dùng chung', cmd: ws('packages/learning-events') },
  { name: 'packages/quiz-domain', layer: 'Gói dùng chung', cmd: ws('packages/quiz-domain') },
  { name: 'packages/ui-semantics', layer: 'Gói dùng chung', cmd: ws('packages/ui-semantics') },
  { name: 'services/api-gateway', layer: 'Backend', cmd: ws('services/api-gateway') },
  { name: 'services/lms-api (unit)', layer: 'Backend', cmd: ws('services/lms-api') },
  { name: 'services/collab-service', layer: 'Backend', cmd: ws('services/collab-service') },
  { name: 'services/analytics-service', layer: 'Backend', cmd: ws('services/analytics-service') },
  { name: 'services/ai-service (pytest)', layer: 'Backend (Python)', cmd: [existsSync(venvPython) ? venvPython : 'python', ['-m', 'pytest', '-q']], cwd: 'services/ai-service' },
  { name: 'apps/web', layer: 'Frontend Web', cmd: ws('apps/web') },
];
if (!args.has('--skip-mobile')) suites.push({ name: 'apps/mobile (jest)', layer: 'Frontend Mobile', cmd: [npm, ['test']], cwd: 'apps/mobile' });

let testDbUrl = null;
if (args.has('--integration')) {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${process.env.TEST_DB_NAME || 'lms_db_test'}`;
  testDbUrl = url.toString();
  suites.push({ name: 'services/lms-api (route, DB thật)', layer: 'Tích hợp', cmd: ws('services/lms-api', 'test:routes'), env: { DATABASE_URL: testDbUrl }, needsStack: true });
}

const rows = [];
let stackUp = false;
try {
  for (const s of suites) {
    if (s.needsStack && !stackUp) {
      console.log('▶ Dựng lms_db_test (scripts/test-stack.mjs up)…');
      const up = run('node', ['scripts/test-stack.mjs', 'up']);
      if (up.status !== 0) throw new Error(`test-stack up lỗi:\n${up.out.slice(-2000)}`);
      stackUp = true;
    }
    process.stdout.write(`▶ ${s.name}… `);
    const r = run(s.cmd[0], s.cmd[1], { cwd: path.join(root, s.cwd ?? ''), env: { ...process.env, ...(s.env ?? {}) } });
    const c = parseCounts(r.out);
    // Lượt unit của lms-api tự bỏ qua các test route (không có DB *_test); khi đã chạy dòng Tích hợp thì không đếm lại.
    if (c && s.name === 'services/lms-api (unit)' && testDbUrl) {
      c.total -= c.skip;
      c.skip = 0;
    }
    rows.push({ ...s, ...(c ?? { total: NaN, pass: NaN, fail: NaN, skip: NaN }), seconds: r.seconds, ok: r.status === 0 && !!c && c.fail === 0 });
    console.log(c ? `${c.pass}/${c.total} pass, ${c.fail} fail, ${c.skip} skip (${r.seconds}s)` : `không đọc được kết quả (exit ${r.status})`);
    if (!c || r.status !== 0) console.log(r.out.slice(-1500));
  }
} finally {
  if (stackUp) run('node', ['scripts/test-stack.mjs', 'down']);
}

const sum = (k) => rows.reduce((a, r) => a + (Number.isFinite(r[k]) ? r[k] : 0), 0);
const date = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const md = [
  '# Kết quả kiểm thử tự động',
  '',
  `Sinh bởi \`node scripts/test-summary.mjs${args.size ? ' ' + [...args].join(' ') : ''}\` lúc ${date}.`,
  '',
  '| Lớp | Bộ kiểm thử | Tổng | Đạt | Lỗi | Bỏ qua | Thời gian (s) |',
  '| :-- | :-- | --: | --: | --: | --: | --: |',
  ...rows.map((r) => `| ${r.layer} | ${r.name} | ${r.total} | ${r.pass} | ${r.fail} | ${r.skip} | ${r.seconds} |`),
  `| **Tổng** | | **${sum('total')}** | **${sum('pass')}** | **${sum('fail')}** | **${sum('skip')}** | ${sum('seconds')} |`,
  '',
  testDbUrl
    ? 'Test route lms-api chạy trên database `lms_db_test` dựng lại từ migration và seed (scripts/test-stack.mjs).'
    : 'Chưa gồm test route lms-api trên database thật (chạy thêm `--integration`). Các test này hiện ở cột "Bỏ qua" của lms-api (unit).',
  '',
].join('\n');
writeFileSync(path.join(root, 'docs/test-results.md'), md);
console.log(`\n${md}`);
renderPng(rows, date);

/** Ảnh bảng kết quả (docs/diagrams/test-results.png) để đưa vào báo cáo; bỏ qua nếu không có Edge/Chrome. */
function renderPng(rows, when) {
  const browser = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((b) => b && existsSync(b));
  if (!browser) return;
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const tr = (r) =>
    `<tr><td>${esc(r.layer)}</td><td class="m">${esc(r.name)}</td><td>${r.total}</td><td class="ok">${r.pass}</td><td class="${r.fail ? 'bad' : ''}">${r.fail}</td><td>${r.skip}</td><td>${r.seconds}</td></tr>`;
  const total = (k) => rows.reduce((a, r) => a + (Number.isFinite(r[k]) ? r[k] : 0), 0);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;padding:22px;width:1100px;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#0f172a}
    h1{font-size:20px;margin:0 0 4px} p{margin:0 0 14px;color:#475569;font-size:13px}
    table{border-collapse:collapse;width:100%;font-size:14px} th,td{border:1px solid #cbd5e1;padding:7px 10px;text-align:right}
    th{background:#0f172a;color:#fff} td:nth-child(1),td:nth-child(2),th:nth-child(1),th:nth-child(2){text-align:left}
    .m{font-family:Consolas,monospace;font-size:13px} .ok{color:#15803d;font-weight:bold} .bad{color:#b91c1c;font-weight:bold}
    tfoot td{font-weight:bold;background:#f1f5f9}
  </style></head><body>
    <h1>Kết quả kiểm thử tự động toàn hệ thống</h1>
    <p>node scripts/test-summary.mjs${args.size ? ' ' + esc([...args].join(' ')) : ''} · ${esc(when)}</p>
    <table><thead><tr><th>Lớp</th><th>Bộ kiểm thử</th><th>Tổng</th><th>Đạt</th><th>Lỗi</th><th>Bỏ qua</th><th>Thời gian (s)</th></tr></thead>
    <tbody>${rows.map(tr).join('')}</tbody>
    <tfoot><tr><td>Tổng</td><td></td><td>${total('total')}</td><td class="ok">${total('pass')}</td><td>${total('fail')}</td><td>${total('skip')}</td><td>${total('seconds')}</td></tr></tfoot></table>
    <script>document.body.setAttribute('data-height',String(Math.ceil(document.querySelector('table').getBoundingClientRect().bottom+22)))</script>
  </body></html>`;
  const htmlPath = path.join(root, 'docs/diagrams/test-results.html');
  const pngPath = path.join(root, 'docs/diagrams/test-results.png');
  writeFileSync(htmlPath, html);
  const url = `file:///${htmlPath.replace(/\\/g, '/')}`;
  const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2'];
  const dom = spawnSync(browser, [...common, '--window-size=1144,1200', '--dump-dom', url], { encoding: 'utf8' });
  const height = Number((/data-height="(\d+)"/.exec(dom.stdout ?? '') ?? [])[1]) || 700;
  spawnSync(browser, [...common, `--window-size=1144,${height}`, `--screenshot=${pngPath}`, url], { encoding: 'utf8' });
  if (existsSync(pngPath)) console.log(`✓ ${path.relative(root, pngPath)}`);
}
process.exit(rows.every((r) => r.ok) ? 0 : 1);
