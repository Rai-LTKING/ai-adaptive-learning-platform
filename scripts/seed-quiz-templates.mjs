/**
 * Nạp các đề XML mẫu (docs/quiz-samples/*.xml) vào "Thư viện đề" qua đúng API nhập XML của lms-api, dưới tên giảng
 * viên phụ trách môn tương ứng — để sau khi seed có sẵn đề cho chức năng chọn đề / sao chép đề / import.
 *
 *   node scripts/seed-quiz-templates.mjs          # cần lms-api đang chạy (mặc định http://127.0.0.1:4000)
 *
 * Chạy lại an toàn: đề trùng tên của cùng giảng viên được bỏ qua.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.LMS_API_URL || 'http://127.0.0.1:4000/api';
const SAMPLES = path.join(ROOT, 'docs/quiz-samples');

// Đề → tài khoản giảng viên seed sẽ sở hữu (đề công khai để mọi giảng viên thấy trong thư viện).
const OWNERS = {
  '01-de-mau-18-loai-cau-hoi.xml': ['giangvien@lms.edu.vn', 'Giangvien@123456'],
  '02-de-mau-lap-trinh-code.xml': ['giangvien@lms.edu.vn', 'Giangvien@123456'],
  '06-de-co-so-du-lieu-it3090.xml': ['gv.hoa@lms.edu.vn', 'Giangvien@123456'],
  '07-de-mang-may-tinh-nt1050.xml': ['gv.khoa@lms.edu.vn', 'Giangvien@123456'],
  '08-de-python-numpy-ds1010.xml': ['giangvien@lms.edu.vn', 'Giangvien@123456'],
};
const FALLBACK_OWNER = ['giangvien@lms.edu.vn', 'Giangvien@123456'];

const decodeXml = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const tokens = new Map();
async function tokenFor([identifier, password]) {
  if (tokens.has(identifier)) return tokens.get(identifier);
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password }) });
  const body = await res.json().catch(() => ({}));
  const token = body?.data?.accessToken ?? body?.accessToken;
  if (!token) return null;
  tokens.set(identifier, token);
  return token;
}

async function existingTitles(token) {
  const res = await fetch(`${API}/quiz-templates?scope=mine`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  const list = body?.data?.templates ?? body?.data ?? [];
  return new Set((Array.isArray(list) ? list : []).map((t) => t.title));
}

const files = readdirSync(SAMPLES).filter((f) => f.endsWith('.xml')).sort();
let created = 0;
for (const file of files) {
  let owner = OWNERS[file] ?? FALLBACK_OWNER;
  let token = await tokenFor(owner);
  if (!token) {
    // Giảng viên của seed:sample chưa có (mới chạy db:seed): dùng giảng viên mặc định.
    owner = FALLBACK_OWNER;
    token = await tokenFor(owner);
  }
  if (!token) {
    console.error(`✗ Không đăng nhập được ${owner[0]} — đã chạy npm run db:seed và lms-api đang chạy chưa?`);
    process.exit(1);
  }
  const xml = readFileSync(path.join(SAMPLES, file));
  // Tiêu đề trong XML đã mã hóa ký tự (& → &amp;): giải mã trước khi so với tên đề đã có.
  const title = decodeXml(/<title>([^<]+)<\/title>/.exec(xml.toString('utf8'))?.[1] ?? '');
  if (title && (await existingTitles(token)).has(title)) {
    console.log(`= ${file}: đã có trong thư viện của ${owner[0]}`);
    continue;
  }
  const form = new FormData();
  form.append('file', new Blob([xml], { type: 'application/xml' }), file);
  form.append('visibility', 'PUBLIC');
  const res = await fetch(`${API}/quiz-templates/import-xml`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`✗ ${file}: ${res.status} ${body?.message ?? ''}`);
    process.exitCode = 1;
    continue;
  }
  created += 1;
  const version = body?.data?.template?.versions?.[0];
  console.log(`✓ ${file} → "${body?.data?.template?.title}" (${version?.question_count ?? '?'} câu) — ${owner[0]}`);
}
console.log(`\nĐã thêm ${created} đề vào Thư viện đề.`);
