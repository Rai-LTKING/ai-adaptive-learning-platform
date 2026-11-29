/**
 * Nhóm "(student)", "(instructor)"... không tạo đoạn URL, nên một route chung (src/app/x.tsx) trùng URL với route trong
 * nhóm vai trò ((instructor)/(tabs)/x.tsx) sẽ bị điều hướng nhầm sang khu vực của vai trò khác và bị đẩy ra liên tục.
 * Trước đây "/analytics" của sinh viên trùng tab Phân tích của giảng viên: màn hình chớp mà không hiện gì.
 * Trùng URL giữa các nhóm vai trò với nhau là chủ ý (mỗi lúc chỉ một nhóm được bật).
 */
// tsconfig của app không có kiểu Node: khai báo tối thiểu phần fs/path mà test này dùng (Jest chạy trên Node).
type DirEntry = { name: string; isDirectory(): boolean };
declare const require: (id: string) => any;
declare const __dirname: string;
const fs: { readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[] } = require('fs');
const path: { join(...parts: string[]): string; relative(from: string, to: string): string } = require('path');

const APP = path.join(__dirname, '..', 'app');
const ROLE_GROUPS = ['(student)', '(instructor)', '(admin)'];

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    if (!/\.tsx$/.test(entry.name) || entry.name === '_layout.tsx' || entry.name.startsWith('+')) return [];
    return [path.relative(APP, full).replace(/\\/g, '/').replace(/\.tsx$/, '')];
  });
}

const urlOf = (file: string) => ('/' + file).replace(/\/\([^)]+\)/g, '').replace(/\/index$/, '') || '/';
const roleOf = (file: string) => ROLE_GROUPS.find((group) => file.startsWith(group + '/')) ?? null;

it('no shared route has the same URL as a role-only route', () => {
  const byUrl = new Map<string, string[]>();
  for (const file of routeFiles(APP)) byUrl.set(urlOf(file), [...(byUrl.get(urlOf(file)) ?? []), file]);
  const clashes = [...byUrl.entries()]
    // "/" (src/app/index.tsx) là màn khởi động tự chuyển hướng theo vai trò: trùng với trang chủ các nhóm là chủ ý.
    .filter(([url, files]) => url !== '/' && files.length > 1 && files.some((file) => roleOf(file) === null))
    .map(([url, files]) => `${url}: ${files.join(', ')}`);
  expect(clashes).toEqual([]);
});
