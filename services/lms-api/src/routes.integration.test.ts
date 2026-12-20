/**
 * Test route lms-api trên database thật (chỉ database tên kết thúc `_test`, đã seed bằng `node scripts/test-stack.mjs up`).
 * Chạy: npm run test:routes --workspace=services/lms-api. Với database khác (vd. lms_db khi chạy cổng kiểm tra chung)
 * các test được bỏ qua, không bao giờ ghi vào dữ liệu thật.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';

process.env.QUERY_STATS = '1';
process.env.NODE_ENV = 'test';

function databaseName(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? '').pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

let base = '';
let server: Server | null = null;
let queries: () => number = () => 0;
let skip: string | false = 'chưa khởi tạo';

async function call(method: string, path: string, { token, body }: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, headers: res.headers };
}

async function login(identifier: string, password: string) {
  const res = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(res.status, 200, `login ${identifier}: ${JSON.stringify(res.json)}`);
  return res.json;
}

test.before(async () => {
  // app.ts nạp .env trước khi đọc DATABASE_URL, nên kiểm tra tên database sau khi import.
  const { createApp } = await import('./app');
  const name = databaseName();
  skip = name.endsWith('_test') ? false : `cần DATABASE_URL trỏ tới database *_test (hiện: ${name || 'chưa đặt'})`;
  if (skip) return;
  const { queryStats } = await import('./prisma');
  queries = () => queryStats.count;
  server = createApp().listen(0);
  await new Promise((resolve) => server!.once('listening', resolve));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
});

test.after(async () => {
  // Đóng mọi kết nối mà các route đã mở (RabbitMQ sự kiện học tập, Redis bridge, Prisma) để tiến trình test tự thoát.
  const [{ prisma }, { closeLearningEvents }, { closeRealtimeBridge }] = await Promise.all([import('./prisma'), import('./services/learning-events.service'), import('./services/realtime-bridge.service')]);
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server!.close(resolve));
  }
  await Promise.all([closeLearningEvents(), closeRealtimeBridge(), prisma.$disconnect()]);
});

function guarded(name: string, fn: () => Promise<void>) {
  test(name, async (t) => {
    if (skip) return t.skip(skip);
    await fn();
  });
}

guarded('draft course listings need staff rights; bad status is 400', async () => {
  assert.equal((await call('GET', '/api/courses?status=DRAFT')).status, 401);
  const student = await login('22692271', 'Sinhvien@123456');
  assert.equal((await call('GET', '/api/courses?status=DRAFT', { token: student.data.accessToken })).status, 403);
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  assert.equal((await call('GET', '/api/courses?status=DRAFT', { token: admin.data.accessToken })).status, 200);
  assert.equal((await call('GET', '/api/courses?status=NOPE', { token: admin.data.accessToken })).status, 400);
  const pub = await call('GET', '/api/courses');
  assert.equal(pub.status, 200);
  assert.ok(pub.json.data.courses.every((c: { status: string; is_private: boolean }) => c.status === 'PUBLISHED' && !c.is_private));
});

guarded('first-login temp token cannot be used as a session', async () => {
  const res = await login('22692272', '123456789');
  assert.equal(res.requireFirstLoginSetup, true);
  assert.equal((await call('GET', '/api/auth/me', { token: res.tempToken })).status, 403);
});

guarded('refresh rotates the refresh token, me returns the full profile without the hash', async () => {
  const student = await login('22692271', 'Sinhvien@123456');
  const refreshed = await call('POST', '/api/auth/refresh', { body: { refreshToken: student.data.refreshToken } });
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.json.data.accessToken && refreshed.json.data.refreshToken);
  const me = await call('GET', '/api/auth/me', { token: refreshed.json.data.accessToken });
  assert.equal(me.status, 200);
  assert.ok('phone' in me.json.data.user && 'student' in me.json.data.user);
  assert.equal('password_hash' in me.json.data.user, false);
});

guarded('calendar events keep their shape with a bounded number of SQL statements', async () => {
  const student = await login('22692271', 'Sinhvien@123456');
  const now = new Date();
  const before = queries();
  const res = await call('GET', `/api/calendar/events?month=${now.getMonth() + 1}&year=${now.getFullYear()}`, { token: student.data.accessToken });
  const used = queries() - before;
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json.data.events));
  for (const event of res.json.data.events) {
    assert.ok('course_title' in event && 'start_time' in event && 'event_type' in event, JSON.stringify(event).slice(0, 200));
    // Hạn nộp sinh ra từ bài tập luôn kèm trạng thái nộp của người xem (gộp truy vấn, không còn N+1).
    if (String(event.id).startsWith('asgn_')) assert.ok('submission_status' in event.metadata, JSON.stringify(event.metadata));
  }
  assert.ok(used <= 12, `calendar ran ${used} SQL statements`);
});

guarded('PUT /courses/:id returns 400 VALIDATION_ERROR for bad input', async () => {
  const instructor = await login('giangvien@lms.edu.vn', 'Giangvien@123456');
  const mine = await call('GET', '/api/courses/instructor/my-created', { token: instructor.data.accessToken });
  const courseId = mine.json.data.courses[0].id;
  const res = await call('PUT', `/api/courses/${courseId}`, { token: instructor.data.accessToken, body: { title: 'x' } });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
});

guarded('grading queue is staff-only and consistent with per-course counts', async () => {
  const instructor = await login('giangvien@lms.edu.vn', 'Giangvien@123456');
  const student = await login('22692271', 'Sinhvien@123456');
  assert.equal((await call('GET', '/api/grading/queue', { token: student.data.accessToken })).status, 403);
  const queue = await call('GET', '/api/grading/queue', { token: instructor.data.accessToken });
  assert.equal(queue.status, 200);
  let pending = 0;
  for (const course of queue.json.data.courses) {
    const list = await call('GET', `/api/courses/${course.id}/assignments`, { token: instructor.data.accessToken });
    pending += list.json.data.assignments.reduce((sum: number, a: { pending_count: number }) => sum + a.pending_count, 0);
  }
  assert.equal(queue.json.data.totals.assignments, pending);
});

guarded('notifications: unread-count matches the list, limit is capped, cursor pages', async () => {
  const student = await login('22692271', 'Sinhvien@123456');
  const token = student.data.accessToken;
  const count = await call('GET', '/api/notifications/unread-count', { token });
  const list = await call('GET', '/api/notifications?limit=100000', { token });
  assert.equal(count.json.data.unreadCount, list.json.data.unreadCount);
  assert.ok(list.json.data.notifications.length <= 100);
  const first = await call('GET', '/api/notifications?limit=1', { token });
  const last = first.json.data.notifications.at(-1);
  if (last) {
    const next = await call('GET', `/api/notifications?limit=1&before=${encodeURIComponent(last.created_at)}&before_id=${last.id}`, { token });
    assert.notEqual(next.json.data.notifications[0]?.id, last.id);
  }
});

guarded('large JSON responses get an ETag and conditional GETs return 304', async () => {
  const res = await fetch(`${base}/api/courses`, { headers: { 'Accept-Encoding': 'gzip' } });
  const etag = res.headers.get('etag');
  await res.arrayBuffer();
  assert.ok(etag);
  const again = await fetch(`${base}/api/courses`, { headers: { 'If-None-Match': etag! } });
  assert.equal(again.status, 304);
});

guarded('tokens signed with the wrong secret are rejected', async () => {
  const forged = jwt.sign({ id: 'someone' }, 'not-the-secret');
  assert.equal((await call('GET', '/api/auth/me', { token: forged })).status, 403);
});

guarded('download proxy needs a session and only serves our Cloudinary files', async () => {
  const target = encodeURIComponent('http://127.0.0.1:4000/api/health');
  assert.equal((await call('GET', `/api/upload/download?url=${target}`)).status, 401);
  const student = await login('22692271', 'Sinhvien@123456');
  const res = await call('GET', `/api/upload/download?url=${target}`, { token: student.data.accessToken });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'DOWNLOAD_URL_NOT_ALLOWED');
  const metadata = encodeURIComponent('http://169.254.169.254/latest/meta-data');
  assert.equal((await call('GET', `/api/upload/download?url=${metadata}`, { token: student.data.accessToken })).status, 400);
});

/** Xóa bộ đếm giới hạn của nhóm (Redis DB của stack test) để chạy lại test nhiều lần không bị khóa. */
async function clearRateLimits(...groups: string[]) {
  const { getRedisClient } = await import('./services/redis.service');
  const redis = getRedisClient();
  if (!redis) return;
  for (const group of groups) {
    const keys = await redis.keys(`rl:${group}:*`);
    if (keys.length) await redis.del(...keys);
  }
}

guarded('repeated wrong logins are rate limited and unknown accounts look like wrong passwords', async () => {
  await clearRateLimits('login-fail-id', 'login-fail-ip');
  try {
    const ghost = `ghost-${Date.now()}@lms.edu.vn`;
    const wrong = await call('POST', '/api/auth/login', { body: { identifier: 'giangvien@lms.edu.vn', password: 'Sai@123456' } });
    const missing = await call('POST', '/api/auth/login', { body: { identifier: ghost, password: 'Sai@123456' } });
    assert.equal(wrong.status, 401);
    assert.equal(missing.status, 401);
    assert.equal(wrong.json.message, missing.json.message);
    for (let i = 0; i < 4; i += 1) assert.equal((await call('POST', '/api/auth/login', { body: { identifier: ghost, password: 'Sai@123456' } })).status, 401);
    const blocked = await call('POST', '/api/auth/login', { body: { identifier: ghost, password: 'Sai@123456' } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.code, 'RATE_LIMITED');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  } finally {
    await clearRateLimits('login-fail-id', 'login-fail-ip');
  }
});

guarded('admin-created students get a random one-time password, not 123456789', async () => {
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  const code = `9${String(Date.now()).slice(-7)}`;
  const created = await call('POST', '/api/auth/admin/students', { token: admin.data.accessToken, body: { student_code: code, full_name: 'Sinh Viên Tạm' } });
  assert.equal(created.status, 201);
  const temporaryPassword = created.json.data.temporaryPassword;
  assert.equal(typeof temporaryPassword, 'string');
  assert.equal(temporaryPassword.length, 10);
  assert.doesNotMatch(created.json.message, /123456789/);
  assert.equal((await call('POST', '/api/auth/login', { body: { identifier: code, password: '123456789' } })).status, 401);
  const first = await login(code, temporaryPassword);
  assert.equal(first.requireFirstLoginSetup, true);

  const reset = await call('POST', `/api/auth/admin/students/${created.json.data.student.id}/reset-password`, { token: admin.data.accessToken });
  assert.equal(reset.status, 200);
  assert.notEqual(reset.json.data.temporaryPassword, temporaryPassword);
  assert.equal((await call('POST', '/api/auth/login', { body: { identifier: code, password: temporaryPassword } })).status, 401);
  await clearRateLimits('login-fail-id', 'login-fail-ip');
});

guarded('forgot password answers the same whether or not the email exists', async () => {
  await clearRateLimits('otp-send', 'otp-send-ip');
  const res = await call('POST', '/api/auth/forgot-password/request-otp', { body: { email: `nobody-${Date.now()}@lms.edu.vn` } });
  assert.equal(res.status, 200);
  assert.match(res.json.message, /Nếu .* thuộc một tài khoản/);
  await clearRateLimits('otp-send', 'otp-send-ip');
});

guarded('lesson HTML is sanitised and non-http links are rejected', async () => {
  const instructor = await login('giangvien@lms.edu.vn', 'Giangvien@123456');
  const token = instructor.data.accessToken;
  const courseId = (await call('GET', '/api/courses/instructor/my-created', { token })).json.data.courses[0].id;
  const badVideo = await call('POST', `/api/lessons/course/${courseId}`, { token, body: { title: 'Bài XSS', video_url: 'javascript:alert(1)' } });
  assert.equal(badVideo.status, 400);
  const created = await call('POST', `/api/lessons/course/${courseId}`, {
    token,
    body: { title: 'Bài kiểm tra làm sạch', order_index: 999, content: '<h2>Ok</h2><script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">x</a>' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const lessonId = created.json.data.lesson.id;
  try {
    const read = await call('GET', `/api/lessons/${lessonId}`, { token });
    assert.match(read.json.data.lesson.content, /<h2>Ok<\/h2>/);
    assert.doesNotMatch(read.json.data.lesson.content, /script|onerror|javascript:/i);
  } finally {
    await call('DELETE', `/api/lessons/${lessonId}`, { token });
  }
});

guarded('course data is limited to people who teach or attend the course', async () => {
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  const owner = await login('giangvien@lms.edu.vn', 'Giangvien@123456');
  const student = await login('22692271', 'Sinhvien@123456');
  const ownedCourse = (await call('GET', '/api/courses/instructor/my-created', { token: owner.data.accessToken })).json.data.courses[0];

  // Một giảng viên khác (tạo mới mỗi lần chạy) không xem được bài tập / tài liệu / bảng điểm của khóa người khác.
  const email = `gv-idor-${Date.now()}@lms.edu.vn`;
  const created = await call('POST', '/api/auth/admin/create-user', { token: admin.data.accessToken, body: { role: 'INSTRUCTOR', full_name: 'GV Khác', email, password: 'Giangvien@123456' } });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const other = await login(email, 'Giangvien@123456');
  const otherToken = other.data.accessToken;
  assert.equal((await call('GET', `/api/courses/${ownedCourse.id}/assignments`, { token: otherToken })).status, 403);
  assert.equal((await call('GET', `/api/courses/${ownedCourse.id}/materials`, { token: otherToken })).status, 403);
  assert.equal((await call('GET', `/api/calendar/events?course_id=${ownedCourse.id}`, { token: otherToken })).status, 403);
  const studentId = student.data.user.id;
  assert.equal((await call('GET', `/api/grades/student/academic-transcript?student_id=${studentId}`, { token: otherToken })).status, 403);
  assert.equal((await call('GET', `/api/grades/student/academic-transcript?student_id=${studentId}`, { token: owner.data.accessToken })).status, 200);

  // Khóa nháp của giảng viên mới: sinh viên nhận 404, chính chủ xem được.
  const categories = (await call('GET', '/api/categories')).json.data;
  const categoryId = (categories.categories ?? categories)[0].id;
  const draft = await call('POST', '/api/courses', { token: otherToken, body: { title: 'Khóa nháp IDOR', category_id: categoryId } });
  assert.equal(draft.status, 201, JSON.stringify(draft.json));
  const draftId = draft.json.data.course.id;
  assert.equal((await call('GET', `/api/courses/${draftId}`, { token: student.data.accessToken })).status, 404);
  assert.equal((await call('GET', `/api/courses/${draftId}`)).status, 404);
  assert.equal((await call('GET', `/api/courses/${draftId}`, { token: otherToken })).status, 200);
  assert.equal((await call('GET', `/api/courses/${draftId}/assignments`, { token: student.data.accessToken })).status, 403);

  // Hồ sơ: sinh viên không thấy liên hệ / MSSV của sinh viên khác.
  const users = (await call('GET', '/api/auth/users', { token: admin.data.accessToken })).json.data.users as { id: string; role: string }[];
  const classmate = users.find((u) => u.role === 'STUDENT' && u.id !== studentId)!;
  const peer = (await call('GET', `/api/auth/profile/${classmate.id}`, { token: student.data.accessToken })).json.data.profile;
  for (const field of ['phone', 'email', 'student_code', 'date_of_birth', 'enrollments']) assert.equal(field in peer, false, field);
  const publicView = await call('GET', `/api/auth/profile/${owner.data.user.id}`, { token: student.data.accessToken });
  assert.equal('phone' in publicView.json.data.profile, false);
  assert.equal('password_hash' in publicView.json.data.profile, false);
  await call('DELETE', `/api/courses/${draftId}`, { token: otherToken });
});

guarded('password reset and lock revoke existing sessions; refresh tokens work once', async () => {
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  const email = `gv-session-${Date.now()}@lms.edu.vn`;
  const created = await call('POST', '/api/auth/admin/create-user', { token: admin.data.accessToken, body: { role: 'INSTRUCTOR', full_name: 'GV Phiên', email, password: 'Giangvien@123456' } });
  assert.equal(created.status, 201);
  const userId = created.json.data.user.id;

  // Refresh xoay vòng: lần đầu được, dùng lại token cũ bị từ chối và thu hồi luôn phiên mới.
  const first = await login(email, 'Giangvien@123456');
  const rotated = await call('POST', '/api/auth/refresh', { body: { refreshToken: first.data.refreshToken } });
  assert.equal(rotated.status, 200);
  const reuse = await call('POST', '/api/auth/refresh', { body: { refreshToken: first.data.refreshToken } });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.json.code, 'SESSION_REVOKED');
  assert.equal((await call('GET', '/api/auth/me', { token: rotated.json.data.accessToken })).status, 401);

  // Khóa tài khoản: token đang dùng hết hiệu lực ngay, mở khóa không làm sống lại token cũ.
  const second = await login(email, 'Giangvien@123456');
  assert.equal((await call('GET', '/api/auth/me', { token: second.data.accessToken })).status, 200);
  assert.equal((await call('PUT', `/api/auth/users/${userId}/lock`, { token: admin.data.accessToken, body: { reason: 'Kiểm thử thu hồi phiên' } })).status, 200);
  await call('PUT', `/api/auth/users/${userId}/unlock`, { token: admin.data.accessToken });
  const stale = await call('GET', '/api/auth/me', { token: second.data.accessToken });
  assert.equal(stale.status, 401);
  assert.equal(stale.json.code, 'SESSION_REVOKED');
  assert.equal((await call('POST', '/api/auth/refresh', { body: { refreshToken: second.data.refreshToken } })).status, 401);

  // Đăng nhập lại thì dùng được bình thường.
  const third = await login(email, 'Giangvien@123456');
  assert.equal((await call('GET', '/api/auth/me', { token: third.data.accessToken })).status, 200);
});

guarded('admin password reset ends the student\'s current session', async () => {
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  const code = `8${String(Date.now()).slice(-7)}`;
  const created = await call('POST', '/api/auth/admin/students', { token: admin.data.accessToken, body: { student_code: code, full_name: 'SV Phiên' } });
  const temp = await login(code, created.json.data.temporaryPassword);
  assert.equal(temp.requireFirstLoginSetup, true);
  await call('POST', `/api/auth/admin/students/${created.json.data.student.id}/reset-password`, { token: admin.data.accessToken });
  // tempToken cũ (ký trước khi đặt lại) không đổi được mật khẩu nữa vì mật khẩu đã khác; mật khẩu cũ bị từ chối.
  assert.equal((await call('POST', '/api/auth/login', { body: { identifier: code, password: created.json.data.temporaryPassword } })).status, 401);
});

guarded('deleting an assignment keeps same-titled events; students are dropped, not deleted; courses and accounts are soft-deleted', async () => {
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  const student = await login('22692271', 'Sinhvien@123456');
  const email = `gv-data-${Date.now()}@lms.edu.vn`;
  const created = await call('POST', '/api/auth/admin/create-user', { token: admin.data.accessToken, body: { role: 'INSTRUCTOR', full_name: 'GV Dữ liệu', email, password: 'Giangvien@123456' } });
  const instructorId = created.json.data.user.id;
  const gv = (await login(email, 'Giangvien@123456')).data.accessToken;
  const categories = (await call('GET', '/api/categories')).json.data;
  const course = (await call('POST', '/api/courses', { token: gv, body: { title: 'Khóa dữ liệu', category_id: (categories.categories ?? categories)[0].id, status: 'PUBLISHED' } })).json.data.course;

  // Bài tập "Báo cáo" và một sự kiện tự tạo có cùng tiêu đề: xóa bài tập không được xóa sự kiện.
  const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const assignment = await call('POST', `/api/courses/${course.id}/assignments`, { token: gv, body: { title: 'Báo cáo', due_date: due } });
  assert.equal(assignment.status, 201, JSON.stringify(assignment.json));
  const event = await call('POST', '/api/calendar/events', { token: gv, body: { course_id: course.id, title: 'Hạn nộp: Báo cáo', event_type: 'COURSE_EVENT', start_time: due, end_time: due } });
  assert.equal(event.status, 201, JSON.stringify(event.json));
  const assignmentId = assignment.json.data.assignment.id;
  assert.equal((await call('DELETE', `/api/assignments/${assignmentId}`, { token: gv })).status, 200);
  const month = new Date(due);
  const events = (await call('GET', `/api/calendar/events?course_id=${course.id}&month=${month.getMonth() + 1}&year=${month.getFullYear()}`, { token: gv })).json.data.events as { id: string }[];
  assert.ok(events.some((e) => e.id === event.json.data.event.id), 'manual event with the same title survives');
  assert.ok(!events.some((e) => String(e.id).includes(assignmentId)), 'assignment deadline is gone');

  // Bỏ sinh viên: mất quyền nhưng bản ghi còn; thêm lại thì có quyền ngay.
  assert.equal((await call('POST', `/api/enrollments/courses/${course.id}/add-student`, { token: gv, body: { studentCode: '22692271' } })).status, 201);
  assert.equal((await call('GET', `/api/courses/${course.id}/assignments`, { token: student.data.accessToken })).status, 200);
  assert.equal((await call('DELETE', `/api/enrollments/courses/${course.id}/students/${student.data.user.id}`, { token: gv })).status, 200);
  assert.equal((await call('GET', `/api/courses/${course.id}/assignments`, { token: student.data.accessToken })).status, 403);
  const roster = (await call('GET', `/api/enrollments/courses/${course.id}/students`, { token: gv })).json.data;
  assert.equal((roster.students ?? roster.enrollments ?? []).length, 0);
  assert.equal((await call('POST', `/api/enrollments/courses/${course.id}/add-student`, { token: gv, body: { studentCode: '22692271' } })).status, 201);
  assert.equal((await call('GET', `/api/courses/${course.id}/assignments`, { token: student.data.accessToken })).status, 200);

  // Giảng viên còn khóa thì không xóa được tài khoản; xóa khóa (mềm) rồi mới xóa được.
  assert.equal((await call('DELETE', `/api/auth/users/${instructorId}`, { token: admin.data.accessToken })).status, 409);
  assert.equal((await call('DELETE', `/api/courses/${course.id}`, { token: gv })).status, 200);
  assert.equal((await call('GET', `/api/courses/${course.id}`, { token: gv })).status, 404);
  assert.equal((await call('DELETE', `/api/auth/users/${instructorId}`, { token: admin.data.accessToken })).status, 200);
  assert.equal((await call('POST', '/api/auth/login', { body: { identifier: email, password: 'Giangvien@123456' } })).status, 401);
  const users = (await call('GET', '/api/auth/users', { token: admin.data.accessToken })).json.data.users as { id: string }[];
  assert.ok(!users.some((u) => u.id === instructorId));
});

guarded('public stats are real counts', async () => {
  const res = await call('GET', '/api/stats/public');
  assert.equal(res.status, 200);
  for (const key of ['courses', 'students', 'instructors']) assert.equal(typeof res.json.data[key], 'number', key);
  const catalog = (await call('GET', '/api/courses?limit=1000')).json.data;
  assert.ok(res.json.data.courses >= Math.min(1, (catalog.courses ?? []).length));
});

guarded('one gradebook column per quiz even when two grades land at once', async () => {
  const { prisma } = await import('./prisma');
  const { ensureLinkedAssessment } = await import('./modules/gradebook/assessment-link');
  const quiz = await prisma.quizzes.findFirstOrThrow({ where: { course_id: { not: null } }, select: { id: true, title: true, course_id: true } });
  await prisma.assessments.deleteMany({ where: { quiz_id: quiz.id } });
  const data = { course_id: quiz.course_id!, title: quiz.title, type: 'REGULAR' as const, weight: 20, max_score: 10 };
  const [first, second] = await Promise.all([
    ensureLinkedAssessment(prisma, { quiz_id: quiz.id }, data),
    ensureLinkedAssessment(prisma, { quiz_id: quiz.id }, data),
  ]);
  assert.equal(first.id, second.id);
  assert.equal(await prisma.assessments.count({ where: { quiz_id: quiz.id } }), 1);
  await assert.rejects(prisma.assessments.create({ data: { ...data, quiz_id: quiz.id } }), (error: { code?: string }) => error.code === 'P2002');
});

guarded('grading an assignment needs the student to be in the course', async () => {
  const { prisma } = await import('./prisma');
  const gv = (await login('giangvien@lms.edu.vn', 'Giangvien@123456')).data;
  const assignment = await prisma.assignments.findFirstOrThrow({ where: { course: { instructor_id: gv.user.id } }, select: { id: true, course_id: true, max_score: true } });
  const outsider = await prisma.users.findFirstOrThrow({
    where: { role: 'STUDENT', deleted_at: null, enrollments: { none: { course_id: assignment.course_id, status: { not: 'DROPPED' } } } },
    select: { id: true },
  });
  const res = await call('POST', `/api/assignments/${assignment.id}/grade`, { token: gv.accessToken, body: { student_id: outsider.id, score: Math.min(5, assignment.max_score) } });
  assert.equal(res.status, 400, JSON.stringify(res.json));
  assert.equal(await prisma.assignment_Submissions.count({ where: { assignment_id: assignment.id, user_id: outsider.id } }), 0, 'no submission row created');
});

guarded('students enrol only in published courses, once', async () => {
  const { prisma } = await import('./prisma');
  const student = (await login('22692271', 'Sinhvien@123456')).data;
  const published = await prisma.courses.findFirstOrThrow({ where: { status: 'PUBLISHED', is_private: false, deleted_at: null }, select: { id: true, instructor_id: true, category_id: true } });
  const draft = await prisma.courses.create({
    data: { title: 'Khóa nháp kiểm thử ghi danh', instructor_id: published.instructor_id, category_id: published.category_id, status: 'DRAFT' },
    select: { id: true },
  });
  try {
    assert.equal((await call('POST', `/api/enrollments/${draft.id}`, { token: student.accessToken })).status, 404);
    assert.equal(await prisma.enrollments.count({ where: { course_id: draft.id } }), 0);

    await call('POST', `/api/enrollments/${published.id}`, { token: student.accessToken });
    const before = await prisma.notifications.count({ where: { user_id: student.user.id } });
    const again = await call('POST', `/api/enrollments/${published.id}`, { token: student.accessToken });
    assert.equal(again.status, 200);
    assert.equal(await prisma.notifications.count({ where: { user_id: student.user.id } }), before, 'no second enrolment notification');
  } finally {
    await prisma.courses.delete({ where: { id: draft.id } });
  }
});

guarded('my-quizzes lists only the instructor\'s quizzes, without lesson bodies', async () => {
  const { prisma } = await import('./prisma');
  const gv = (await login('giangvien@lms.edu.vn', 'Giangvien@123456')).data;
  const student = (await login('22692271', 'Sinhvien@123456')).data;
  assert.equal((await call('GET', '/api/courses/instructor/my-quizzes', { token: student.accessToken })).status, 403);
  const res = await call('GET', '/api/courses/instructor/my-quizzes', { token: gv.accessToken });
  assert.equal(res.status, 200);
  const quizzes = res.json.data.quizzes as { id: string; course_id: string | null; course_title: string }[];
  const owned = await prisma.quizzes.count({ where: { OR: [{ course: { instructor_id: gv.user.id, deleted_at: null } }, { lesson: { course: { instructor_id: gv.user.id, deleted_at: null } } }] } });
  assert.equal(quizzes.length, owned);
  const ownCourses = new Set((await prisma.courses.findMany({ where: { instructor_id: gv.user.id }, select: { id: true } })).map((c) => c.id));
  assert.ok(quizzes.every((quiz) => quiz.course_id && ownCourses.has(quiz.course_id) && quiz.course_title));
  assert.doesNotMatch(JSON.stringify(res.json), /"content"/);
});

guarded('online class attendance: enrolled students join and leave, outsiders and early joins are refused, the instructor sees the roll', async () => {
  const admin = await login('admin@lms.edu.vn', 'Admin@123456');
  const student = await login('22692271', 'Sinhvien@123456');
  const email = `gv-diemdanh-${Date.now()}@lms.edu.vn`;
  await call('POST', '/api/auth/admin/create-user', { token: admin.data.accessToken, body: { role: 'INSTRUCTOR', full_name: 'GV Điểm danh', email, password: 'Giangvien@123456' } });
  const gv = (await login(email, 'Giangvien@123456')).data.accessToken;
  const categories = (await call('GET', '/api/categories')).json.data;
  const course = (await call('POST', '/api/courses', { token: gv, body: { title: 'Khóa điểm danh', category_id: (categories.categories ?? categories)[0].id, status: 'PUBLISHED' } })).json.data.course;

  const session = (start: number, end: number) =>
    call('POST', '/api/calendar/events', {
      token: gv,
      body: { course_id: course.id, title: 'Buổi học trực tuyến', event_type: 'CLASS_SESSION', start_time: new Date(Date.now() + start).toISOString(), end_time: new Date(Date.now() + end).toISOString(), meeting_url: 'https://meet.jit.si/lms-diem-danh' },
    });
  const live = (await session(-5 * 60_000, 60 * 60_000)).json.data.event;
  const later = (await session(2 * 86_400_000, 2 * 86_400_000 + 3_600_000)).json.data.event;
  const join = (id: string, token: string) => call('POST', `/api/calendar/events/${id}/attendance/join`, { token });

  // Chưa ghi danh: không được vào; ghi danh rồi thì vào được, vào lại không tạo bản ghi mới.
  assert.equal((await join(live.id, student.data.accessToken)).status, 403);
  assert.equal((await call('POST', `/api/enrollments/courses/${course.id}/add-student`, { token: gv, body: { studentCode: '22692271' } })).status, 201);
  const first = await join(live.id, student.data.accessToken);
  assert.equal(first.status, 201, JSON.stringify(first.json));
  assert.equal(first.json.data.meeting_url, 'https://meet.jit.si/lms-diem-danh');
  const again = await join(live.id, student.data.accessToken);
  assert.equal(again.status, 200);
  assert.equal(again.json.data.attendance_id, first.json.data.attendance_id);

  // Buổi chưa tới giờ: từ chối. Giảng viên vào phòng không bị ghi điểm danh.
  const early = await join(later.id, student.data.accessToken);
  assert.equal(early.status, 409);
  assert.equal(early.json.code, 'CLASS_TOO_EARLY');
  assert.equal((await join(live.id, gv)).json.data.recorded, false);

  // Rời phòng: đóng lần vào lớp; gọi lại vẫn an toàn.
  assert.equal((await call('POST', `/api/calendar/events/${live.id}/attendance/leave`, { token: student.data.accessToken })).json.data.closed, 1);
  assert.equal((await call('POST', `/api/calendar/events/${live.id}/attendance/leave`, { token: student.data.accessToken })).json.data.closed, 0);

  // Chỉ giảng viên phụ trách xem được danh sách; sinh viên vừa vào lớp được tính có mặt.
  assert.equal((await call('GET', `/api/calendar/events/${live.id}/attendance`, { token: student.data.accessToken })).status, 403);
  const roll = await call('GET', `/api/calendar/events/${live.id}/attendance`, { token: gv });
  assert.equal(roll.status, 200, JSON.stringify(roll.json));
  assert.equal(roll.json.data.total_students, 1);
  assert.equal(roll.json.data.present, 1);
  assert.equal(roll.json.data.rows[0].user_id, student.data.user.id);
  assert.equal(roll.json.data.rows[0].join_count, 1);

  assert.equal((await call('DELETE', `/api/courses/${course.id}`, { token: gv })).status, 200);
});

guarded('quiz deadline is enforced by the server: late answers are dropped, drafts are graded', async () => {
  const { prisma } = await import('./prisma');
  const student = (await login('22692271', 'Sinhvien@123456')).data;
  const { course_id } = await prisma.enrollments.findFirstOrThrow({ where: { user_id: student.user.id, status: 'ACTIVE' }, select: { course_id: true } });
  const quiz = await prisma.quizzes.create({
    data: {
      title: 'Kiểm thử hạn nộp', course_id, status: 'PUBLISHED', time_limit: 15,
      questions: { create: [0, 1].map((order_index) => ({ content: `Câu ${order_index + 1}`, type: 'SHORT_ANSWER' as const, order_index, correct_answer: 'đúng' })) },
    },
    include: { questions: { orderBy: { order_index: 'asc' } } },
  });
  const [drafted, late] = quiz.questions;
  const answer = (questionId: string) => ({ answers: [{ questionId, answer: { text: 'đúng' } }] });
  try {
    const started = await call('POST', `/api/quizzes/${quiz.id}/attempts/start`, { token: student.accessToken });
    assert.equal(started.status, 201, JSON.stringify(started.json));
    const attempt = started.json.data.attempt;
    assert.equal(new Date(attempt.deadline_at).getTime() - new Date(attempt.started_at).getTime(), 15 * 60_000);

    const save = (questionId: string) => call('PUT', `/api/quizzes/attempts/${attempt.id}/answers`, { token: student.accessToken, body: answer(questionId) });
    assert.equal((await save(drafted.id)).status, 200);

    const deadline = new Date(Date.now() - 5 * 60_000);
    await prisma.quiz_Attempts.update({ where: { id: attempt.id }, data: { deadline_at: deadline } });
    const rejected = await save(late.id);
    assert.equal(rejected.status, 409);
    assert.equal(rejected.json.code, 'ATTEMPT_EXPIRED');

    const submitted = await call('POST', `/api/quizzes/attempts/${attempt.id}/submit`, { token: student.accessToken, body: answer(late.id) });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.json));
    const stored = await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: attempt.id }, include: { answers: true } });
    const payload = (questionId: string) => stored.answers.find((item) => item.question_id === questionId)?.answer_payload ?? null;
    assert.deepEqual(payload(drafted.id), { text: 'đúng' });
    assert.equal(payload(late.id), null, 'answer sent after the deadline is not stored');
    assert.equal(stored.submitted_at?.getTime(), deadline.getTime());
    assert.notEqual(stored.status, 'IN_PROGRESS');
  } finally {
    await prisma.quiz_Attempts.deleteMany({ where: { quiz_id: quiz.id } });
    await prisma.quizzes.delete({ where: { id: quiz.id } });
  }
});
