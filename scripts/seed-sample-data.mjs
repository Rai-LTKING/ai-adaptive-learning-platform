/**
 * Bộ dữ liệu mẫu "một học kỳ đang diễn ra" để chạy thử và demo toàn bộ hệ thống.
 * Chạy SAU `npm run db:seed` (cần tài khoản admin, giangvien@lms.edu.vn, triettran@lms.edu.vn và danh mục có sẵn).
 *
 * Tạo:
 *   - 4 khóa học có nội dung thật (scripts/sample-data/course-*.mjs): 6 bài/khóa, chủ đề câu hỏi theo bài,
 *     2 quiz đã công bố (1 đã hết hạn, 1 đang mở), 2 bài tập (1 đã chấm, 1 còn hạn), lịch học và hạn nộp,
 *     workspace nhóm của lớp (kênh chat, nhóm chat đồng bộ, Kanban).
 *   - 2 giảng viên + 36 sinh viên đăng nhập được (scripts/sample-data/people.mjs), cùng 3 sinh viên có sẵn.
 *   - Lịch sử học tập ~6 tuần theo 6 kiểu hành vi: lượt xem / hoàn thành bài, làm quiz (có đáp án từng câu,
 *     xem lại được), nộp bài, điểm, tin nhắn nhóm, công việc Kanban; Activity_Logs và Learning_Daily_Stats
 *     tính đúng như analytics-service (store/daily-stats.ts) nên job ban đêm không làm lệch số liệu.
 *   - Nếu các service đang chạy: đưa nội dung vào Qdrant (ai-service) và tính Engagement + nguy cơ (analytics-service).
 *
 * Cách dùng (thư mục gốc):
 *   npm run seed:sample            # tạo
 *   npm run seed:sample:reset      # xóa toàn bộ dữ liệu mẫu
 *
 * Kiểu hành vi (PERSONAS): GIOI (học đều, nộp sớm), KHA, NUOC_RUT (dồn sát hạn, nộp muộn), GIAM_DAN (tốt
 * 2 tuần đầu rồi giảm), BO_HOC (bỏ sau tuần đầu), MOI_VAO (ghi danh 4 ngày trước, "chưa đủ dữ liệu").
 * Dữ liệu sinh bằng bộ số ngẫu nhiên có seed nên chạy lại cho cùng kết quả (ngày tính theo hôm nay).
 * Mọi log có source = 'sample-seed'. KHÔNG dùng dữ liệu này để huấn luyện / đánh giá mô hình dự đoán.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';
import COSO_DU_LIEU from './sample-data/course-co-so-du-lieu.mjs';
import PYTHON_KHDL from './sample-data/course-python-khdl.mjs';
import MANG_MAY_TINH from './sample-data/course-mang-may-tinh.mjs';
import CONG_NGHE_PHAN_MEM from './sample-data/course-cong-nghe-phan-mem.mjs';
import { BASE_STUDENTS, INSTRUCTORS, INSTRUCTOR_PASSWORD, SAMPLE_EMAIL_DOMAIN, STUDENTS, STUDENT_PASSWORD } from './sample-data/people.mjs';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { legacyAnswerKey, legacyCorrectAnswer, normalizeOptions } = require('@khoaluanlms/quiz-domain');

const COURSES = [COSO_DU_LIEU, PYTHON_KHDL, MANG_MAY_TINH, CONG_NGHE_PHAN_MEM];
const NEW_CATEGORY = { slug: 'nen-tang-khmt', name: 'Nền Tảng Khoa Học Máy Tính', description: 'Cơ sở dữ liệu, mạng máy tính, công nghệ phần mềm và các học phần nền tảng.' };
const SOURCE = 'sample-seed';
const DAY = 86_400_000;
const HOUR = 3_600_000;
const VN_OFFSET_MS = 7 * HOUR;
const LESSON_RELEASE_EVERY_DAYS = 7;
const ENROLL_LATE_DAYS = 4;

const prisma = new PrismaClient();
const reset = process.argv.includes('--reset');

// ---------------------------------------------------------------- số ngẫu nhiên có seed
let seed = 20261012;
const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (min, max) => min + random() * (max - min);
const chance = (p) => random() < p;
const pick = (items) => items[Math.floor(random() * items.length)];
const round1 = (value) => Math.round(value * 10) / 10;

// ---------------------------------------------------------------- kiểu hành vi
/**
 * active(near, d): xác suất học trong ngày d (tính từ ngày khai giảng); near = còn ≤ 3 ngày tới một hạn nộp.
 * stopDay: sau ngày này không còn hoạt động. accuracy: tỷ lệ trả lời đúng quiz. submitHours: giờ nộp so với hạn.
 */
const PERSONAS = {
  GIOI: { active: () => 0.72, minutes: [40, 110], complete: 0.8, accuracy: [0.82, 0.97], submitHours: [-96, -20], quizDelay: [0, 2], pastQuiz: 1, openQuiz: 0.9, pastWork: 1, openWork: 0.7, score: [8, 9.8], chat: 0.1 },
  KHA: { active: () => 0.5, minutes: [25, 75], complete: 0.65, accuracy: [0.66, 0.86], submitHours: [-48, -3], quizDelay: [1, 4], pastQuiz: 0.95, openQuiz: 0.55, pastWork: 0.95, openWork: 0.25, score: [6.5, 8.5], chat: 0.07 },
  NUOC_RUT: { active: (near) => (near ? 0.85 : 0.12), minutes: [20, 120], complete: 0.55, accuracy: [0.45, 0.72], submitHours: [-8, 30], quizLastDay: true, pastQuiz: 0.85, openQuiz: 0.1, pastWork: 0.85, openWork: 0, score: [5, 7.4], chat: 0.04 },
  GIAM_DAN: { active: (near, d) => (d < 14 ? 0.65 : d < 24 ? 0.28 : 0.04), stopDay: 27, minutes: [25, 70], complete: 0.55, accuracy: [0.42, 0.65], submitHours: [-30, 12], quizDelay: [2, 5], pastQuiz: 0.7, openQuiz: 0, pastWork: 0.75, openWork: 0, score: [4, 6.5], chat: 0.05 },
  BO_HOC: { active: (near, d) => (d < 8 ? 0.5 : 0), stopDay: 8, minutes: [10, 40], complete: 0.45, accuracy: [0.3, 0.5], submitHours: [0, 0], pastQuiz: 0, openQuiz: 0, pastWork: 0, openWork: 0, score: [0, 0], chat: 0.02 },
  MOI_VAO: { active: () => 0.65, minutes: [30, 80], complete: 0.6, accuracy: [0.6, 0.82], submitHours: [-24, -2], quizDelay: [0, 1], pastQuiz: 0, openQuiz: 0.3, pastWork: 0, openWork: 0, score: [6, 8], chat: 0.05, lateEnrollment: true },
};
/** Ở từng khóa, thói quen chung của sinh viên có thể lệch một bậc (môn khó hơn / dễ hơn). */
const DRIFT = { GIOI: ['KHA'], KHA: ['GIOI', 'NUOC_RUT'], NUOC_RUT: ['KHA', 'GIAM_DAN'], GIAM_DAN: ['NUOC_RUT', 'BO_HOC'], BO_HOC: ['GIAM_DAN'], MOI_VAO: [] };

const SUBMISSION_TEXT = [
  'Em gửi bài làm đầy đủ các phần theo yêu cầu, có giải thích từng bước.',
  'Bài làm của nhóm, phần cuối em có bổ sung nhận xét và hướng cải tiến.',
  'Em đã hoàn thành các câu, riêng câu cuối em chưa chắc về cách trình bày.',
  'Nộp bài: file báo cáo và mã nguồn, kèm hướng dẫn chạy lại kết quả.',
];
const FEEDBACK = {
  high: ['Bài làm tốt, lập luận chặt chẽ, trình bày rõ ràng.', 'Rất tốt. Có phân tích thêm ngoài yêu cầu.', 'Đầy đủ và chính xác, tiếp tục phát huy.'],
  mid: ['Đạt yêu cầu, cần giải thích kỹ hơn ở phần cuối.', 'Khá. Một số bước còn thiếu lý do.', 'Đúng hướng nhưng trình bày chưa gọn.'],
  low: ['Còn thiếu nhiều phần, em xem lại bài giảng và hỏi thêm nhé.', 'Chưa đạt yêu cầu ở các câu chính, cần làm lại phần phân tích.', 'Bài nộp sơ sài, em cần đầu tư thời gian hơn.'],
};

// ---------------------------------------------------------------- thời gian (giờ Việt Nam)
const now = Date.now();
/** 00:00 giờ VN của hôm nay, biểu diễn trong "trục thời gian địa phương" (cộng giờ VN vào mốc UTC). */
const todayLocal = Math.floor((now + VN_OFFSET_MS) / DAY) * DAY;
/** Thời điểm thực (UTC) của giờ `hours` trong ngày địa phương `dayLocal`. */
const instant = (dayLocal, hours) => new Date(dayLocal + hours * HOUR - VN_OFFSET_MS);
const dateKey = (dayLocal) => new Date(dayLocal).toISOString().slice(0, 10);
const localDayOf = (date) => Math.floor((date.getTime() + VN_OFFSET_MS) / DAY) * DAY;
/** Phần lớn sinh viên học buổi tối. */
const studyHour = () => (chance(0.65) ? between(19, 23) : chance(0.5) ? between(13, 17) : between(8, 11));

// ---------------------------------------------------------------- dịch vụ (không bắt buộc)
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal']);
/** Tên máy trong URL (không kèm tài khoản / mật khẩu); URL hỏng thì trả chuỗi rỗng. */
function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
const isLocalHost = (host) => LOCAL_HOSTS.has(host);
async function callService(label, url, options) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(120_000) });
    const body = await res.json().catch(() => ({}));
    console.log(`   ${label}: ${res.ok ? body.message ?? 'OK' : `lỗi ${res.status} ${body.message ?? ''}`}`);
    return res.ok;
  } catch {
    console.log(`   ${label}: service chưa chạy, bỏ qua.`);
    return false;
  }
}

// ---------------------------------------------------------------- xóa dữ liệu mẫu
async function resetSampleData() {
  const courses = await prisma.courses.findMany({ where: { course_code: { in: COURSES.map((c) => c.code) } }, select: { id: true, title: true } });
  const ids = courses.map((c) => c.id);
  if (ids.length) {
    const workspaces = await prisma.workspaces.findMany({ where: { course_id: { in: ids } }, select: { id: true } });
    const workspaceIds = workspaces.map((w) => w.id);
    await prisma.chat_Messages.deleteMany({ where: { OR: [{ workspace_id: { in: workspaceIds } }, { conversation: { workspace_id: { in: workspaceIds } } }] } });
    await prisma.direct_Conversations.deleteMany({ where: { workspace_id: { in: workspaceIds } } });
    await prisma.workspaces.deleteMany({ where: { id: { in: workspaceIds } } });
    await prisma.activity_Logs.deleteMany({ where: { course_id: { in: ids } } });
    // Câu trả lời quiz chặn xóa câu hỏi (onDelete: Restrict): xóa lượt làm (kèm câu trả lời) trước.
    await prisma.quiz_Attempts.deleteMany({ where: { quiz: { course_id: { in: ids } } } });
    await prisma.notifications.deleteMany({ where: { OR: ids.map((id) => ({ link_url: { contains: id } })) } });
    await prisma.courses.deleteMany({ where: { id: { in: ids } } });
  }
  const students = await prisma.users.deleteMany({ where: { email: { endsWith: `@${SAMPLE_EMAIL_DOMAIN}` } } });
  let instructors = 0;
  for (const info of INSTRUCTORS) {
    const user = await prisma.users.findFirst({ where: { email: info.email }, include: { _count: { select: { instructed_courses: true } } } });
    if (user && !user._count.instructed_courses) {
      await prisma.users.delete({ where: { id: user.id } });
      instructors++;
    }
  }
  const category = await prisma.categories.findFirst({ where: { slug: NEW_CATEGORY.slug }, include: { _count: { select: { courses: true } } } });
  if (category && category._count.courses === 0) await prisma.categories.delete({ where: { id: category.id } });
  console.log(`Đã xóa ${courses.length} khóa mẫu, ${students.count} sinh viên mẫu, ${instructors} giảng viên mẫu.`);
}

// ---------------------------------------------------------------- người dùng
async function ensureUsers() {
  const instructorHash = await bcrypt.hash(INSTRUCTOR_PASSWORD, 10);
  const studentHash = await bcrypt.hash(STUDENT_PASSWORD, 10);
  const instructors = {};
  for (const info of INSTRUCTORS) {
    instructors[info.email] = (await prisma.users.findFirst({ where: { email: info.email } })) ?? await prisma.users.create({
      data: {
        email: info.email,
        instructor_code: info.code,
        password_hash: instructorHash,
        full_name: info.full_name,
        role: 'INSTRUCTOR',
        is_verified: true,
        instructor_status: 'APPROVED',
        department: info.department,
        academic_title: info.academic_title,
        specialization: info.specialization,
        bio: info.bio,
        avatar_url: info.avatar_url,
        first_login_completed: true,
        instructor: { create: { instructor_code: info.code, department: info.department, academic_title: info.academic_title, specialization: info.specialization, bio: info.bio } },
      },
    });
  }
  for (const email of ['giangvien@lms.edu.vn', 'triettran@lms.edu.vn']) {
    const user = await prisma.users.findFirst({ where: { email } });
    if (!user) throw new Error(`Chưa có tài khoản ${email}. Chạy \`npm run db:seed\` trước.`);
    instructors[email] = user;
  }

  const students = [];
  for (const info of STUDENTS) {
    const user = await prisma.users.create({
      data: {
        email: info.email,
        student_code: info.code,
        password_hash: studentHash,
        full_name: info.full_name,
        role: 'STUDENT',
        is_verified: true,
        must_change_password: false,
        first_login_completed: true,
        student: { create: { student_code: info.code, major: info.major, class_name: info.class_name } },
      },
    });
    students.push({ ...info, user });
  }
  for (const base of BASE_STUDENTS) {
    const user = await prisma.users.findFirst({ where: { student_code: base.code } });
    if (user) students.push({ code: base.code, full_name: user.full_name, trait: base.trait, user, base: true });
  }
  return { instructors, students };
}

/** Sinh viên mẫu học 2–3 trong 4 khóa; sinh viên có sẵn được xếp cố định để dễ demo. */
function enrollmentPlan(students) {
  const plan = COURSES.map(() => []);
  const sample = students.filter((s) => !s.base);
  sample.forEach((student, index) => {
    const picks = new Set([index % 4, (index + 1) % 4]);
    if (index % 3 === 0) picks.add((index + 2) % 4);
    for (const courseIndex of picks) plan[courseIndex].push(student);
  });
  const fixed = { 22692271: ['IT3090', 'DS1010'], 22692273: ['DS1010', 'NT1050'], 22692274: ['IT3090', 'SE2020'] };
  for (const student of students.filter((s) => s.base)) {
    for (const code of fixed[student.code] ?? []) plan[COURSES.findIndex((c) => c.code === code)].push(student);
  }
  return plan;
}

// ---------------------------------------------------------------- nội dung khóa học
async function createCourse(spec, instructor, categories) {
  const startLocal = todayLocal + spec.startOffsetDays * DAY;
  const course = await prisma.courses.create({
    data: {
      instructor_id: instructor.id,
      category_id: categories[spec.categorySlug].id,
      title: spec.title,
      course_code: spec.code,
      description: spec.description,
      thumbnail_url: spec.thumbnail,
      status: 'PUBLISHED',
      level: spec.level,
      start_date: instant(startLocal, 0),
      end_date: instant(startLocal + 97 * DAY, 23.99),
      created_at: instant(startLocal - 14 * DAY, 9),
    },
  });

  const lessons = [];
  const topics = [];
  for (const [index, lesson] of spec.lessons.entries()) {
    lessons.push(await prisma.lessons.create({
      data: {
        course_id: course.id,
        title: lesson.title,
        summary: lesson.summary,
        content: lesson.html.trim(),
        order_index: index + 1,
        is_preview: index === 0,
        created_at: instant(startLocal + index * LESSON_RELEASE_EVERY_DAYS - 2 * DAY, 10),
      },
    }));
    topics.push(await prisma.course_Question_Topics.create({ data: { course_id: course.id, name: lesson.title, code: `B${index + 1}`, order_index: index } }));
  }
  // Mỗi bài gắn với chủ đề cùng tên: đơn vị kiến thức của mức thành thạo và lộ trình gợi ý.
  await prisma.lesson_Topics.createMany({ data: lessons.map((lesson, index) => ({ lesson_id: lesson.id, topic_id: topics[index].id })) });

  const quizzes = [];
  for (const quizSpec of spec.quizzes) {
    const dueAt = instant(startLocal + quizSpec.dueDay * DAY, 23.99);
    const openAt = instant(startLocal + quizSpec.openDay * DAY, 7);
    const lessonId = lessons[quizSpec.lessons.at(-1)].id;
    const quiz = await prisma.quizzes.create({
      data: {
        course_id: course.id,
        lesson_id: lessonId,
        title: quizSpec.title,
        time_limit: quizSpec.timeLimit,
        pass_percentage: 60,
        quiz_type: 'REGULAR',
        status: 'PUBLISHED',
        current_version: 1,
        total_points: quizSpec.questions.length,
        allow_retake: true,
        max_attempts: 2,
        result_visibility: 'FULL_REVIEW',
        start_date: openAt,
        due_date: dueAt,
        created_at: instant(startLocal + quizSpec.openDay * DAY - 2 * DAY, 15),
      },
    });
    const questions = [];
    for (const [index, q] of quizSpec.questions.entries()) {
      const type = q.type ?? 'SINGLE_CHOICE';
      const options = type === 'SINGLE_CHOICE' ? normalizeOptions(q.options) : [];
      const answerKey = legacyAnswerKey(type, q.answer, options);
      questions.push(await prisma.questions.create({
        data: {
          quiz_id: quiz.id,
          content: q.content,
          type,
          options,
          interaction_config: {},
          answer_key: answerKey,
          grading_config: {},
          correct_answer: legacyCorrectAnswer(answerKey),
          explanation: q.explanation,
          points: 1,
          order_index: index,
          topic_id: topics[q.topic].id,
          difficulty: index % 3 === 2 ? 'HARD' : index % 3 === 1 ? 'MEDIUM' : 'EASY',
        },
      }));
    }
    // Ảnh chụp đề (giống buildQuizVersionSnapshot ở lms-api): lượt làm luôn gắn với phiên bản đề đã giao.
    const version = await prisma.quiz_Versions.create({
      data: {
        quiz_id: quiz.id,
        version: 1,
        created_by: instructor.id,
        change_reason: 'Công bố bài kiểm tra',
        snapshot: {
          schemaVersion: 1,
          settings: { title: quiz.title, time_limit: quiz.time_limit, pass_percentage: 60, quiz_type: 'REGULAR', shuffle_options: false, shuffle_questions: false, question_limit: null },
          questions: questions.map((question) => ({
            id: question.id, content: question.content, content_blocks: null, type: question.type, options: question.options,
            interaction_config: {}, answer_key: question.answer_key, grading_config: {}, correct_answer: question.correct_answer,
            explanation: question.explanation, points: 1, order_index: question.order_index,
          })),
        },
      },
    });
    const assessment = await prisma.assessments.create({
      data: { course_id: course.id, quiz_id: quiz.id, title: quiz.title, type: 'REGULAR', max_score: 10, weight: 15, due_date: dueAt },
    });
    await prisma.calendar_Events.create({
      data: {
        course_id: course.id, created_by: instructor.id, title: `Hạn làm Quiz: ${quiz.title}`, description: `Bài kiểm tra trắc nghiệm (${quiz.time_limit} phút)`,
        event_type: 'QUIZ_DEADLINE', start_time: dueAt, end_time: dueAt, is_mandatory: true, metadata: { quiz_id: quiz.id, time_limit: quiz.time_limit, due_date: dueAt },
      },
    });
    quizzes.push({ ...quiz, spec: quizSpec, questions, version, assessment, openDay: quizSpec.openDay, dueDay: quizSpec.dueDay, dueAt, lessonId });
  }

  const assignments = [];
  for (const assignmentSpec of spec.assignments) {
    const dueAt = instant(startLocal + assignmentSpec.dueDay * DAY, 23.99);
    const assignment = await prisma.assignments.create({
      data: {
        course_id: course.id,
        lesson_id: lessons[assignmentSpec.lessonIndex].id,
        title: assignmentSpec.title,
        description: assignmentSpec.description,
        max_score: 10,
        weight: assignmentSpec.weight,
        due_date: dueAt,
        created_at: instant(startLocal + Math.max(0, assignmentSpec.dueDay - 14) * DAY, 9),
      },
    });
    const assessment = await prisma.assessments.create({
      data: { course_id: course.id, assignment_id: assignment.id, title: assignment.title, type: 'ASSIGNMENT', max_score: 10, weight: assignmentSpec.weight, due_date: dueAt },
    });
    await prisma.calendar_Events.create({
      data: {
        course_id: course.id, created_by: instructor.id, title: `Hạn nộp: ${assignment.title}`, description: assignmentSpec.description.slice(0, 300),
        event_type: 'ASSIGNMENT_DEADLINE', start_time: dueAt, end_time: dueAt, is_mandatory: true, metadata: { assignment_id: assignment.id },
      },
    });
    assignments.push({ ...assignment, assessment, dueDay: assignmentSpec.dueDay, dueAt });
  }

  // Buổi học trực tuyến hằng tuần suốt 14 tuần (đã qua và sắp tới).
  await prisma.calendar_Events.createMany({
    data: Array.from({ length: 14 }, (_, week) => ({
      course_id: course.id,
      created_by: instructor.id,
      title: `Buổi ${week + 1}: ${spec.lessons[Math.min(week, spec.lessons.length - 1)].title}`,
      description: week < spec.lessons.length ? 'Giảng bài và giải đáp thắc mắc.' : 'Ôn tập, giải đáp đồ án.',
      event_type: 'CLASS_SESSION',
      start_time: instant(startLocal + week * 7 * DAY + 2 * DAY, 19),
      end_time: instant(startLocal + week * 7 * DAY + 2 * DAY, 21),
      meeting_url: `https://meet.jit.si/lms-${spec.code.toLowerCase()}`,
      is_mandatory: false,
    })),
  });

  return { course, spec, instructor, startLocal, today: Math.round((todayLocal - startLocal) / DAY), lessons, quizzes, assignments };
}

/** Workspace của lớp giống provisionCourseWorkspace + syncCourseMembership ở lms-api. */
async function createWorkspace(ctx, members) {
  const { course, instructor, startLocal } = ctx;
  const workspace = await prisma.workspaces.create({
    data: {
      name: course.title,
      description: `Không gian cộng tác của khóa học "${course.title}"`,
      course_id: course.id,
      created_by: instructor.id,
      workspace_type: 'COURSE_GROUP',
      jitsi_room_code: `LMS_Course_${ctx.spec.code}`,
      created_at: instant(startLocal - 14 * DAY, 9),
      members: { create: [{ user_id: instructor.id, role: 'OWNER', contribution_points: 10 }, ...members.map((m, i) => ({ user_id: m.user.id, role: i === 0 ? 'DEPUTY' : 'MEMBER' }))] },
      channels: { create: { name: 'chung', description: 'Kênh thảo luận chung của lớp học', type: 'TEXT', is_default: true } },
      canvas: { create: { title: `Bảng trắng - ${course.title}`, canvas_data: { objects: [], version: '1.0' }, last_modified_by: instructor.id } },
      notes: { create: { author_id: instructor.id, title: 'Ghi chú lớp học', content: `<h2>Chào mừng đến với lớp học "${course.title}"!</h2><p>Kênh này dùng để trao đổi bài tập, chia việc nhóm và hỏi đáp.</p>` } },
    },
    include: { channels: true },
  });
  const conversation = await prisma.direct_Conversations.create({
    data: {
      type: 'GROUP',
      title: course.title,
      created_by: instructor.id,
      workspace_id: workspace.id,
      members: { create: [{ user_id: instructor.id, role: 'OWNER' }, ...members.map((m) => ({ user_id: m.user.id, role: 'MEMBER' }))] },
    },
  });
  return { workspace, channel: workspace.channels[0], conversation };
}

// ---------------------------------------------------------------- mô phỏng một sinh viên trong một khóa
function personaFor(student, courseIndex) {
  if (student.trait === 'MOI_VAO') return 'MOI_VAO';
  const drift = DRIFT[student.trait];
  return drift.length && chance(courseIndex === 0 ? 0.15 : 0.22) ? pick(drift) : student.trait;
}

async function simulate(ctx, student, personaKey, collab) {
  const persona = PERSONAS[personaKey];
  const { course, startLocal, today, lessons, quizzes, assignments, instructor } = ctx;
  const user = student.user;
  const enrollDay = persona.lateEnrollment ? today - ENROLL_LATE_DAYS : -Math.round(between(2, 10));
  const enrolledAt = instant(startLocal + enrollDay * DAY, between(8, 22));
  const stopDay = persona.stopDay ?? Infinity;

  const logs = [];
  const stats = new Map();
  const statFor = (date) => {
    const key = dateKey(localDayOf(date));
    if (!stats.has(key)) stats.set(key, { date: new Date(key), events: 0, active_minutes: 0, video_seconds: 0, lesson_views: 0, lessons_completed: 0, materials_opened: 0, quiz_starts: 0, quiz_submits: 0, assignment_submits: 0, collab_actions: 0, ai_questions: 0 });
    return stats.get(key);
  };
  /** Ghi log và cộng thống kê ngày đúng như dailyIncrementFor của analytics-service. */
  const log = (eventType, entityType, entityId, at, metadata = {}) => {
    if (at.getTime() > now) return false;
    logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: eventType, entity_type: entityType, entity_id: entityId, metadata: { ...metadata, sample: true }, created_at: at });
    const day = statFor(at);
    const counters = {
      LESSON_VIEW: ['events', 'lesson_views'], LESSON_COMPLETE: ['events', 'lessons_completed'], QUIZ_START: ['events', 'quiz_starts'],
      QUIZ_SUBMIT: ['events', 'quiz_submits'], ASSIGNMENT_SUBMIT: ['events', 'assignment_submits'], COURSE_VIEW: ['events'],
      MESSAGE_SENT: ['events', 'collab_actions'], TASK_COMPLETED: ['events', 'collab_actions'],
    }[eventType] ?? [];
    for (const counter of counters) day[counter] += 1;
    return true;
  };

  const deadlines = [...quizzes.map((q) => q.dueDay), ...assignments.map((a) => a.dueDay)];
  const completed = new Map(); // lesson index -> thời điểm hoàn thành
  const accuracy = between(...persona.accuracy);

  // 1. Học bài theo ngày
  for (let d = Math.max(0, enrollDay); d <= today && d <= stopDay; d++) {
    const near = deadlines.some((due) => due - d >= 0 && due - d <= 3);
    if (!chance(persona.active(near, d))) continue;
    const at = instant(startLocal + d * DAY, studyHour());
    if (at.getTime() > now) continue;
    const minutes = Math.round(between(...persona.minutes));
    statFor(at).active_minutes += minutes;
    log('COURSE_VIEW', 'COURSE', course.id, at);
    const released = lessons.map((_, i) => i).filter((i) => i * LESSON_RELEASE_EVERY_DAYS <= d);
    const target = released.find((i) => !completed.has(i)) ?? (completed.size ? pick([...completed.keys()]) : null);
    if (target === null || target === undefined) continue;
    log('LESSON_VIEW', 'LESSON', lessons[target].id, new Date(at.getTime() + 60_000));
    if (!completed.has(target) && chance(persona.complete)) {
      const doneAt = new Date(at.getTime() + minutes * 60_000 * 0.8);
      if (log('LESSON_COMPLETE', 'LESSON', lessons[target].id, doneAt)) completed.set(target, doneAt);
    }
    if (collab && chance(persona.chat)) {
      const sentAt = new Date(at.getTime() + minutes * 30_000);
      if (log('MESSAGE_SENT', 'WORKSPACE', collab.workspace.id, sentAt)) collab.messages.push({ user_id: user.id, at: sentAt });
    }
  }

  // 2. Quiz
  const attempts = [];
  const answers = [];
  const grades = [];
  for (const quiz of quizzes) {
    if (quiz.openDay > today) continue;
    const isOpen = quiz.dueDay >= today;
    const firstDay = Math.max(quiz.openDay, enrollDay);
    const lastDay = Math.min(isOpen ? today : quiz.dueDay, stopDay);
    if (lastDay < firstDay || !chance(isOpen ? persona.openQuiz : persona.pastQuiz)) continue;
    let day = persona.quizLastDay ? lastDay : Math.min(lastDay, firstDay + Math.round(between(...(persona.quizDelay ?? [0, 3]))));
    let skill = personaKey === 'GIAM_DAN' && quiz.openDay > 20 ? accuracy - 0.12 : accuracy;
    let best = 0;
    for (let attemptNo = 1; attemptNo <= 2; attemptNo++) {
      const startedAt = instant(startLocal + day * DAY, persona.quizLastDay ? between(20, 23.3) : studyHour());
      if (startedAt.getTime() > now) break;
      const submittedAt = new Date(startedAt.getTime() + between(0.4, 0.9) * quiz.time_limit * 60_000);
      const attemptId = randomUUID();
      let correct = 0;
      for (const question of quiz.questions) {
        const right = chance(Math.min(0.98, Math.max(0.05, skill)));
        let payload;
        if (question.type === 'TRUE_FALSE') {
          const expected = question.answer_key.value;
          payload = { value: right ? expected : expected === 'true' ? 'false' : 'true' };
        } else {
          const expected = question.answer_key.optionId;
          payload = { optionId: right ? expected : pick(question.options.map((o) => o.id).filter((id) => id !== expected)) };
        }
        if (right) correct++;
        answers.push({ attempt_id: attemptId, question_id: question.id, answer_payload: payload, auto_score: right ? 1 : 0, final_score: right ? 1 : 0, is_correct: right, graded_at: submittedAt, created_at: startedAt });
      }
      const score = Math.round((correct / quiz.questions.length) * 100) / 10;
      const passed = score >= 6;
      attempts.push({
        id: attemptId, user_id: user.id, quiz_id: quiz.id, quiz_version_id: quiz.version.id, selected_question_ids: quiz.questions.map((q) => q.id),
        score, total_correct: correct, is_passed: passed, earned_points: correct, total_points: quiz.questions.length, provisional_score: score,
        status: 'COMPLETED', started_at: startedAt, submitted_at: submittedAt, finished_at: submittedAt,
      });
      log('QUIZ_START', 'QUIZ', quiz.id, startedAt, { attempt_id: attemptId });
      log('QUIZ_SUBMIT', 'QUIZ', quiz.id, submittedAt, { attempt_id: attemptId });
      logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: 'QUIZ_GRADED', entity_type: 'QUIZ', entity_id: quiz.id, metadata: { attempt_id: attemptId, score, is_passed: passed, sample: true }, created_at: new Date(submittedAt.getTime() + 2000) });
      best = Math.max(best, score);
      // Đạt quiz gắn với bài học thì bài đó được tính hoàn thành (syncGradebookAndProgress ở lms-api).
      if (passed && quiz.lessonId) {
        const lessonIndex = lessons.findIndex((l) => l.id === quiz.lessonId);
        if (!completed.has(lessonIndex)) completed.set(lessonIndex, submittedAt);
      }
      // Trượt thì sinh viên chăm chỉ / nước rút làm lại vào hôm sau.
      if (passed || !['KHA', 'NUOC_RUT', 'GIOI'].includes(personaKey) || day + 1 > lastDay) break;
      day += 1;
      skill += 0.15;
    }
    if (attempts.some((a) => a.quiz_id === quiz.id)) {
      grades.push({ assessment_id: quiz.assessment.id, user_id: user.id, score: best, feedback: `Chấm tự động: ${best}/10.`, graded_at: attempts.filter((a) => a.quiz_id === quiz.id).at(-1).submitted_at });
    }
  }

  // 3. Bài tập
  const submissions = [];
  for (const assignment of assignments) {
    const isOpen = assignment.dueAt.getTime() > now;
    if (enrollDay > assignment.dueDay || !chance(isOpen ? persona.openWork : persona.pastWork)) continue;
    let submittedAt = new Date(assignment.dueAt.getTime() + between(...persona.submitHours) * HOUR);
    if (localDayOf(submittedAt) > startLocal + stopDay * DAY) continue;
    if (submittedAt.getTime() > now) {
      if (isOpen) continue;
      submittedAt = new Date(now - between(2, 30) * HOUR);
    }
    const late = submittedAt.getTime() > assignment.dueAt.getTime();
    const gradedAt = new Date(assignment.dueAt.getTime() + 3 * DAY + 10 * HOUR);
    const graded = !isOpen && gradedAt.getTime() <= now;
    const score = graded ? Math.max(0, round1(between(...persona.score) - (late ? 0.5 : 0))) : null;
    const feedback = graded ? pick(score >= 8 ? FEEDBACK.high : score >= 6 ? FEEDBACK.mid : FEEDBACK.low) : null;
    submissions.push({
      assignment_id: assignment.id, user_id: user.id, content: pick(SUBMISSION_TEXT), status: graded ? 'GRADED' : late ? 'LATE' : 'SUBMITTED',
      score, feedback, submitted_at: submittedAt, first_submitted_at: submittedAt, graded_at: graded ? gradedAt : null, graded_by: graded ? instructor.id : null,
    });
    log('ASSIGNMENT_SUBMIT', 'ASSIGNMENT', assignment.id, submittedAt, { is_late: late });
    if (graded) {
      grades.push({ assessment_id: assignment.assessment.id, user_id: user.id, score, feedback, graded_at: gradedAt, graded_by: instructor.id });
      logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: 'ASSIGNMENT_GRADED', entity_type: 'ASSIGNMENT', entity_id: assignment.id, metadata: { score, max_score: 10, graded_by: instructor.id, sample: true }, created_at: gradedAt });
    }
  }

  // 4. Lưu
  const lastActivity = logs.reduce((latest, item) => (item.created_at > latest ? item.created_at : latest), enrolledAt);
  await prisma.enrollments.create({
    data: { user_id: user.id, course_id: course.id, enrollment_source: student.base ? 'INSTRUCTOR' : 'SELF', enrolled_by: student.base ? instructor.id : null, enrolled_at: enrolledAt, last_accessed_at: lastActivity },
  });
  if (completed.size) await prisma.lesson_Completions.createMany({ data: [...completed].map(([index, at]) => ({ user_id: user.id, lesson_id: lessons[index].id, completed_at: at })) });
  if (attempts.length) {
    await prisma.quiz_Attempts.createMany({ data: attempts });
    await prisma.quiz_Attempt_Answers.createMany({ data: answers });
  }
  if (submissions.length) await prisma.assignment_Submissions.createMany({ data: submissions });
  if (grades.length) await prisma.grades.createMany({ data: grades });
  if (logs.length) await prisma.activity_Logs.createMany({ data: logs });
  if (stats.size) await prisma.learning_Daily_Stats.createMany({ data: [...stats.values()].map((row) => ({ ...row, user_id: user.id, course_id: course.id })) });

  // Tiến độ = (bài đã hoàn thành + bài tập đã nộp + quiz đã làm) / tổng mục (course-progress.utils.ts).
  const total = lessons.length + assignments.length + quizzes.length;
  const done = completed.size + submissions.length + new Set(attempts.map((a) => a.quiz_id)).size;
  await prisma.enrollments.update({
    where: { user_id_course_id: { user_id: user.id, course_id: course.id } },
    data: { progress_percentage: Math.min(100, Math.round((done / total) * 100)) },
  });
  return { personaKey, activeDays: stats.size, attempts: attempts.length, submissions: submissions.length, lastActivity };
}

/** Công việc Kanban và tin nhắn nhóm (sau khi biết ai còn hoạt động). */
async function finishCollaboration(ctx, collab, members) {
  const { course, startLocal, today, instructor, spec } = ctx;
  const active = members.filter((m) => !['BO_HOC', 'MOI_VAO'].includes(m.persona));
  const statuses = ['DONE', 'DONE', 'REVIEW', 'IN_PROGRESS', 'IN_PROGRESS', 'TODO'];
  const taskLogs = [];
  const statsPlus = new Map();
  for (const [index, title] of spec.tasks.entries()) {
    const assignee = active.length ? active[index % active.length] : null;
    const status = statuses[index] ?? 'TODO';
    const completedAt = status === 'DONE' ? instant(startLocal + Math.min(today - 1, 12 + index * 6) * DAY, between(19, 22)) : null;
    await prisma.workspace_Tasks.create({
      data: {
        workspace_id: collab.workspace.id, title, status, priority: index < 2 ? 'HIGH' : index < 4 ? 'MEDIUM' : 'LOW', assignee_id: assignee?.user.id ?? null,
        created_by: instructor.id, order_index: index, completed_at: completedAt, due_date: instant(startLocal + (14 + index * 6) * DAY, 23.99),
        created_at: instant(startLocal + 3 * DAY, 10),
      },
    });
    if (completedAt && assignee) {
      taskLogs.push({ id: randomUUID(), event_id: randomUUID(), user_id: assignee.user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: 'TASK_COMPLETED', entity_type: 'WORKSPACE', entity_id: collab.workspace.id, metadata: { task_title: title, sample: true }, created_at: completedAt });
      const key = `${assignee.user.id}|${dateKey(localDayOf(completedAt))}`;
      statsPlus.set(key, (statsPlus.get(key) ?? 0) + 1);
    }
  }
  if (taskLogs.length) await prisma.activity_Logs.createMany({ data: taskLogs });
  for (const [key, count] of statsPlus) {
    const [userId, date] = key.split('|');
    await prisma.learning_Daily_Stats.upsert({
      where: { user_id_course_id_date: { user_id: userId, course_id: course.id, date: new Date(date) } },
      create: { user_id: userId, course_id: course.id, date: new Date(date), events: count, collab_actions: count },
      update: { events: { increment: count }, collab_actions: { increment: count } },
    });
  }

  const lines = [
    { user_id: instructor.id, at: instant(startLocal, 8), message: `Chào cả lớp! Đây là kênh chung của học phần "${course.title}". Các em trao đổi bài và chia việc nhóm ở đây nhé.` },
    ...collab.messages.map((m, i) => ({ ...m, message: spec.chat[i % spec.chat.length] })),
    { user_id: instructor.id, at: instant(startLocal + ctx.assignments[0].dueDay * DAY - 2 * DAY, 9), message: `Nhắc các em: hạn nộp "${ctx.assignments[0].title}" là 23:59 ngày kia.` },
  ].filter((m) => m.at.getTime() <= now).sort((a, b) => a.at - b.at);
  let last = null;
  for (const line of lines) {
    last = await prisma.chat_Messages.create({
      data: { workspace_id: collab.workspace.id, channel_id: collab.channel.id, conversation_id: collab.conversation.id, user_id: line.user_id, message: line.message, sent_at: line.at },
    });
  }
  if (last) await prisma.direct_Conversations.update({ where: { id: collab.conversation.id }, data: { last_message_id: last.id, last_activity_at: last.sent_at } });
}

// ---------------------------------------------------------------- main
async function main() {
  if (reset) return resetSampleData();

  const existing = await prisma.courses.findFirst({ where: { course_code: { in: COURSES.map((c) => c.code) } } });
  if (existing) {
    console.log(`Dữ liệu mẫu đã có (khóa ${existing.course_code}). Chạy \`npm run seed:sample:reset\` trước nếu muốn tạo lại.`);
    return;
  }
  const categories = {};
  for (const slug of ['tri-tue-nhan-tao', 'kien-truc-he-thong', 'lap-trinh-web']) {
    categories[slug] = await prisma.categories.findFirst({ where: { slug } });
    if (!categories[slug]) throw new Error(`Thiếu danh mục ${slug}. Chạy \`npm run db:seed\` trước.`);
  }
  categories[NEW_CATEGORY.slug] = (await prisma.categories.findFirst({ where: { slug: NEW_CATEGORY.slug } })) ?? await prisma.categories.create({ data: NEW_CATEGORY });

  console.log('Tạo tài khoản...');
  const { instructors, students } = await ensureUsers();
  const plan = enrollmentPlan(students);
  const report = [];

  for (const [courseIndex, spec] of COURSES.entries()) {
    console.log(`Khóa ${spec.code} - ${spec.title}`);
    const ctx = await createCourse(spec, instructors[spec.instructorEmail], categories);
    const members = plan[courseIndex].map((student) => ({ ...student, persona: personaFor(student, courseIndex) }));
    const collab = { ...(await createWorkspace(ctx, members)), messages: [] };
    const counts = {};
    for (const member of members) {
      const result = await simulate(ctx, member, member.persona, collab);
      counts[result.personaKey] = (counts[result.personaKey] ?? 0) + 1;
    }
    await finishCollaboration(ctx, collab, members);
    console.log(`   ${members.length} sinh viên:`, counts);
    report.push({ ...ctx, members });
  }

  console.log('\nĐồng bộ với các service (nếu đang chạy):');
  const aiBase = (process.env.AI_SERVICE_INTERNAL_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
  const analyticsBase = (process.env.ANALYTICS_INTERNAL_URL || 'http://127.0.0.1:5003/api').replace(/\/$/, '');
  // Seed vào DB không nằm trên máy này (ví dụ DB Railway) thì service ở máy đọc một DB khác: gọi reindex /
  // tính lại ở đó không đưa được khóa vừa tạo vào Qdrant của bản deploy, còn service trên Railway thì không gọi
  // được từ ngoài. Bỏ qua và chỉ cách làm trên web deploy, thay vì báo "bỏ qua" như thể chỉ là service chưa bật.
  const dbHost = hostOf(process.env.DATABASE_URL);
  const remoteDb = !isLocalHost(dbHost);
  const skipAi = remoteDb && isLocalHost(hostOf(aiBase));
  const skipAnalytics = remoteDb && isLocalHost(hostOf(analyticsBase));
  for (const { course, instructor } of report) {
    if (!skipAi) {
      await callService(`ai-service ${course.course_code}`, `${aiBase}/internal/reindex`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Token': process.env.INTERNAL_SERVICE_TOKEN || '' }, body: JSON.stringify({ course_id: course.id }),
      });
    }
    if (!skipAnalytics) {
      const token = jwt.sign({ id: instructor.id, role: instructor.role }, process.env.JWT_SECRET, { expiresIn: '10m' });
      await callService(`analytics-service ${course.course_code}`, `${analyticsBase}/analytics/courses/${course.id}/recompute`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    }
  }
  if (skipAi || skipAnalytics) {
    console.log(`   DB nằm ở ${dbHost}, không phải máy này: service chạy ở máy không đọc DB đó nên không gọi.`);
    if (skipAi) {
      console.log('   ⚠ Nội dung 4 khóa CHƯA có trong Qdrant, AI Tutor / tìm kiếm sẽ báo không tìm thấy tài liệu.');
      console.log('     Đăng nhập Admin trên web deploy → /admin → tab AI → "Lập chỉ mục lại".');
      console.log('     (Hoặc đặt AI_SERVICE_INTERNAL_URL + INTERNAL_SERVICE_TOKEN trỏ tới ai-service đọc cùng DB này rồi chạy lại.)');
    }
    if (skipAnalytics) {
      console.log('   Engagement / nguy cơ chưa tính: bấm "Tính lại" trong tab Phân tích học tập của từng khóa, hoặc chờ job ban đêm.');
    }
  }

  console.log('\nXong. Tài khoản đăng nhập:');
  console.log(`   Giảng viên: ${INSTRUCTORS.map((i) => i.email).join(', ')}, giangvien@lms.edu.vn, triettran@lms.edu.vn / ${INSTRUCTOR_PASSWORD}`);
  console.log(`   Sinh viên : MSSV ${STUDENTS[0].code} … ${STUDENTS.at(-1).code} (hoặc <MSSV>@${SAMPLE_EMAIL_DOMAIN}) / ${STUDENT_PASSWORD}`);
  console.log('   Sinh viên demo có sẵn 22692271 (Nguyễn Văn An) đã được ghi danh vào IT3090 và DS1010.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
