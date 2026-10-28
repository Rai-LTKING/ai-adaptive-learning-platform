/**
 * Đo chuyển động và các class Tailwind không có tác dụng trong giao diện web (chỉ đọc mã nguồn, không chạy app).
 *
 *   node scripts/ui-motion-audit.mjs              # in bảng tổng
 *   node scripts/ui-motion-audit.mjs --files      # kèm số lượng theo file cho từng chỉ số khác 0
 *   node scripts/ui-motion-audit.mjs --json out.json
 *
 * Tailwind của web là v3.4 và không cài tailwindcss-animate: `animate-in`, `zoom-in-95`, `slide-in-from-*`… và
 * các class chỉ có ở v4 (`shadow-2xs`, `outline-hidden`…) không sinh CSS nào. Mục tiêu sau đợt đánh bóng giao diện
 * là 0 cho mọi dòng trừ `transitionAll` (giảm mạnh) và `longDuration` (chỉ còn thanh tiến độ).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'apps/web');
const config = readFileSync(path.join(WEB, 'tailwind.config.js'), 'utf8');
// Class v4 chỉ tính là "chết" khi tailwind.config.js chưa định nghĩa token tương ứng.
const defined = (key) => new RegExp(`['"]?${key}['"]?\\s*:`).test(config);

const METRICS = {
  // (?<![\w-]): không tính `animate-fade-in` (token mới) hay `cursor-zoom-in`.
  deadEnter: /(?<![\w-])(?:animate-in|animate-out|fade-in(?:-\d+)?|fade-out|zoom-in(?:-\d+)?|zoom-out(?:-\d+)?|slide-in-from-[a-z]+(?:-\d+)?)\b(?!-)/g,
  deadV4: () => {
    const parts = [/\bpy-0\.2\b/, /\boutline-hidden\b/, /\bw-88\b/];
    if (!defined('2xs')) parts.push(/\bshadow-2xs\b/);
    if (!defined('xs')) parts.push(/\bshadow-xs\b/, /\bbackdrop-blur-xs\b/);
    return new RegExp(parts.map((p) => p.source).join('|'), 'g');
  },
  bounceOrPing: /\banimate-(?:bounce|ping)\b/g,
  // Còn lại hợp lệ: skeleton và trạng thái đang chạy thật (đang tìm, đang ghi âm, đang kết nối).
  decorativePulse: /\banimate-pulse\b/g,
  // scale-110 chỉ dành cho nút biểu cảm nhỏ (emoji reaction); thẻ, ảnh và nút chính tối đa scale-[1.04].
  bigScale: /\b(?:group-)?hover:scale-1(?:0[5-9]|1[1-9]|[2-9]\d)\b/g,
  liftOver2px: /\bhover:-translate-y-(?:1|1\.5|2|3|4)\b/g,
  longDuration: /\bduration-(?:[5-9]\d\d|1\d{3})\b/g,
  transitionAll: /\btransition-all\b/g,
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts|jsx|js)$/.test(name) && !/\.test\./.test(name) && !name.endsWith('.config.js')) out.push(full);
  }
  return out;
}

const files = [...walk(path.join(WEB, 'app')), ...walk(path.join(WEB, 'components')), ...walk(path.join(WEB, 'lib'))];
const totals = Object.fromEntries(Object.keys(METRICS).map((k) => [k, 0]));
const byFile = {};
for (const full of files) {
  const src = readFileSync(full, 'utf8');
  const rel = path.relative(ROOT, full).replace(/\\/g, '/');
  for (const [key, def] of Object.entries(METRICS)) {
    const re = typeof def === 'function' ? def() : def;
    const n = (src.match(re) || []).length;
    if (!n) continue;
    totals[key] += n;
    (byFile[key] ??= {})[rel] = n;
  }
}
// Overlay viết tay (`fixed inset-0`) trong file không xử lý phím Escape.
let overlaysWithoutEsc = 0;
const overlayFiles = {};
for (const full of files) {
  const src = readFileSync(full, 'utf8');
  const n = (src.match(/\bfixed inset-0\b/g) || []).length;
  // `overlay-esc: blocking` đánh dấu thông báo cố ý không đóng bằng Esc (tài khoản bị khóa, phiên hết hạn).
  if (n && !/Escape|useEscapeClose|useDialogA11y|overlay-esc: blocking|<Modal\b/.test(src)) {
    overlaysWithoutEsc += n;
    overlayFiles[path.relative(ROOT, full).replace(/\\/g, '/')] = n;
  }
}
totals.overlaysWithoutEsc = overlaysWithoutEsc;
byFile.overlaysWithoutEsc = overlayFiles;

for (const [key, n] of Object.entries(totals)) console.log(key.padEnd(22) + String(n).padStart(6));
if (process.argv.includes('--files')) {
  for (const [key, map] of Object.entries(byFile)) {
    console.log(`\n${key}`);
    for (const [f, n] of Object.entries(map).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${f}`);
  }
}
const jsonAt = process.argv.indexOf('--json');
if (jsonAt >= 0) writeFileSync(path.resolve(process.argv[jsonAt + 1]), JSON.stringify({ generatedAt: new Date().toISOString(), totals, byFile }, null, 2));
