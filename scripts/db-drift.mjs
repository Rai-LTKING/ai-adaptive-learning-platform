/**
 * Kiểm tra schema.prisma khớp với chuỗi migration (drift = 0). Dùng database shadow riêng `lms_db_shadow`
 * (tạo nếu chưa có) trên cùng máy chủ Postgres trong DATABASE_URL — không đọc/ghi database chính.
 *
 *   npm run db:drift        # thoát 0 khi khớp, 2 khi lệch (in SQL còn thiếu)
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SHADOW_DB = process.env.SHADOW_DB_NAME || 'lms_db_shadow';
const base = process.env.DATABASE_URL;
if (!base) {
  console.error('Thiếu DATABASE_URL trong .env');
  process.exit(1);
}
const withDb = (name) => {
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
};
const shadow = withDb(SHADOW_DB);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const run = (args, opts = {}) => spawnSync(npx, args, { encoding: 'utf8', shell: process.platform === 'win32', ...opts });

// Tạo database shadow nếu chưa có (lỗi "already exists" thì bỏ qua).
const dir = mkdtempSync(path.join(tmpdir(), 'db-drift-'));
const createSql = path.join(dir, 'create.sql');
writeFileSync(createSql, `CREATE DATABASE ${SHADOW_DB};\n`);
run(['prisma', 'db', 'execute', '--url', withDb('postgres'), '--file', createSql]);

const diff = run([
  'prisma', 'migrate', 'diff',
  '--from-migrations', 'packages/database/prisma/migrations',
  '--to-schema-datamodel', 'packages/database/prisma/schema.prisma',
  '--shadow-database-url', shadow,
  '--script', '--exit-code',
]);
if (diff.status === 0) {
  console.log('✓ Không có drift: migrations khớp schema.prisma.');
  process.exit(0);
}
console.error(diff.stdout || '');
console.error(diff.stderr || '');
console.error(diff.status === 2 ? '✗ schema.prisma có thay đổi chưa có migration (SQL ở trên).' : '✗ Không chạy được migrate diff.');
process.exit(diff.status === 2 ? 2 : 1);
