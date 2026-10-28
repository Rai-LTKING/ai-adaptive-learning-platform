/**
 * Smoke test các trang web chính: gọi đúng những request mà trang web phát ra khi mở (theo vai trò), trên stack
 * thật với database `lms_db_test` (node scripts/test-stack.mjs up && node scripts/test-stack.mjs sample).
 *
 *   node scripts/e2e-web-smoke.mjs          # ghi docs/perf/e2e-web.md, thoát mã 1 nếu có trang lỗi
 *
 * Mỗi "trang" là một nhóm request chạy song song như trình duyệt; ghi số request, tổng thời gian và byte. Nếu web
 * (Next.js) đang chạy ở WEB_URL (mặc định http://localhost:3000), kiểm tra thêm HTML của trang trả 200.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASES, login, request } from './perf-baseline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB_URL = process.env.WEB_URL || 'http://localhost:3000';
const rows = [];

async function page(role, name, route, calls) {
  const started = performance.now();
  try {
    const responses = await Promise.all(calls.map(([service, p, token]) => request('GET', `${BASES[service]}${p}`, { token }).then((res) => ({ res, p }))));
    const failed = responses.filter(({ res }) => res.status < 200 || res.status >= 300);
    const bytes = responses.reduce((sum, { res }) => sum + (res.wireBytes ?? res.bytes ?? 0), 0);
    let html = '-';
    if (route) {
      html = await fetch(`${WEB_URL}${route}`, { signal: AbortSignal.timeout(20_000) }).then((r) => String(r.status)).catch(() => 'web tắt');
    }
    const status = failed.length ? 'FAIL' : 'PASS';
    rows.push({ role, name, status, requests: calls.length, ms: Math.round(performance.now() - started), bytes, html, note: failed.map(({ res, p }) => `${p} → ${res.status}`).join('; ') });
    console.log(`${status} [${role}] ${name}: ${calls.length} request, ${Math.round(performance.now() - started)}ms${failed.length ? ` — ${rows.at(-1).note}` : ''}`);
  } catch (error) {
    rows.push({ role, name, status: 'FAIL', requests: calls.length, ms: Math.round(performance.now() - started), bytes: 0, html: '-', note: error.message });
    console.log(`FAIL [${role}] ${name} — ${error.message}`);
  }
}

const month = () => {
  const now = new Date();
  return `month=${now.getMonth() + 1}&year=${now.getFullYear()}`;
};

async function main() {
  await page('Khách', 'Trang chủ', '/', [['lms', '/api/stats/public'], ['lms', '/api/courses'], ['lms', '/api/categories']]);
  await page('Khách', 'Đăng nhập', '/login', []);

  const student = await login('22692271', 'Sinhvien@123456');
  const enrollments = (await request('GET', `${BASES.lms}/api/enrollments/my-courses`, { token: student.token })).json.data.enrollments;
  const courseId = enrollments[0]?.course_id;
  const course = (await request('GET', `${BASES.lms}/api/courses/${courseId}`, { token: student.token })).json.data.course;
  const lessonId = course.lessons?.[0]?.id;
  const chrome = (token) => [['lms', '/api/auth/me', token], ['lms', '/api/notifications/unread-count', token]];
  await page('Sinh viên', 'Trang chủ sinh viên', '/student', [...chrome(student.token), ['lms', '/api/enrollments/my-courses', student.token], ['ai', '/api/ai/recommendations?limit=3', student.token]]);
  await page('Sinh viên', 'Khóa học', `/courses/${courseId}`, [...chrome(student.token), ['lms', `/api/courses/${courseId}`, student.token], ['lms', `/api/enrollments/${courseId}/status`, student.token], ['lms', `/api/courses/${courseId}/assignments`, student.token]]);
  await page('Sinh viên', 'Học bài', `/courses/${courseId}/learn`, [...chrome(student.token), ['lms', `/api/courses/${courseId}`, student.token], ['lms', `/api/lessons/${lessonId}`, student.token], ['ai', `/api/ai/recommendations?limit=3&course_id=${courseId}`, student.token]]);
  await page('Sinh viên', 'Lịch', null, [['lms', `/api/calendar/events?${month()}`, student.token]]);
  await page('Sinh viên', 'Phân tích', null, [['analytics', '/api/analytics/me', student.token], ['analytics', `/api/analytics/me/courses/${courseId}`, student.token]]);
  await page('Sinh viên', 'Sổ điểm & hồ sơ', '/profile', [['lms', `/api/courses/${courseId}/grades/gradebook`, student.token], ['lms', '/api/grades/student/academic-transcript', student.token]]);
  await page('Sinh viên', 'Tin nhắn', '/messages', [['collab', '/api/conversations', student.token]]);

  const instructor = await login('giangvien@lms.edu.vn', 'Giangvien@123456');
  const teaching = (await request('GET', `${BASES.lms}/api/courses/instructor/my-created`, { token: instructor.token })).json.data.courses;
  const ownCourse = teaching[0]?.id;
  await page('Giảng viên', 'Dashboard', '/instructor', [...chrome(instructor.token), ['lms', '/api/courses/instructor/my-created', instructor.token], ['lms', '/api/categories', instructor.token], ['lms', '/api/grading/queue', instructor.token]]);
  await page('Giảng viên', 'Thư viện đề', '/instructor/quiz-library', [['lms', '/api/courses/instructor/my-created', instructor.token], ['lms', '/api/courses/instructor/my-quizzes', instructor.token], ['lms', '/api/quiz-templates?scope=available', instructor.token]]);
  await page('Giảng viên', 'Quản lý khóa', `/courses/${ownCourse}`, [['lms', `/api/courses/${ownCourse}`, instructor.token], ['lms', `/api/courses/${ownCourse}/assignments`, instructor.token], ['lms', `/api/enrollments/courses/${ownCourse}/students`, instructor.token]]);
  await page('Giảng viên', 'Sổ điểm', null, [['lms', `/api/courses/${ownCourse}/grades/gradebook`, instructor.token]]);
  await page('Giảng viên', 'Phân tích khóa', null, [['analytics', `/api/analytics/courses/${ownCourse}/overview`, instructor.token], ['analytics', `/api/analytics/courses/${ownCourse}/students`, instructor.token]]);

  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  await page('Quản trị', 'Người dùng', '/admin', [...chrome(admin.token), ['lms', '/api/auth/users', admin.token]]);
  await page('Quản trị', 'Danh mục', null, [['lms', '/api/categories', admin.token]]);
  await page('Quản trị', 'AI', null, [['ai', '/api/ai/admin/stats?days=14', admin.token]]);

  const failed = rows.filter((r) => r.status === 'FAIL');
  const lines = ['| Vai trò | Trang | Kết quả | Request | ms | Byte truyền | HTML | Ghi chú |', '|---|---|---|---|---|---|---|---|', ...rows.map((r) => `| ${r.role} | ${r.name} | ${r.status} | ${r.requests} | ${r.ms} | ${r.bytes} | ${r.html} | ${String(r.note).replace(/\|/g, '/')} |`)];
  mkdirSync(path.join(ROOT, 'docs/perf'), { recursive: true });
  writeFileSync(path.join(ROOT, 'docs/perf/e2e-web.md'), `# Smoke test trang web\n\nChạy lúc ${new Date().toISOString()} trên lms_db_test · ${rows.length - failed.length} PASS · ${failed.length} FAIL. Cột HTML: mã HTTP của trang Next.js nếu web đang chạy ở ${WEB_URL}.\n\n${lines.join('\n')}\n`);
  console.log(`\n${rows.length} trang: ${rows.length - failed.length} PASS, ${failed.length} FAIL → docs/perf/e2e-web.md`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
