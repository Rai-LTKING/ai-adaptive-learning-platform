/**
 * Đo hiệu năng các API mà app mobile gọi nhiều nhất, trên stack test (node scripts/test-stack.mjs up).
 *
 *   node scripts/perf-baseline.mjs                         # ghi docs/perf/baseline.json
 *   node scripts/perf-baseline.mjs --out docs/perf/after.json --compare docs/perf/baseline.json
 *   node scripts/perf-baseline.mjs --bundle                # đo thêm kích thước bundle Hermes (.hbc) của mobile
 *
 * Mỗi endpoint: thời gian (trung vị 3 lần), số câu SQL (đọc /__debug/query-count, cần QUERY_STATS=1 — test-stack
 * đã bật), kích thước phản hồi thô và kích thước thực truyền khi gửi Accept-Encoding: gzip.
 * "Màn hình" mô phỏng đúng các request app mobile bắn khi mở màn đó (xem SCREENS) để đếm số request / tổng thời gian.
 */
import 'dotenv/config';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const OUT = arg('--out', 'docs/perf/baseline.json');
const COMPARE = arg('--compare', null);
const MD = arg('--md', 'docs/perf/comparison.md');
const RUNS = Number(arg('--runs', '3'));

const GATEWAY = (process.env.GATEWAY_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

export const BASES = {
  gateway: GATEWAY,
  lms: GATEWAY,
  collab: GATEWAY,
  analytics: GATEWAY,
  ai: GATEWAY,
};

/** GET/POST thô qua node:http để đo đúng số byte trên dây (fetch tự giải nén). */
export function request(method, url, { token, body, gzip = true } = {}) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...(gzip ? { 'Accept-Encoding': 'gzip' } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', async () => {
        const wire = Buffer.concat(chunks);
        let raw = wire;
        if (res.headers['content-encoding'] === 'gzip') raw = (await import('node:zlib')).gunzipSync(wire);
        let json = null;
        try { json = JSON.parse(raw.toString('utf8')); } catch { /* không phải JSON */ }
        resolve({ status: res.statusCode, ms: performance.now() - started, wireBytes: wire.length, rawBytes: raw.length, encoding: res.headers['content-encoding'] ?? 'identity', json, headers: res.headers });
      });
    });
    req.on('error', reject);
    req.setTimeout(60_000, () => req.destroy(new Error(`timeout ${url}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

async function queryCount(service) {
  if (!['lms', 'collab', 'analytics'].includes(service)) return null;
  const res = await request('GET', `${BASES[service]}/__debug/query-count/${service}`, { gzip: false });
  return res.status === 200 ? res.json.count : null;
}

export async function login(identifier, password) {
  const res = await request('POST', `${BASES.lms}/api/auth/login`, { body: { identifier, password } });
  const data = res.json?.data ?? res.json;
  if (!data?.accessToken) throw new Error(`Đăng nhập ${identifier} thất bại: ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
  return { token: data.accessToken, refreshToken: data.refreshToken, user: data.user };
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function measure(results, key, service, path_, token, method = 'GET', body) {
  const url = `${BASES[service]}${path_}`;
  const before = await queryCount(service);
  const first = await request(method, url, { token, body });
  const afterFirst = await queryCount(service);
  const times = [first.ms];
  for (let i = 1; i < RUNS && method === 'GET'; i += 1) times.push((await request(method, url, { token, body })).ms);
  const entry = {
    service,
    path: path_.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'),
    status: first.status,
    ms: Math.round(median(times)),
    queries: before === null || afterFirst === null ? null : afterFirst - before,
    rawBytes: first.rawBytes,
    gzipBytes: gzipSync(Buffer.from(JSON.stringify(first.json ?? ''))).length,
    wireBytes: first.wireBytes,
    encoding: first.encoding,
  };
  results[key] = entry;
  console.log(`${String(entry.status).padEnd(4)} ${String(entry.ms).padStart(5)}ms q=${String(entry.queries ?? '-').padStart(4)} raw=${String(entry.rawBytes).padStart(7)} wire=${String(entry.wireBytes).padStart(7)} ${key}`);
  return first.json?.data ?? first.json;
}

/** Mô phỏng một màn mobile: chạy song song đúng các request app bắn khi mở màn, đếm request + tổng thời gian. */
async function screen(results, key, calls) {
  const started = performance.now();
  const responses = await Promise.all(calls.map(([service, p, token]) => request('GET', `${BASES[service]}${p}`, { token })));
  const entry = {
    requests: calls.length,
    ms: Math.round(performance.now() - started),
    wireBytes: responses.reduce((s, r) => s + r.wireBytes, 0),
    failed: responses.filter((r) => r.status >= 400).length,
  };
  results[key] = entry;
  console.log(`SCREEN ${key}: ${entry.requests} request, ${entry.ms}ms, ${entry.wireBytes} byte${entry.failed ? `, ${entry.failed} lỗi` : ''}`);
}

function flushTestRedis() {
  spawnSync('docker', ['exec', 'lms_redis', 'redis-cli', '-n', '1', 'FLUSHDB'], { encoding: 'utf8' });
}

function bundleSize() {
  const out = path.join(tmpdir(), 'lms-perf-export');
  rmSync(out, { recursive: true, force: true });
  const res = spawnSync('npx', ['expo', 'export', '--platform', 'android', '--output-dir', out], { cwd: path.join(ROOT, 'apps/mobile'), encoding: 'utf8', shell: process.platform === 'win32' });
  if (res.status !== 0) return { error: res.stderr.slice(-500) };
  const dir = path.join(out, '_expo/static/js/android');
  const file = readdirSync(dir).find((f) => f.endsWith('.hbc'));
  return { file, bytes: statSync(path.join(dir, file)).size };
}

/**
 * Các request màn mobile bắn khi mở (giữ khớp với apps/mobile/src/app/...). Bản trước tối ưu được ghi lại trong
 * docs/perf/baseline.json (Tổng quan GV 2N+4 request, Chấm bài 1+N+số quiz, Home SV gọi phân tích từng khóa).
 */
const SCREENS = {
  // (instructor)/(tabs)/index.tsx: overview + high-risk + grading/queue + activity + chuông (unread-count)
  instructorHome: (ins) => [
    ['analytics', '/api/analytics/instructor/overview', ins.token],
    ['analytics', '/api/analytics/instructor/high-risk?limit=3', ins.token],
    ['lms', '/api/grading/queue', ins.token],
    ['analytics', `/api/analytics/courses/${ins.courses[0].id}/activity-feed?limit=20`, ins.token],
    ['lms', '/api/notifications/unread-count', ins.token],
  ],
  // (instructor)/(tabs)/grading.tsx: một hàng đợi gộp cho cả bài tập và quiz
  instructorGradingQuizzes: (ins) => [['lms', '/api/grading/queue', ins.token]],
  // (student)/(tabs)/index.tsx: my-courses + recommendations + calendar + me/daily + chuông
  studentHome: (st) => [
    ['lms', '/api/enrollments/my-courses', st.token],
    ['ai', '/api/ai/recommendations?limit=10', st.token],
    ['lms', `/api/calendar/events?month=${new Date().getMonth() + 1}&year=${new Date().getFullYear()}`, st.token],
    ['analytics', '/api/analytics/me/daily?days=14', st.token],
    ['lms', '/api/notifications/unread-count', st.token],
  ],
  // Web: trang khóa học của sinh viên (app/courses/[id]/page.tsx).
  webCoursePage: (st) => [
    ['lms', `/api/courses/${st.courseIds[0]}`, st.token],
    ['lms', `/api/enrollments/${st.courseIds[0]}/status`, st.token],
    ['lms', `/api/courses/${st.courseIds[0]}/assignments`, st.token],
    ['lms', '/api/notifications/unread-count', st.token],
  ],
  // Web: dashboard giảng viên (app/instructor/page.tsx).
  webInstructorDashboard: (ins) => [
    ['lms', '/api/courses/instructor/my-created', ins.token],
    ['lms', '/api/categories', ins.token],
    ['lms', '/api/grading/queue', ins.token],
    ['lms', '/api/notifications/unread-count', ins.token],
  ],
  // Web: thư viện đề — cách cũ gọi chi tiết từng khóa để lấy tên quiz (giữ để so sánh trong cùng lần đo).
  webQuizLibraryBefore: (ins) => [
    ['lms', '/api/courses/instructor/my-created', ins.token],
    ...ins.courses.map((course) => ['lms', `/api/courses/${course.id}`, ins.token]),
  ],
  // Web: thư viện đề hiện tại — danh sách khóa + endpoint gộp quiz.
  webQuizLibrary: (ins) => [
    ['lms', '/api/courses/instructor/my-created', ins.token],
    ['lms', '/api/courses/instructor/my-quizzes', ins.token],
  ],
};

async function main() {
  flushTestRedis();
  const results = { endpoints: {}, screens: {}, meta: { at: new Date().toISOString(), runs: RUNS } };
  const E = results.endpoints;
  const month = new Date().getMonth() + 1;
  const year = new Date().getFullYear();

  // ---- Sinh viên demo
  const st = await login('22692271', 'Sinhvien@123456');
  await measure(E, 'auth.me', 'lms', '/api/auth/me', st.token);
  const mine = await measure(E, 'enrollments.mine', 'lms', '/api/enrollments/my-courses', st.token);
  st.courseIds = (mine.enrollments ?? []).map((e) => e.course_id ?? e.course?.id);
  const courseId = st.courseIds[0];
  await measure(E, 'courses.list', 'lms', '/api/courses?status=PUBLISHED', st.token);
  const detail = await measure(E, 'courses.detail', 'lms', `/api/courses/${courseId}`, st.token);
  await measure(E, 'enrollments.status', 'lms', `/api/enrollments/${courseId}/status`, st.token);
  const lessonId = detail.course?.lessons?.[0]?.id;
  if (lessonId) await measure(E, 'lessons.get', 'lms', `/api/lessons/${lessonId}`, st.token);
  await measure(E, 'assignments.byCourse.student', 'lms', `/api/courses/${courseId}/assignments`, st.token);
  await measure(E, 'calendar.events', 'lms', `/api/calendar/events?month=${month}&year=${year}`, st.token);
  await measure(E, 'notifications.list', 'lms', '/api/notifications?limit=50', st.token);
  await measure(E, 'grades.transcript', 'lms', '/api/grades/student/academic-transcript', st.token);
  await measure(E, 'grades.gradebook.student', 'lms', `/api/courses/${courseId}/grades/gradebook`, st.token);
  const quizId = detail.course?.quizzes?.[0]?.id;
  if (quizId) await measure(E, 'quizzes.get', 'lms', `/api/quizzes/${quizId}`, st.token);
  await measure(E, 'analytics.me', 'analytics', '/api/analytics/me', st.token);
  await measure(E, 'analytics.meCourse', 'analytics', `/api/analytics/me/courses/${courseId}`, st.token);
  await measure(E, 'collab.conversations', 'collab', '/api/conversations', st.token);
  await measure(E, 'ai.recommendations', 'ai', '/api/ai/recommendations?limit=10', st.token);

  // ---- Giảng viên có nhiều khóa nhất trong dữ liệu mẫu
  let ins = null;
  for (const email of ['triettran@lms.edu.vn', 'gv.hoa@lms.edu.vn', 'gv.khoa@lms.edu.vn', 'giangvien@lms.edu.vn']) {
    const s = await login(email, 'Giangvien@123456').catch(() => null);
    if (!s) continue;
    const r = await request('GET', `${BASES.lms}/api/courses/instructor/my-created`, { token: s.token });
    s.courses = (r.json?.data?.courses ?? []).filter((c) => c.status !== 'DRAFT');
    if (!ins || s.courses.length > ins.courses.length) ins = s;
  }
  // Khóa có nhiều hoạt động nhất (feed rỗng thì không đo được chi phí dựng feed).
  let icid = ins.courses[0].id;
  let most = -1;
  for (const c of ins.courses) {
    const r = await request('GET', `${BASES.analytics}/api/analytics/courses/${c.id}/activity-feed?limit=20`, { token: ins.token });
    const n = r.json?.data?.items?.length ?? 0;
    if (n > most) { most = n; icid = c.id; }
  }
  ins.courses.sort((x, y) => (x.id === icid ? -1 : y.id === icid ? 1 : 0));
  await measure(E, 'courses.myCreated', 'lms', '/api/courses/instructor/my-created', ins.token);
  await measure(E, 'analytics.instructorOverview', 'analytics', '/api/analytics/instructor/overview', ins.token);
  await measure(E, 'analytics.courseStudents', 'analytics', `/api/analytics/courses/${icid}/students`, ins.token);
  await measure(E, 'analytics.activityFeed', 'analytics', `/api/analytics/courses/${icid}/activity-feed?limit=20`, ins.token);
  await measure(E, 'assignments.byCourse.instructor', 'lms', `/api/courses/${icid}/assignments`, ins.token);
  await measure(E, 'enrollments.roster', 'lms', `/api/enrollments/courses/${icid}/students`, ins.token);
  await measure(E, 'grades.teachingAnalytics', 'lms', '/api/grades/instructor/teaching-analytics', ins.token);
  await measure(E, 'grades.gradebook.instructor', 'lms', `/api/courses/${icid}/grades/gradebook`, ins.token);
  ins.quizIds = [];
  for (const c of ins.courses) {
    const d = await request('GET', `${BASES.lms}/api/courses/${c.id}`, { token: ins.token });
    ins.quizIds.push(...(d.json?.data?.course?.quizzes ?? []).map((q) => q.id));
  }
  if (ins.quizIds[0]) await measure(E, 'quizzes.review', 'lms', `/api/quizzes/${ins.quizIds[0]}/attempts/review`, ins.token);

  // ---- Admin
  const ad = await login('admin@lms.edu.vn', 'Admin@123456');
  await measure(E, 'auth.users', 'lms', '/api/auth/users', ad.token);
  await measure(E, 'analytics.adminOverview', 'analytics', '/api/analytics/admin/overview', ad.token);

  // ---- Màn hình
  flushTestRedis();
  await screen(results.screens, 'studentHome', SCREENS.studentHome(st));
  await screen(results.screens, 'instructorHome', SCREENS.instructorHome(ins));
  await screen(results.screens, 'instructorGradingQuizzes', SCREENS.instructorGradingQuizzes(ins));
  await screen(results.screens, 'webCoursePage', SCREENS.webCoursePage(st));
  await screen(results.screens, 'webInstructorDashboard', SCREENS.webInstructorDashboard(ins));
  await screen(results.screens, 'webQuizLibraryBefore', SCREENS.webQuizLibraryBefore(ins));
  await screen(results.screens, 'webQuizLibrary', SCREENS.webQuizLibrary(ins));

  if (process.argv.includes('--bundle')) {
    results.bundle = bundleSize();
    console.log(`BUNDLE ${JSON.stringify(results.bundle)}`);
  }

  mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  writeFileSync(path.join(ROOT, OUT), `${JSON.stringify(results, null, 2)}\n`);
  console.log(`\n✓ Ghi ${OUT}`);
  if (COMPARE && existsSync(path.join(ROOT, COMPARE))) compare(JSON.parse(readFileSync(path.join(ROOT, COMPARE), 'utf8')), results);
}

function pct(before, after) {
  if (!before) return '';
  return `${Math.round(((after - before) / before) * 100)}%`;
}

/** Bảng so sánh trước/sau (in ra + ghi `--md`, mặc định docs/perf/comparison.md). */
function compare(base, now) {
  const rows = ['| Endpoint | ms trước → sau | SQL trước → sau | Byte truyền trước → sau |', '|---|---|---|---|'];
  for (const [key, b] of Object.entries(base.endpoints)) {
    const a = now.endpoints[key];
    if (!a) continue;
    rows.push(`| ${key} | ${b.ms} → ${a.ms} (${pct(b.ms, a.ms)}) | ${b.queries ?? '-'} → ${a.queries ?? '-'} (${pct(b.queries, a.queries)}) | ${b.wireBytes} → ${a.wireBytes} (${pct(b.wireBytes, a.wireBytes)}) |`);
  }
  rows.push('', '| Màn hình | Request trước → sau | ms trước → sau | Byte trước → sau |', '|---|---|---|---|');
  for (const [key, b] of Object.entries(base.screens)) {
    const a = now.screens[key];
    if (!a) continue;
    rows.push(`| ${key} | ${b.requests} → ${a.requests} | ${b.ms} → ${a.ms} (${pct(b.ms, a.ms)}) | ${b.wireBytes} → ${a.wireBytes} (${pct(b.wireBytes, a.wireBytes)}) |`);
  }
  if (base.bundle?.bytes && now.bundle?.bytes) rows.push('', `Bundle Android (.hbc): ${base.bundle.bytes} → ${now.bundle.bytes} byte (${pct(base.bundle.bytes, now.bundle.bytes)})`);
  const md = `# So sánh hiệu năng API mobile\n\nTrước: ${base.meta.at} · Sau: ${now.meta.at}\n\n${rows.join('\n')}\n`;
  writeFileSync(path.join(ROOT, MD), md);
  console.log(`\n${md}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(`✗ ${error.stack ?? error.message}`);
    process.exit(1);
  });
}
