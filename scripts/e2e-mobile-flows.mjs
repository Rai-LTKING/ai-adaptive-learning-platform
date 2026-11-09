/**
 * E2E mobile ↔ backend: chạy đúng các luồng app mobile gọi, trên stack thật với database `lms_db_test`
 * (node scripts/test-stack.mjs up && node scripts/test-stack.mjs sample), cho cả 3 vai trò + các ca bảo mật.
 *
 *   npm run e2e:mobile              # chạy luồng, ghi fixture phản hồi thật cho test hợp đồng của app
 *   npm run e2e:mobile -- --perf    # thêm: đo hiệu năng → docs/perf/after.json + docs/perf/comparison.md
 *
 * Shape phản hồi được kiểm tra bằng chính mapper của app (apps/mobile/src/lib/api-mappers.ts). Bước AI cần model
 * (AI Tutor) đánh dấu SKIP khi ai-service đang "degraded". Thoát mã 1 nếu có bước FAIL.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { mapCalendarEvent, mapLesson, mapMasteryUnit, mapTranscriptCourse, normalizeAdminUser } from '../apps/mobile/src/lib/api-mappers.ts';
import { BASES, login, request } from './perf-baseline.mjs';

const require = createRequire(import.meta.url);
const { io } = require('socket.io-client');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = path.join(ROOT, 'apps/mobile/src/__tests__/fixtures/real');
const results = [];
let aiReady = false;

// ------------------------------------------------------------------ helpers
async function step(role, name, fn) {
  const started = performance.now();
  try {
    const note = await fn();
    const skipped = typeof note === 'string' && note.startsWith('SKIP');
    results.push({ role, name, status: skipped ? 'SKIP' : 'PASS', ms: Math.round(performance.now() - started), note: skipped ? note.slice(5) : note ?? '' });
    console.log(`${skipped ? 'SKIP' : 'PASS'} [${role}] ${name}${note ? ` — ${skipped ? note.slice(5) : note}` : ''}`);
  } catch (error) {
    results.push({ role, name, status: 'FAIL', ms: Math.round(performance.now() - started), note: error.message });
    console.log(`FAIL [${role}] ${name} — ${error.message}`);
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const data = (res) => res.json?.data ?? res.json;
async function api(method, service, p, token, body) {
  return request(method, `${BASES[service]}${p}`, { token, body });
}
async function ok(method, service, p, token, body) {
  const res = await api(method, service, p, token, body);
  expect(res.status >= 200 && res.status < 300, `${method} ${p} → ${res.status} ${JSON.stringify(res.json).slice(0, 160)}`);
  return data(res);
}

function fixture(name, value) {
  mkdirSync(FIXTURES, { recursive: true });
  writeFileSync(path.join(FIXTURES, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
}

function socketFor(token) {
  return io(BASES.collab, { auth: { token }, transports: ['websocket'], reconnection: false });
}
function waitFor(socket, event, predicate = () => true, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`không nhận được "${event}" sau ${timeoutMs}ms`));
    }, timeoutMs);
    const handler = (payload) => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });
}
const connected = (socket) => new Promise((resolve, reject) => {
  socket.once('connect', resolve);
  socket.once('connect_error', (e) => reject(new Error(e.message)));
});
const ack = (socket, event, payload, timeoutMs = 8000) => new Promise((resolve, reject) => {
  socket.timeout(timeoutMs).emit(event, payload, (err, res) => (err ? reject(new Error(`${event}: không có ack`)) : resolve(res)));
});

// ------------------------------------------------------------------ flows
async function health() {
  for (const [name, url] of [
    ['gateway', `${BASES.lms}/health`],
    ['lms-api', `${BASES.lms}/api/health`],
    ['collab', `${BASES.collab}/api/collab/health`],
    ['analytics', `${BASES.analytics}/api/analytics/health`],
    ['ai', `${BASES.ai}/api/ai/health`],
  ]) {
    await step('stack', `health ${name}`, async () => {
      const res = await request('GET', url);
      expect(res.status === 200, `${url} → ${res.status}`);
      if (name === 'ai') {
        aiReady = res.json.status === 'ok';
        return aiReady ? 'ready' : `degraded (embedding ${res.json.embedding?.status ?? '?'}) — bước cần model sẽ SKIP`;
      }
      return res.json.status;
    });
  }
}

async function studentFlow(ctx) {
  const role = 'SV 22692271';
  await step(role, 'đăng nhập bằng MSSV', async () => {
    ctx.student = await login('22692271', 'Sinhvien@123456');
    expect(ctx.student.user.role === 'STUDENT', 'role');
  });
  await step(role, 'khóa học của tôi', async () => {
    const d = await ok('GET', 'lms', '/api/enrollments/my-courses', ctx.student.token);
    ctx.courseIds = d.enrollments.map((e) => e.course_id);
    expect(ctx.courseIds.length > 0, 'chưa ghi danh khóa nào');
    return `${ctx.courseIds.length} khóa`;
  });
  await step(role, 'chi tiết khóa (outline, không kèm HTML bài học)', async () => {
    const d = await ok('GET', 'lms', `/api/courses/${ctx.courseIds[0]}`, ctx.student.token);
    ctx.course = d.course;
    expect(Array.isArray(d.course.lessons) && d.course.lessons.every((l) => !('content' in l)), 'lesson content lộ trong outline');
    await ok('GET', 'lms', `/api/enrollments/${ctx.courseIds[0]}/status`, ctx.student.token);
  });
  await step(role, 'bài học → mapLesson', async () => {
    const lesson = ctx.course.lessons[0];
    expect(lesson, 'khóa chưa có bài');
    const d = await ok('GET', 'lms', `/api/lessons/${lesson.id}`, ctx.student.token);
    fixture('lesson', d.lesson);
    const mapped = mapLesson(d.lesson);
    expect(Array.isArray(mapped.topics) && mapped.topics.every((t) => t.id && t.name), 'topics');
    ctx.lesson = d.lesson;
    if (d.lesson.video_url) {
      const hb = await ok('POST', 'lms', `/api/lessons/${lesson.id}/video-progress`, ctx.student.token, { watched_delta: 8, position: 8, duration: 600 });
      expect('watched_seconds' in (hb.video_progress ?? hb), 'video_progress');
    }
    return `${mapped.topics.length} chủ đề${d.lesson.video_url ? ', heartbeat OK' : ''}`;
  });
  await step(role, 'đánh dấu hoàn thành bài', async () => {
    const res = await api('POST', 'lms', `/api/lessons/${ctx.lesson.id}/complete`, ctx.student.token);
    expect(res.status === 200 || (res.status === 400 && res.json.code === 'VIDEO_WATCH_REQUIRED'), `${res.status} ${JSON.stringify(res.json).slice(0, 120)}`);
    return res.status === 200 ? 'hoàn thành' : 'cần xem đủ video (đúng quy tắc)';
  });
  await step(role, 'làm quiz: bắt đầu → lưu nháp → nộp → trạng thái chấm', async () => {
    for (const courseId of ctx.courseIds) {
      const d = await ok('GET', 'lms', `/api/courses/${courseId}`, ctx.student.token);
      for (const quiz of d.course.quizzes ?? []) {
        const started = await api('POST', 'lms', `/api/quizzes/${quiz.id}/attempts/start`, ctx.student.token);
        if (started.status >= 300) continue;
        const { attempt, questions } = data(started);
        const q = questions[0];
        const saved = await ok('PUT', 'lms', `/api/quizzes/attempts/${attempt.id}/answers`, ctx.student.token, { answers: [{ questionId: q.id, answer: null }] });
        expect(saved.attempt.status === 'IN_PROGRESS' && saved.attempt.saved === 1, 'autosave summary');
        await ok('POST', 'lms', `/api/quizzes/attempts/${attempt.id}/submit`, ctx.student.token, { answers: [] });
        const status = await ok('GET', 'lms', `/api/quizzes/attempts/${attempt.id}/grading-status`, ctx.student.token);
        expect(status.attempt && 'resultAccess' in status, 'grading-status shape');
        return `quiz "${quiz.title}" → ${status.attempt.status}`;
      }
    }
    return 'SKIP không còn quiz nào làm được (hết lượt)';
  });
  await step(role, 'nộp bài tập', async () => {
    for (const courseId of ctx.courseIds) {
      const list = await ok('GET', 'lms', `/api/courses/${courseId}/assignments`, ctx.student.token);
      const open = list.assignments.find((a) => new Date(a.due_date) > new Date());
      if (!open) continue;
      const res = await ok('POST', 'lms', `/api/assignments/${open.id}/submit`, ctx.student.token, { content: `Bài làm E2E ${new Date().toISOString()}` });
      expect(res.submission || res.unchanged, 'submission');
      return open.title;
    }
    return 'SKIP không có bài tập còn hạn';
  });
  await step(role, 'lịch → mapCalendarEvent', async () => {
    const now = new Date();
    const d = await ok('GET', 'lms', `/api/calendar/events?month=${now.getMonth() + 1}&year=${now.getFullYear()}`, ctx.student.token);
    fixture('calendar-events', d.events.slice(0, 6));
    const mapped = d.events.map(mapCalendarEvent);
    expect(mapped.every((e) => e.course?.title), 'event.course.title');
    expect(mapped.every((e) => !e.meeting_url || /^https?:\/\//.test(e.meeting_url)), 'meeting_url phải là link');
    return `${mapped.length} sự kiện`;
  });
  await step(role, 'thông báo: danh sách, số chưa đọc, đánh dấu đã đọc', async () => {
    const list = await ok('GET', 'lms', '/api/notifications?limit=50', ctx.student.token);
    const count = await ok('GET', 'lms', '/api/notifications/unread-count', ctx.student.token);
    expect(count.unreadCount === list.unreadCount, 'unread-count khác danh sách');
    const unread = list.notifications.find((n) => !n.is_read);
    if (unread) await ok('PUT', 'lms', `/api/notifications/${unread.id}/read`, ctx.student.token);
    return `${list.notifications.length} thông báo, ${count.unreadCount} chưa đọc`;
  });
  await step(role, 'bảng điểm → mapTranscriptCourse', async () => {
    const d = await ok('GET', 'lms', '/api/grades/student/academic-transcript', ctx.student.token);
    fixture('transcript-courses', d.courses.slice(0, 2));
    const mapped = d.courses.map(mapTranscriptCourse);
    expect(mapped.every((c) => c.course.id && Array.isArray(c.columns)), 'transcript');
  });
  await step(role, 'phân tích cá nhân: /me, /me/daily', async () => {
    const me = await ok('GET', 'analytics', '/api/analytics/me', ctx.student.token);
    const daily = await ok('GET', 'analytics', '/api/analytics/me/daily?days=14', ctx.student.token);
    expect(Array.isArray(me.courses) && daily.daily.length === 14, 'shape');
  });
  await step(role, 'mức thành thạo → mapMasteryUnit', async () => {
    const res = await api('GET', 'ai', `/api/ai/mastery?course_id=${ctx.courseIds[0]}`, ctx.student.token);
    if (res.status === 503) return 'SKIP ai-service chưa sẵn sàng';
    expect(res.status === 200, `${res.status}`);
    fixture('mastery', data(res));
    const units = (data(res).units ?? []).map(mapMasteryUnit);
    expect(units.every((u) => u.topic_id && typeof u.mastery === 'number'), 'mastery');
    return `${units.length} đơn vị`;
  });
  await step(role, 'gợi ý học tập', async () => {
    const res = await api('GET', 'ai', '/api/ai/recommendations?limit=10', ctx.student.token);
    if (res.status === 503) return 'SKIP ai-service chưa sẵn sàng';
    expect(res.status === 200 && Array.isArray(data(res).items), `${res.status}`);
  });
  await step(role, 'AI Tutor (SSE)', async () => {
    if (!aiReady) return 'SKIP ai-service degraded';
    const conv = await ok('POST', 'ai', '/api/ai/tutor/conversations', ctx.student.token, { course_id: ctx.courseIds[0] });
    const res = await fetch(`${BASES.ai}/api/ai/tutor/conversations/${conv.id ?? conv.conversation?.id}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctx.student.token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify({ question: 'Tóm tắt bài học đầu tiên' }),
    });
    const text = await res.text();
    expect(res.status === 200 && /event: (token|done)/.test(text), `SSE ${res.status}`);
  });
  await step(role, 'Socket.IO: chat realtime + learning:ping', async () => {
    const convs = await ok('GET', 'collab', '/api/conversations', ctx.student.token);
    const conv = convs.find((c) => c.type === 'DIRECT') ?? convs[0];
    expect(conv, 'chưa có cuộc trò chuyện');
    const other = conv.members.find((m) => m.user_id !== ctx.student.user.id);
    expect(other, 'cuộc trò chuyện không có người khác');
    const me = socketFor(ctx.student.token);
    await connected(me);
    ctx.studentSocket = me;
    me.emit('join_conversation', { conversationId: conv.id });
    const msg = `E2E ${Date.now()}`;
    const res = await ack(me, 'send_message', { conversationId: conv.id, message: msg });
    expect(res.success && res.data.message === msg, `send_message ${JSON.stringify(res)}`);
    me.emit('learning:ping', { courseId: ctx.courseIds[0], lessonId: ctx.lesson?.id ?? null });
    const history = await ok('GET', 'collab', `/api/conversations/${conv.id}/messages?limit=5`, ctx.student.token);
    expect(history.some((m) => m.message === msg), 'tin vừa gửi không có trong lịch sử');
    ctx.conversation = conv;
    return `"${conv.title}"`;
  });
}

async function instructorFlow(ctx) {
  const role = 'GV giangvien@lms.edu.vn';
  await step(role, 'đăng nhập bằng email', async () => {
    ctx.instructor = await login('giangvien@lms.edu.vn', 'Giangvien@123456');
    expect(ctx.instructor.user.role === 'INSTRUCTOR', 'role');
  });
  await step(role, 'màn Tổng quan: 5 request', async () => {
    const calls = await Promise.all([
      api('GET', 'analytics', '/api/analytics/instructor/overview', ctx.instructor.token),
      api('GET', 'analytics', '/api/analytics/instructor/high-risk?limit=3', ctx.instructor.token),
      api('GET', 'lms', '/api/grading/queue', ctx.instructor.token),
      api('GET', 'lms', '/api/notifications/unread-count', ctx.instructor.token),
    ]);
    expect(calls.every((r) => r.status === 200), calls.map((r) => r.status).join(','));
    ctx.overview = data(calls[0]).courses;
    const first = ctx.overview.find((i) => i.course.status === 'PUBLISHED') ?? ctx.overview[0];
    ctx.icourse = first.course;
    const feed = await api('GET', 'analytics', `/api/analytics/courses/${ctx.icourse.id}/activity-feed?limit=20`, ctx.instructor.token);
    expect(feed.status === 200, 'activity-feed');
    return `${calls.length + 1} request · ${data(calls[2]).totals.assignments} bài + ${data(calls[2]).totals.quizzes} lượt quiz chờ chấm`;
  });
  await step(role, 'danh sách học viên → trang nguy cơ', async () => {
    const d = await ok('GET', 'lms', `/api/enrollments/courses/${ctx.icourse.id}/students`, ctx.instructor.token);
    expect(d.students.length > 0, 'lớp trống');
    const target = d.students.find((s) => s.student.id === ctx.student.user.id) ?? d.students[0];
    ctx.riskTarget = target.student;
    await ok('GET', 'analytics', `/api/analytics/courses/${ctx.icourse.id}/students`, ctx.instructor.token);
    await ok('GET', 'analytics', `/api/analytics/courses/${ctx.icourse.id}/students/${target.student.id}/risk`, ctx.instructor.token);
    return `${d.students.length} học viên`;
  });
  await step(role, 'gửi lời nhắc → SV nhận notification:new qua socket', async () => {
    const sv = ctx.studentSocket;
    const targetIsDemo = ctx.riskTarget.id === ctx.student.user.id;
    const incoming = targetIsDemo && sv ? waitFor(sv, 'notification:new', () => true, 10_000) : null;
    const res = await api('POST', 'analytics', `/api/analytics/courses/${ctx.icourse.id}/students/${ctx.riskTarget.id}/interventions`, ctx.instructor.token, { action: 'REMINDER_SENT', message: 'Em nhớ hoàn thành bài tập tuần này nhé, thầy/cô sẵn sàng hỗ trợ.' });
    if (res.status === 429) return 'SKIP đã gửi lời nhắc cho SV này hôm nay (giới hạn 1 lần/ngày, đúng quy tắc)';
    expect(res.status === 201 || res.status === 200, `${res.status} ${JSON.stringify(res.json).slice(0, 120)}`);
    if (incoming) await incoming;
    return incoming ? 'SV nhận realtime' : 'đã ghi nhận';
  });
  await step(role, 'chấm bài từ hàng đợi', async () => {
    const queue = await ok('GET', 'lms', '/api/grading/queue', ctx.instructor.token);
    const item = queue.assignments[0];
    if (!item) return 'SKIP không có bài chờ chấm';
    const subs = await ok('GET', 'lms', `/api/assignments/${item.assignment.id}/submissions`, ctx.instructor.token);
    const pending = subs.submissions.find((s) => s.has_submitted && s.score == null);
    expect(pending, 'hàng đợi báo có bài nhưng không tìm thấy bài chưa chấm');
    await ok('POST', 'lms', `/api/assignments/${item.assignment.id}/grade`, ctx.instructor.token, { student_id: pending.student.id, score: 8, feedback: 'Chấm từ E2E' });
    const after = await ok('GET', 'lms', '/api/grading/queue', ctx.instructor.token);
    expect(after.totals.assignments === queue.totals.assignments - 1, `queue ${queue.totals.assignments} → ${after.totals.assignments}`);
    return `"${item.assignment.title}"`;
  });
  await step(role, 'tạo buổi học trực tuyến', async () => {
    const start = new Date(Date.now() + 3 * 86_400_000);
    const d = await ok('POST', 'lms', '/api/calendar/events', ctx.instructor.token, {
      course_id: ctx.icourse.id, title: `Ôn tập E2E ${start.toISOString().slice(0, 10)}`, event_type: 'CLASS_SESSION',
      start_time: start.toISOString(), end_time: new Date(start.getTime() + 90 * 60_000).toISOString(), meeting_url: `https://meet.jit.si/lms-e2e-${Date.now()}`,
    });
    expect(d.event?.id, 'event');
  });
  await step(role, 'sửa khóa sai dữ liệu → 400 VALIDATION_ERROR', async () => {
    const res = await api('PUT', 'lms', `/api/courses/${ctx.icourse.id}`, ctx.instructor.token, { title: 'x' });
    expect(res.status === 400 && res.json.code === 'VALIDATION_ERROR', `${res.status}`);
  });
}

async function adminFlow(ctx) {
  const role = 'Admin admin@lms.edu.vn';
  await step(role, 'đăng nhập', async () => {
    ctx.admin = await login('admin@lms.edu.vn', 'Admin@123456');
    expect(ctx.admin.user.role === 'ADMIN', 'role');
  });
  await step(role, 'danh sách người dùng + tổng quan', async () => {
    const users = await ok('GET', 'lms', '/api/auth/users', ctx.admin.token);
    ctx.users = users.users;
    await ok('GET', 'analytics', '/api/analytics/admin/overview', ctx.admin.token);
    return `${ctx.users.length} tài khoản`;
  });
  await step(role, 'thêm sinh viên → normalizeAdminUser → xóa', async () => {
    const code = `29${String(Date.now()).slice(-6)}`;
    const d = await ok('POST', 'lms', '/api/auth/admin/students', ctx.admin.token, { student_code: code, full_name: 'Sinh Viên E2E' });
    fixture('admin-create-student', d.student);
    const user = normalizeAdminUser(d.student);
    expect(user.student_code === code && user.is_locked === false && user._count, 'normalize');
    await ok('DELETE', 'lms', `/api/auth/users/${user.id}`, ctx.admin.token);
  });
  await step(role, 'khóa tài khoản → SV bị chặn ngay ở mọi service → mở khóa', async () => {
    const victim = await login('23110010', 'Sinhvien@123456');
    const id = victim.user.id;
    await ok('PUT', 'lms', `/api/auth/users/${id}/lock`, ctx.admin.token, { reason: 'Kiểm thử E2E' });
    try {
      const lms = await api('GET', 'lms', '/api/auth/me', victim.token);
      const an = await api('GET', 'analytics', '/api/analytics/me', victim.token);
      const refresh = await request('POST', `${BASES.lms}/api/auth/refresh`, { body: { refreshToken: victim.refreshToken } });
      expect(lms.status === 403 && lms.json.code === 'ACCOUNT_LOCKED', `lms ${lms.status}`);
      expect(an.status === 403 && an.json.lock_reason === 'Kiểm thử E2E', `analytics ${an.status} ${an.json.lock_reason}`);
      expect(refresh.status === 403, `refresh ${refresh.status}`);
    } finally {
      await ok('PUT', 'lms', `/api/auth/users/${id}/unlock`, ctx.admin.token);
    }
    // Khóa đã thu hồi phiên cũ: mở khóa xong phải đăng nhập lại.
    expect((await api('GET', 'lms', '/api/auth/me', victim.token)).status === 401, 'token cũ dùng lại được sau khi mở khóa');
    const again = await login('23110010', 'Sinhvien@123456');
    expect((await api('GET', 'lms', '/api/auth/me', again.token)).status === 200, 'mở khóa chưa có hiệu lực');
  });
  await step(role, 'danh mục khóa nháp + khóa riêng tư', async () => {
    await ok('GET', 'lms', '/api/courses?status=DRAFT', ctx.admin.token);
    await ok('GET', 'lms', '/api/courses?status=PUBLISHED&include_private=1', ctx.admin.token);
  });
  await step(role, 'thống kê AI', async () => {
    const res = await api('GET', 'ai', '/api/ai/admin/stats?days=7', ctx.admin.token);
    if (res.status === 503) return 'SKIP ai-service chưa sẵn sàng';
    expect(res.status === 200, `${res.status}`);
  });
}

async function securityFlow(ctx) {
  const role = 'Bảo mật';
  await step(role, 'first-login 22692272: tempToken không dùng được như phiên', async () => {
    const res = await request('POST', `${BASES.lms}/api/auth/login`, { body: { identifier: '22692272', password: '123456789' } });
    expect(res.json.requireFirstLoginSetup && res.json.tempToken, 'không vào luồng thiết lập lần đầu');
    for (const [svc, p] of [['lms', '/api/auth/me'], ['analytics', '/api/analytics/me'], ['collab', '/api/conversations'], ['ai', '/api/ai/recommendations']]) {
      const r = await api('GET', svc, p, res.json.tempToken);
      expect(r.status === 403, `${svc} trả ${r.status}`);
    }
    const s = socketFor(res.json.tempToken);
    await connected(s).then(() => { throw new Error('socket chấp nhận tempToken'); }, () => undefined).finally(() => s.close());
  });
  await step(role, 'người ngoài không đọc / gửi được tin của cuộc trò chuyện', async () => {
    const stranger = await login('23110020', 'Sinhvien@123456');
    const conv = ctx.conversation;
    expect(conv, 'thiếu cuộc trò chuyện từ luồng SV');
    const mine = await ok('GET', 'collab', '/api/conversations', stranger.token);
    if (mine.some((c) => c.id === conv.id)) return 'SKIP người dùng thử là thành viên';
    expect((await api('GET', 'collab', `/api/conversations/${conv.id}/messages`, stranger.token)).status === 403, 'đọc được lịch sử');
    const s = socketFor(stranger.token);
    await connected(s);
    const res = await ack(s, 'send_message', { conversationId: conv.id, message: 'xâm nhập' });
    s.close();
    expect(res.success === false, 'gửi được tin vào cuộc trò chuyện');
  });
  await step(role, 'khóa nháp cần quyền; ai-service trả lỗi 422 đúng định dạng', async () => {
    expect((await api('GET', 'lms', '/api/courses?status=DRAFT')).status === 401, 'khách xem được khóa nháp');
    const r = await api('POST', 'ai', '/api/ai/practice', ctx.student.token, { course_id: ctx.courseIds[0], count: 99 });
    expect(r.status === 422 && r.json.success === false && typeof r.json.message === 'string', `${r.status}`);
  });
  await step(role, 'refresh token xoay vòng', async () => {
    const fresh = await login('22692271', 'Sinhvien@123456');
    const r = await request('POST', `${BASES.lms}/api/auth/refresh`, { body: { refreshToken: fresh.refreshToken } });
    expect(r.status === 200 && r.json.data.refreshToken && r.json.data.accessToken, 'thiếu token mới');
  });
}

/** Các lỗ đã vá ở đợt bảo mật (C1–C4, H1–H8) và phần G3, kiểm tra trên stack thật. */
async function hardeningFlow(ctx) {
  const role = 'Bảo mật (vá)';
  await step(role, 'download proxy: cần đăng nhập, từ chối host lạ', async () => {
    const target = encodeURIComponent('http://169.254.169.254/latest/meta-data/');
    expect((await api('GET', 'lms', `/api/upload/download?url=${target}`)).status === 401, 'khách gọi được proxy');
    const r = await api('GET', 'lms', `/api/upload/download?url=${target}`, ctx.student.token);
    expect(r.status === 400 && r.json.code === 'DOWNLOAD_URL_NOT_ALLOWED', `${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
  });
  await step(role, 'IDOR: giảng viên khác khóa nhận 403', async () => {
    const other = await login('triettran@lms.edu.vn', 'Giangvien@123456');
    const foreignCourse = ctx.courseIds.find((id) => id);
    const assignments = await api('GET', 'lms', `/api/courses/${foreignCourse}/assignments`, other.token);
    const transcript = await api('GET', 'lms', `/api/grades/student/academic-transcript?student_id=${ctx.student.user.id}`, other.token);
    const owns = (await ok('GET', 'lms', '/api/courses/instructor/my-created', other.token)).courses.some((c) => c.id === foreignCourse);
    if (owns) return 'SKIP giảng viên thử là chủ khóa';
    expect(assignments.status === 403, `bài tập khóa khác → ${assignments.status}`);
    expect(transcript.status === 403, `bảng điểm SV không dạy → ${transcript.status}`);
  });
  await step(role, 'đăng nhập sai liên tục → 429 kèm Retry-After', async () => {
    const identifier = `e2e-ratelimit-${Date.now()}@example.com`;
    let last;
    for (let i = 0; i < 7; i += 1) {
      last = await fetch(`${BASES.lms}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password: 'sai-mat-khau' }) });
      if (last.status === 429) break;
    }
    expect(last.status === 429, `lần cuối ${last.status}`);
    expect(Number(last.headers.get('retry-after')) > 0, 'thiếu Retry-After');
  });
  await step(role, 'admin đặt lại mật khẩu → phiên cũ bị thu hồi (REST + socket)', async () => {
    const victim = await login('22692278', 'Sinhvien@123456').catch(() => null);
    if (!victim) return 'SKIP tài khoản 22692278 đã đổi mật khẩu ở lần chạy trước';
    expect((await api('GET', 'lms', '/api/auth/me', victim.token)).status === 200, 'phiên mới chưa dùng được');
    const s = socketFor(victim.token);
    await connected(s);
    const revoked = waitFor(s, 'session_revoked');
    await ok('POST', 'lms', `/api/auth/admin/students/${victim.user.id}/reset-password`, ctx.admin.token);
    await revoked.finally(() => s.close());
    expect((await api('GET', 'lms', '/api/auth/me', victim.token)).status === 401, 'access token cũ vẫn dùng được');
    const refresh = await request('POST', `${BASES.lms}/api/auth/refresh`, { body: { refreshToken: victim.refreshToken } });
    expect(refresh.status === 401, `refresh token cũ → ${refresh.status}`);
  });
  await step(role, 'người ngoài nhóm không mở được workspace', async () => {
    const stranger = await login('23110020', 'Sinhvien@123456');
    const workspaces = await ok('GET', 'collab', '/api/workspaces', ctx.student.token);
    const mine = new Set((await ok('GET', 'collab', '/api/workspaces', stranger.token)).map((w) => w.id));
    const target = workspaces.find((w) => !mine.has(w.id));
    if (!target) return 'SKIP người dùng thử ở mọi nhóm';
    const r = await api('GET', 'collab', `/api/workspaces/${target.id}`, stranger.token);
    expect(r.status === 403 || r.status === 404, `${r.status}`);
  });
  await step(role, 'upload: .exe đổi đuôi .pdf bị từ chối theo chữ ký tệp', async () => {
    const exe = new Uint8Array(256);
    exe.set([0x4d, 0x5a]);
    const form = new FormData();
    form.append('file', new Blob([exe], { type: 'application/pdf' }), 'bai-nop.pdf');
    const res = await fetch(`${BASES.lms}/api/upload`, { method: 'POST', headers: { Authorization: `Bearer ${ctx.student.token}` }, body: form });
    const body = await res.json();
    expect(res.status === 400 && body.code === 'UPLOAD_TYPE_REJECTED', `${res.status} ${JSON.stringify(body).slice(0, 120)}`);
  });
  await step(role, 'CORS + header bảo mật ở 4 service', async () => {
    for (const [svc, p] of [['lms', '/api/health'], ['collab', '/health'], ['analytics', '/health'], ['ai', '/health']]) {
      const evil = await fetch(`${BASES[svc]}${p}`, { headers: { Origin: 'https://evil.example' } });
      expect(!evil.headers.get('access-control-allow-origin'), `${svc} cho origin lạ`);
      expect(evil.headers.get('x-content-type-options') === 'nosniff', `${svc} thiếu nosniff`);
      const local = await fetch(`${BASES[svc]}${p}`, { headers: { Origin: 'http://localhost:3000' } });
      expect(local.headers.get('access-control-allow-origin') === 'http://localhost:3000', `${svc} chặn localhost`);
    }
  });
  await step(role, 'nộp quiz → SV nhận quiz:graded qua socket', async () => {
    const s = socketFor(ctx.student.token);
    await connected(s);
    try {
      for (const courseId of ctx.courseIds) {
        const d = await ok('GET', 'lms', `/api/courses/${courseId}`, ctx.student.token);
        for (const quiz of d.course.quizzes ?? []) {
          const started = await api('POST', 'lms', `/api/quizzes/${quiz.id}/attempts/start`, ctx.student.token);
          if (started.status >= 300) continue;
          const { attempt } = data(started);
          const graded = waitFor(s, 'quiz:graded', (p) => p?.attempt_id === attempt.id);
          await ok('POST', 'lms', `/api/quizzes/attempts/${attempt.id}/submit`, ctx.student.token, { answers: [] });
          const payload = await graded;
          expect(!('score' in payload), 'payload lộ điểm');
          return `${payload.status}`;
        }
      }
      return 'SKIP không còn quiz nào làm được (hết lượt)';
    } finally {
      s.close();
    }
  });
}

async function workspacesFixture(ctx) {
  await step('SV 22692271', 'danh sách nhóm (fixture shape thật)', async () => {
    const list = await ok('GET', 'collab', '/api/workspaces', ctx.student.token);
    fixture('workspaces', list.slice(0, 1));
    return `${list.length} nhóm`;
  });
}

function report() {
  const failed = results.filter((r) => r.status === 'FAIL');
  const lines = ['| Vai trò | Bước | Kết quả | ms | Ghi chú |', '|---|---|---|---|---|', ...results.map((r) => `| ${r.role} | ${r.name} | ${r.status} | ${r.ms} | ${String(r.note).replace(/\|/g, '/')} |`)];
  const md = `# E2E mobile ↔ backend\n\nChạy lúc ${new Date().toISOString()} trên lms_db_test · ${results.filter((r) => r.status === 'PASS').length} PASS · ${results.filter((r) => r.status === 'SKIP').length} SKIP · ${failed.length} FAIL\n\n${lines.join('\n')}\n`;
  mkdirSync(path.join(ROOT, 'docs/perf'), { recursive: true });
  writeFileSync(path.join(ROOT, 'docs/perf/e2e-mobile.md'), md);
  console.log(`\n${results.length} bước: ${results.filter((r) => r.status === 'PASS').length} PASS, ${results.filter((r) => r.status === 'SKIP').length} SKIP, ${failed.length} FAIL → docs/perf/e2e-mobile.md`);
  return failed.length;
}

async function main() {
  const ctx = {};
  await health();
  await studentFlow(ctx);
  await instructorFlow(ctx);
  await adminFlow(ctx);
  await securityFlow(ctx);
  await hardeningFlow(ctx);
  await workspacesFixture(ctx);
  ctx.studentSocket?.close();
  const failed = report();
  if (process.argv.includes('--perf')) {
    const perf = spawnSync(process.execPath, ['scripts/perf-baseline.mjs', '--out', 'docs/perf/after.json', '--compare', 'docs/perf/baseline.json', '--bundle'], { cwd: ROOT, stdio: 'inherit' });
    if (perf.status !== 0) process.exitCode = 1;
  }
  if (failed) process.exitCode = 1;
}

main().then(() => setTimeout(() => process.exit(process.exitCode ?? 0), 200)).catch((error) => {
  console.error(error);
  process.exit(1);
});
