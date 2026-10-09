/**
 * Dữ liệu demo cho Learning Analytics (Tuần 10).
 *
 * Tạo một khóa học demo riêng (mã DEMO-LA) với sinh viên ảo thuộc 4 kiểu hành vi để dashboard
 * có số liệu khi demo/bảo vệ, mà không làm thay đổi tiến độ của sinh viên thật:
 *   - CHAM_CHI   : học đều 5–6 ngày/tuần, nộp bài sớm, điểm cao
 *   - NUOC_RUT   : gần như không học, dồn vào sát hạn nộp, có bài nộp muộn
 *   - GIAM_DAN   : học tốt 2 tuần đầu rồi giảm dần, bỏ bài cuối
 *   - BO_HOC     : chỉ vào vài ngày đầu rồi bỏ hẳn
 * Mọi dòng log có metadata.is_demo = true và source = 'demo-seed'.
 * KHÔNG dùng dữ liệu này để huấn luyện / đánh giá mô hình dự đoán.
 *
 * Cách dùng:
 *   node scripts/seed-analytics-demo.mjs                  # tạo (24 sinh viên)
 *   node scripts/seed-analytics-demo.mjs --students 40    # số sinh viên khác
 *   node scripts/seed-analytics-demo.mjs --instructor giangvien@lms.edu.vn
 *   node scripts/seed-analytics-demo.mjs --reset          # xóa toàn bộ dữ liệu demo
 *   node scripts/seed-analytics-demo.mjs --refresh-content  # chỉ cập nhật nội dung bài giảng, đề bài tập + đưa lại vào AI
 *
 * Nội dung bài giảng: scripts/demo-content/learning-analytics.mjs (dùng cho AI Tutor / tìm kiếm).
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';
import { ASSIGNMENTS, LESSONS } from './demo-content/learning-analytics.mjs';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const COURSE_CODE = 'DEMO-LA';
const EMAIL_DOMAIN = 'demo.lms.local';
const DAY = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const prisma = new PrismaClient();

// Bộ sinh số ngẫu nhiên có seed để chạy lại cho cùng kết quả.
let seed = 20261005;
const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (min, max) => min + random() * (max - min);
const chance = (p) => random() < p;

const FAMILY = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương'];
const MIDDLE = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Hữu', 'Thanh', 'Quốc', 'Gia', 'Bảo', 'Thu'];
const GIVEN = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Huy', 'Khánh', 'Linh', 'Mai', 'Nam', 'Nhi', 'Phúc', 'Quân', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Vy'];

const PERSONAS = {
  CHAM_CHI: { activeDay: () => 0.75, minutes: [35, 95], lessonShare: [0.85, 1], submitOffsetHours: [-72, -20], score: [7.5, 9.6] },
  NUOC_RUT: { activeDay: (d, nearDeadline) => (nearDeadline ? 0.85 : 0.12), minutes: [20, 120], lessonShare: [0.4, 0.7], submitOffsetHours: [-6, 30], score: [5, 7.4] },
  GIAM_DAN: { activeDay: (d) => (d < 12 ? 0.7 : d < 18 ? 0.3 : 0.03), minutes: [25, 70], lessonShare: [0.3, 0.55], submitOffsetHours: [-30, 10], score: [4, 6.5], skipAfterDay: 14 },
  BO_HOC: { activeDay: (d) => (d < 5 ? 0.6 : 0), minutes: [10, 40], lessonShare: [0, 0.2], submitOffsetHours: [0, 0], score: [0, 0], skipAfterDay: 0 },
};

/** Thời điểm học trong ngày (giờ VN), phần lớn vào buổi tối. */
function studyInstant(dayStartUtc) {
  const hour = chance(0.65) ? between(19, 23) : chance(0.5) ? between(13, 17) : between(8, 11);
  return new Date(dayStartUtc + hour * 3_600_000 - VN_OFFSET_MS + Math.floor(between(0, 59)) * 60_000);
}

async function reset() {
  const course = await prisma.courses.findFirst({ where: { course_code: COURSE_CODE } });
  if (course) {
    await prisma.workspaces.deleteMany({ where: { course_id: course.id } });
    await prisma.courses.delete({ where: { id: course.id } });
  }
  const users = await prisma.users.deleteMany({ where: { email: { endsWith: `@${EMAIL_DOMAIN}` } } });
  console.log(`Đã xóa khóa demo ${course ? '1' : '0'} và ${users.count} sinh viên demo.`);
}

/** Nhờ ai-service đưa nội dung khóa demo vào Qdrant (nếu đang chạy). */
async function reindexForAi(courseId) {
  const base = (process.env.AI_SERVICE_INTERNAL_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/internal/reindex`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': process.env.INTERNAL_SERVICE_TOKEN || '' },
      body: JSON.stringify({ course_id: courseId }),
    });
    const body = await res.json();
    console.log(res.ok ? `ai-service: ${body.message} (${body.data.lessons} bài, ${body.data.materials} tài liệu)` : `ai-service: ${body.message}`);
  } catch {
    console.log('ai-service chưa chạy: bật `npm run dev:ai` rồi chạy lại với --refresh-content để AI Tutor dùng được nội dung khóa demo.');
  }
}

async function refreshContent() {
  const course = await prisma.courses.findFirst({ where: { course_code: COURSE_CODE }, include: { lessons: { orderBy: { order_index: 'asc' } } } });
  if (!course) {
    console.log(`Chưa có khóa ${COURSE_CODE}. Chạy script không kèm tham số để tạo.`);
    return;
  }
  for (const [index, lesson] of course.lessons.entries()) {
    const content = LESSONS[index];
    if (content) await prisma.lessons.update({ where: { id: lesson.id }, data: { title: content.title, content: content.html.trim() } });
  }
  for (const spec of ASSIGNMENTS) {
    await prisma.assignments.updateMany({ where: { course_id: course.id, title: spec.title }, data: { description: spec.description } });
  }
  console.log(`Đã cập nhật nội dung ${Math.min(course.lessons.length, LESSONS.length)} bài và ${ASSIGNMENTS.length} đề bài tập của khóa demo.`);
  await reindexForAi(course.id);
}

async function main() {
  if (flag('reset')) return reset();
  if (flag('refresh-content')) return refreshContent();

  const existing = await prisma.courses.findFirst({ where: { course_code: COURSE_CODE } });
  if (existing) {
    console.log(`Khóa demo ${COURSE_CODE} đã tồn tại (${existing.id}). Chạy với --reset trước nếu muốn tạo lại.`);
    return;
  }

  const instructorEmail = option('instructor', 'giangvien@lms.edu.vn');
  const instructor = await prisma.users.findFirst({ where: { email: instructorEmail, role: 'INSTRUCTOR' } });
  if (!instructor) throw new Error(`Không tìm thấy giảng viên ${instructorEmail}.`);
  const category = await prisma.categories.findFirst();
  if (!category) throw new Error('Cần ít nhất 1 danh mục khóa học (chạy npm run db:seed).');

  const studentCount = Number(option('students', '24'));
  const now = Date.now();
  // 00:00 giờ VN của hôm nay (theo mốc UTC)
  const todayVn = Math.floor((now + VN_OFFSET_MS) / DAY) * DAY;
  const firstDay = todayVn - 27 * DAY;

  const course = await prisma.courses.create({
    data: {
      title: '[DEMO] Phân tích dữ liệu học tập',
      description: 'Khóa học demo do scripts/seed-analytics-demo.mjs tạo để minh họa dashboard Learning Analytics. Có thể xóa bằng --reset.',
      course_code: COURSE_CODE,
      instructor_id: instructor.id,
      category_id: category.id,
      status: 'PUBLISHED',
      level: 'INTERMEDIATE',
      is_private: true,
      start_date: new Date(now - 35 * DAY),
      end_date: new Date(now + 35 * DAY),
    },
  });

  const lessons = [];
  for (const [index, lesson] of LESSONS.entries()) {
    lessons.push(await prisma.lessons.create({ data: { course_id: course.id, title: lesson.title, order_index: index + 1, content: lesson.html.trim() } }));
  }

  const assignmentSpecs = [-18, -8, 5].map((dueOffsetDays, index) => ({ ...ASSIGNMENTS[index], dueOffsetDays }));
  const assignments = [];
  for (const spec of assignmentSpecs) {
    const dueDate = new Date(todayVn + spec.dueOffsetDays * DAY + 23 * 3_600_000 - VN_OFFSET_MS);
    const assignment = await prisma.assignments.create({
      data: { course_id: course.id, title: spec.title, description: spec.description, due_date: dueDate, max_score: 10, weight: 10, created_at: new Date(now - 30 * DAY) },
    });
    const assessment = await prisma.assessments.create({
      data: { course_id: course.id, title: spec.title, type: 'ASSIGNMENT', max_score: 10, weight: 10, due_date: dueDate, assignment_id: assignment.id },
    });
    assignments.push({ ...assignment, assessmentId: assessment.id });
  }

  const passwordHash = await bcrypt.hash(randomUUID(), 10); // tài khoản demo không dùng để đăng nhập
  const personaPlan = [];
  const order = ['CHAM_CHI', 'NUOC_RUT', 'GIAM_DAN', 'CHAM_CHI', 'BO_HOC', 'CHAM_CHI', 'NUOC_RUT', 'GIAM_DAN'];
  for (let i = 0; i < studentCount; i++) personaPlan.push(order[i % order.length]);

  const totalItems = lessons.length + assignments.length;
  const summary = {};
  for (const [index, personaKey] of personaPlan.entries()) {
    const persona = PERSONAS[personaKey];
    const code = `DEMO${String(index + 1).padStart(4, '0')}`;
    const fullName = `${FAMILY[index % FAMILY.length]} ${MIDDLE[(index * 3) % MIDDLE.length]} ${GIVEN[(index * 7) % GIVEN.length]}`;
    const user = await prisma.users.create({
      data: {
        email: `${code.toLowerCase()}@${EMAIL_DOMAIN}`,
        student_code: code,
        password_hash: passwordHash,
        full_name: fullName,
        role: 'STUDENT',
        bio: `Sinh viên demo (${personaKey})`,
        student: { create: { student_code: code, major: 'Demo Learning Analytics', class_name: 'DEMO' } },
      },
    });
    await prisma.enrollments.create({
      data: { user_id: user.id, course_id: course.id, enrollment_source: 'INSTRUCTOR', enrolled_by: instructor.id, enrolled_at: new Date(now - 30 * DAY) },
    });

    const logs = [];
    const stats = new Map();
    const statFor = (dayStart) => {
      const key = new Date(dayStart).toISOString().slice(0, 10);
      if (!stats.has(key)) stats.set(key, { date: new Date(key), events: 0, active_minutes: 0, video_seconds: 0, lesson_views: 0, lessons_completed: 0, materials_opened: 0, assignment_submits: 0 });
      return stats.get(key);
    };
    const log = (event_type, entity_type, entity_id, at, metadata = {}) => {
      logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: 'demo-seed', event_type, entity_type, entity_id, metadata: { ...metadata, is_demo: true }, created_at: at });
    };

    const lessonsToComplete = Math.round(lessons.length * between(...persona.lessonShare));
    let completed = 0;
    const deadlines = assignments.map((a) => a.due_date.getTime());
    for (let d = 0; d < 28; d++) {
      const dayStart = firstDay + d * DAY;
      const nearDeadline = deadlines.some((due) => due - dayStart > 0 && due - dayStart < 3 * DAY);
      if (!chance(persona.activeDay(d, nearDeadline))) continue;
      const at = studyInstant(dayStart);
      if (at.getTime() > now) continue;
      const day = statFor(dayStart);
      const minutes = Math.round(between(...persona.minutes));
      day.active_minutes += minutes;
      const lesson = lessons[Math.min(lessons.length - 1, completed)];
      log('LESSON_VIEW', 'LESSON', lesson.id, at);
      day.events += 1; day.lesson_views += 1;
      if (completed < lessonsToComplete && chance(0.55)) {
        const completeAt = new Date(at.getTime() + minutes * 60_000 * 0.8);
        await prisma.lesson_Completions.create({ data: { user_id: user.id, lesson_id: lesson.id, completed_at: completeAt } });
        log('LESSON_COMPLETE', 'LESSON', lesson.id, completeAt);
        day.events += 1; day.lessons_completed += 1;
        completed++;
      }
    }

    let submitted = 0;
    for (const [aIndex, assignment] of assignments.entries()) {
      const dueAt = assignment.due_date.getTime();
      const dueDayIndex = Math.floor((dueAt + VN_OFFSET_MS - firstDay) / DAY);
      if (persona.skipAfterDay !== undefined && dueDayIndex >= persona.skipAfterDay) continue;
      let submittedAt = new Date(dueAt + between(...persona.submitOffsetHours) * 3_600_000);
      if (submittedAt.getTime() > now) {
        if (dueAt > now && chance(0.5)) continue; // chưa tới hạn: một nửa chưa nộp
        submittedAt = new Date(now - between(1, 20) * 3_600_000);
      }
      const isLate = submittedAt.getTime() > dueAt;
      const graded = dueAt < now;
      const score = Math.round(between(...persona.score) * 10) / 10;
      await prisma.assignment_Submissions.create({
        data: {
          assignment_id: assignment.id, user_id: user.id, content: 'Bài làm demo.', status: graded ? 'GRADED' : isLate ? 'LATE' : 'SUBMITTED',
          submitted_at: submittedAt, first_submitted_at: submittedAt, score: graded ? score : null, graded_at: graded ? new Date(dueAt + 2 * DAY) : null, graded_by: graded ? instructor.id : null,
        },
      });
      if (graded) await prisma.grades.create({ data: { assessment_id: assignment.assessmentId, user_id: user.id, score, graded_at: new Date(Math.min(now, dueAt + 2 * DAY)), graded_by: instructor.id } });
      log('ASSIGNMENT_SUBMIT', 'ASSIGNMENT', assignment.id, submittedAt, { is_late: isLate, assignment_index: aIndex + 1 });
      const day = statFor(Math.floor((submittedAt.getTime() + VN_OFFSET_MS) / DAY) * DAY);
      day.events += 1; day.assignment_submits += 1;
      submitted++;
    }

    if (logs.length) await prisma.activity_Logs.createMany({ data: logs });
    if (stats.size) {
      await prisma.learning_Daily_Stats.createMany({ data: [...stats.values()].map((s) => ({ ...s, user_id: user.id, course_id: course.id })) });
    }
    const progress = Math.round(((completed + submitted) / totalItems) * 100);
    await prisma.enrollments.update({
      where: { user_id_course_id: { user_id: user.id, course_id: course.id } },
      data: { progress_percentage: progress, status: progress >= 100 ? 'COMPLETED' : 'ACTIVE', last_accessed_at: logs.at(-1)?.created_at ?? new Date(now - 29 * DAY) },
    });
    summary[personaKey] = (summary[personaKey] ?? 0) + 1;
  }

  console.log(`Đã tạo khóa demo "${course.title}" (${course.id}) cho ${instructor.full_name}.`);
  console.log('Số sinh viên theo kiểu:', summary);
  await reindexForAi(course.id);

  // Nhờ analytics-service tính lại chỉ số (nếu đang chạy).
  const base = (process.env.NEXT_PUBLIC_ANALYTICS_URL || 'http://localhost:5003/api').replace(/\/$/, '');
  try {
    const token = jwt.sign({ id: instructor.id, role: instructor.role }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const res = await fetch(`${base}/analytics/courses/${course.id}/recompute`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json();
    console.log(res.ok ? `analytics-service: ${body.message}` : `analytics-service: ${body.message}`);
  } catch {
    console.log('analytics-service chưa chạy: chỉ số sẽ được tính khi service khởi động hoặc bấm "Tính lại" trên dashboard.');
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
