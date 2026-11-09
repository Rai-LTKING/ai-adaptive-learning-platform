/**
 * Stack kiểm thử cục bộ cho đo hiệu năng và E2E mobile ↔ backend, chạy trên database RIÊNG `lms_db_test`.
 *
 *   node scripts/test-stack.mjs up        # tạo lms_db_test (nếu chưa có), dựng lại từ migration, seed, bật 4 service
 *   node scripts/test-stack.mjs up --no-seed     # bật service trên dữ liệu đang có
 *   node scripts/test-stack.mjs sample    # thêm dữ liệu học kỳ mẫu (scripts/seed-sample-data.mjs) khi service đang chạy
 *   node scripts/test-stack.mjs status    # kiểm tra health 4 service
 *   node scripts/test-stack.mjs down      # tắt các service do script này bật (không đụng tiến trình khác)
 *
 * An toàn: mọi bước ghi DB (migrate reset, seed — cả hai XÓA SẠCH dữ liệu) chỉ chạy khi DATABASE_URL trỏ tới database
 * có tên kết thúc bằng `_test`. Redis dùng DB số 1, Qdrant dùng collection `lms_chunks_test` để không lẫn dữ liệu dev.
 * Cần Docker hạ tầng đang chạy: docker compose --env-file .env -f docker/docker-compose.yml up -d
 */
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATE_DIR = path.join(tmpdir(), 'lms-test-stack');
const PIDS_FILE = path.join(STATE_DIR, 'pids.json');
const TEST_DB = process.env.TEST_DB_NAME || 'lms_db_test';

export const SERVICES = [
  { name: 'lms-api', health: 'http://127.0.0.1:4000/api/health', cwd: 'services/lms-api', cmd: 'tsx', args: ['src/index.ts'] },
  { name: 'collab', health: 'http://127.0.0.1:5002/health', cwd: 'services/collab-service', cmd: 'tsx', args: ['src/index.ts'] },
  { name: 'analytics', health: 'http://127.0.0.1:5003/health', cwd: 'services/analytics-service', cmd: 'tsx', args: ['src/index.ts'] },
  { name: 'ai', health: 'http://127.0.0.1:8000/health', cwd: '.', cmd: 'node', args: ['scripts/run-ai-service.mjs', '--no-reload'] },
  { name: 'gateway', health: 'http://127.0.0.1:8080/health', cwd: 'services/api-gateway', cmd: 'tsx', args: ['src/index.ts'] },
];

/** URL Postgres của database test (đổi tên database trong DATABASE_URL gốc). */
export function testDatabaseUrl(base = process.env.DATABASE_URL) {
  if (!base) throw new Error('Thiếu DATABASE_URL trong .env');
  const url = new URL(base);
  url.pathname = `/${TEST_DB}`;
  return url.toString();
}

export function testEnv() {
  const databaseUrl = testDatabaseUrl();
  return {
    ...process.env,
    DATABASE_URL: databaseUrl,
    REDIS_URL: 'redis://localhost:6379/1',
    COLLAB_SYNC_REDIS_URL: 'redis://localhost:6379/1',
    QDRANT_COLLECTION: 'lms_chunks_test',
    QUERY_STATS: '1',
    NODE_ENV: 'test',
  };
}

function assertTestDatabase(url) {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) throw new Error(`Từ chối ghi vào database "${name}": chỉ chạy trên database *_test.`);
}

function run(cmd, args, env, label) {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`${label} thất bại (exit ${result.status})`);
}

function ensureDatabase() {
  const user = process.env.POSTGRES_USER || 'postgres';
  const exists = spawnSync('docker', ['exec', 'lms_postgres', 'psql', '-U', user, '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname='${TEST_DB}'`], { encoding: 'utf8' });
  if (exists.status !== 0) throw new Error(`Không truy cập được Postgres trong container lms_postgres: ${exists.stderr}`);
  if (exists.stdout.trim() === '1') return console.log(`✓ Database ${TEST_DB} đã có`);
  const created = spawnSync('docker', ['exec', 'lms_postgres', 'psql', '-U', user, '-d', 'postgres', '-c', `CREATE DATABASE ${TEST_DB}`], { encoding: 'utf8' });
  if (created.status !== 0) throw new Error(`Tạo ${TEST_DB} thất bại: ${created.stderr}`);
  console.log(`✓ Đã tạo database ${TEST_DB}`);
}

/** Dựng lại database test từ chuỗi migration (giống lms_db khi chạy migrate deploy), không dùng db push. */
function prepareSchema(env) {
  assertTestDatabase(env.DATABASE_URL);
  run('npx', ['prisma', 'migrate', 'reset', '--force', '--skip-seed', '--skip-generate', '--schema=packages/database/prisma/schema.prisma'], env, `Dựng ${TEST_DB} từ migration`);
}

function seed(env) {
  assertTestDatabase(env.DATABASE_URL);
  run('npx', ['tsx', 'packages/database/prisma/seed.ts'], env, `Seed dữ liệu mẫu vào ${TEST_DB}`);
}

function sample(env) {
  assertTestDatabase(env.DATABASE_URL);
  run('node', ['scripts/seed-sample-data.mjs'], env, `Dữ liệu học kỳ mẫu vào ${TEST_DB}`);
}

async function health(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: body.status ?? res.status };
  } catch {
    return { ok: false, status: 'down' };
  }
}

async function waitHealthy(service, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const h = await health(service.health);
    if (h.ok) return h;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { ok: false, status: 'timeout' };
}

function loadPids() {
  return existsSync(PIDS_FILE) ? JSON.parse(readFileSync(PIDS_FILE, 'utf8')) : {};
}

async function up({ seedData }) {
  mkdirSync(STATE_DIR, { recursive: true });
  const env = testEnv();
  for (const s of SERVICES) {
    const h = await health(s.health);
    if (h.ok) throw new Error(`${s.name} đang chạy ở ${s.health}. Tắt service dev trước khi bật stack test (tránh trộn dữ liệu).`);
  }
  ensureDatabase();
  if (seedData) {
    prepareSchema(env);
    seed(env);
  }
  const pids = {};
  for (const s of SERVICES) {
    const log = path.join(STATE_DIR, `${s.name}.log`);
    const out = openSync(log, 'w');
    const bin = s.cmd === 'tsx' ? path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx') : process.execPath;
    const child = spawn(bin, s.args, { cwd: path.join(ROOT, s.cwd), env, stdio: ['ignore', out, out], detached: true, shell: process.platform === 'win32' && s.cmd === 'tsx' });
    child.unref();
    pids[s.name] = child.pid;
    console.log(`▶ Bật ${s.name} (pid ${child.pid}) — log: ${log}`);
  }
  writeFileSync(PIDS_FILE, JSON.stringify(pids, null, 2));
  for (const s of SERVICES) {
    const h = await waitHealthy(s, s.name === 'ai' ? 180_000 : 90_000);
    console.log(`${h.ok ? '✓' : '✗'} ${s.name}: ${h.status}`);
    if (!h.ok && s.name !== 'ai') throw new Error(`${s.name} không khởi động được — xem ${path.join(STATE_DIR, `${s.name}.log`)}`);
  }
}

function down() {
  const pids = loadPids();
  for (const [name, pid] of Object.entries(pids)) {
    const killed = process.platform === 'win32'
      ? spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' })
      : spawnSync('kill', ['-TERM', `-${pid}`], { encoding: 'utf8' });
    console.log(`${killed.status === 0 ? '■ Đã tắt' : '· Không còn chạy'} ${name} (pid ${pid})`);
  }
  rmSync(PIDS_FILE, { force: true });
}

async function status() {
  for (const s of SERVICES) {
    const h = await health(s.health);
    console.log(`${h.ok ? '✓' : '✗'} ${s.name.padEnd(10)} ${s.health} → ${h.status}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const command = process.argv[2] ?? 'status';
  const actions = { up: () => up({ seedData: !process.argv.includes('--no-seed') }), down, status, sample: () => sample(testEnv()) };
  if (!actions[command]) {
    console.error('Dùng: node scripts/test-stack.mjs up|down|status|sample [--no-seed]');
    process.exit(1);
  }
  Promise.resolve(actions[command]()).catch((error) => {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  });
}
