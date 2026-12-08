/**
 * Chạy worker chấm Code trên máy này cho bản đã triển khai (Railway).
 *   npm run dev:code-worker:remote
 *
 * Railway không có Docker engine nên không tạo được sandbox; worker chạy ở máy có Docker Desktop và
 * kéo job từ bảng code_grading_jobs của database production (chỉ cần kết nối ra ngoài, không mở cổng).
 * Địa chỉ kết nối đọc từ `.env.worker` ở thư mục gốc (đã gitignore), không đụng tới `.env` của môi trường dev:
 *   DATABASE_URL           DATABASE_PUBLIC_URL của card Postgres (bắt buộc)
 *   REDIS_URL              REDIS_PUBLIC_URL của card Redis (đẩy kết quả realtime)
 *   COLLAB_SYNC_REDIS_URL  cùng giá trị REDIS_URL
 *   RABBITMQ_URL           địa chỉ TCP Proxy của card RabbitMQ (gửi QUIZ_GRADED sang analytics / ai-service)
 * Biến trong `.env.worker` được nạp trước nên thắng giá trị trong `.env` (dotenv của worker không ghi đè).
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env.worker');

if (!existsSync(envFile)) {
  console.error(`Thiếu ${envFile}. Tạo file này với DATABASE_URL, REDIS_URL, COLLAB_SYNC_REDIS_URL, RABBITMQ_URL của Railway.`);
  process.exit(1);
}

const vars = {};
for (const rawLine of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line.startsWith('#')) continue;
  const eq = line.indexOf('=');
  if (eq < 1) continue;
  const value = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  if (value) vars[line.slice(0, eq).trim()] = value;
}

const isLocal = (url) => /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url ?? '') || /^\w+:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url ?? '');
if (!vars.DATABASE_URL) {
  console.error('.env.worker chưa có DATABASE_URL.');
  process.exit(1);
}
const unfilled = Object.entries(vars).filter(([, value]) => /<[^>]+>/.test(value)).map(([key]) => key);
if (unfilled.length) {
  console.error(`.env.worker còn chỗ chưa điền (<...>): ${unfilled.join(', ')}. Copy nguyên giá trị từ tab Variables trên Railway.`);
  process.exit(1);
}
if (isLocal(vars.DATABASE_URL)) {
  console.error('DATABASE_URL trong .env.worker đang trỏ về máy này. Dùng `npm run dev:code-worker` cho database local.');
  process.exit(1);
}

const host = (url) => {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || '(mặc định)'}`;
  } catch {
    return '(URL không hợp lệ)';
  }
};
for (const key of ['DATABASE_URL', 'REDIS_URL', 'COLLAB_SYNC_REDIS_URL', 'RABBITMQ_URL']) {
  console.log(`${key.padEnd(22)} ${vars[key] ? host(vars[key]) : 'chưa đặt (bỏ qua)'}`);
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npm, ['run', 'worker:code', '--workspace=services/lms-api'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, ...vars, NODE_ENV: 'production' },
  shell: process.platform === 'win32',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
