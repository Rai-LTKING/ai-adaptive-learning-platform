import {
  PrismaClient,
  Role,
  CourseStatus,
  CourseLevel,
  QuestionType,
  EnrollmentStatus,
  QuizType,
  SubmissionStatus,
  AssessmentType,
  WorkspaceRole,
  WorkspaceType,
  MemberStatus,
  ChannelType,
  TaskStatus,
  TaskPriority,
  ConversationType,
  MessageType,
  NotificationType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * Concise, realistic sample data for local development and manual testing.
 * Keeps the exact accounts referenced by the login page's "Điền mẫu" (autofill)
 * buttons (apps/web/app/login/page.tsx) so quick sign-in always works:
 *   - Admin:        admin@lms.edu.vn / Admin@123456
 *   - Instructor:   giangvien@lms.edu.vn / Giangvien@123456
 *   - Student:      MSSV 22692271 / Sinhvien@123456
 *   - First login:  MSSV 22692272 / 123456789 (must_change_password flow)
 */
async function main() {
  // Seed XÓA SẠCH dữ liệu rồi tạo dữ liệu mẫu: không bao giờ chạy trên môi trường production
  // (trừ khi cố ý đặt ALLOW_SEED=1, ví dụ dựng máy demo mới).
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED !== '1') {
    throw new Error('Từ chối seed khi NODE_ENV=production (seed xóa toàn bộ dữ liệu). Đặt ALLOW_SEED=1 nếu thật sự muốn.');
  }
  console.log('🌱 [SEED] Dọn dẹp dữ liệu cũ và khởi tạo dữ liệu mẫu...');

  // 1. Xóa dữ liệu cũ theo đúng thứ tự phụ thuộc khóa ngoại
  await prisma.poll_Votes.deleteMany({});
  await prisma.poll_Options.deleteMany({});
  await prisma.polls.deleteMany({});
  await prisma.chat_Messages.deleteMany({});
  await prisma.direct_Conversation_Members.deleteMany({});
  await prisma.direct_Conversations.deleteMany({});
  await prisma.workspace_Tasks.deleteMany({});
  await prisma.shared_Notes.deleteMany({});
  await prisma.workspace_Canvas.deleteMany({});
  await prisma.workspace_Channels.deleteMany({});
  await prisma.workspace_Members.deleteMany({});
  await prisma.workspaces.deleteMany({});

  await prisma.notifications.deleteMany({});
  await prisma.otp_Codes.deleteMany({});
  await prisma.activity_Logs.deleteMany({});
  await prisma.quiz_Attempts.deleteMany({});
  await prisma.questions.deleteMany({});
  await prisma.quizzes.deleteMany({});
  await prisma.lesson_Completions.deleteMany({});
  await prisma.lessons.deleteMany({});
  await prisma.grades.deleteMany({});
  await prisma.assessments.deleteMany({});
  await prisma.assignment_Submissions.deleteMany({});
  await prisma.assignments.deleteMany({});
  await prisma.calendar_Events.deleteMany({});
  await prisma.enrollments.deleteMany({});
  await prisma.courses.deleteMany({});
  await prisma.categories.deleteMany({});
  await prisma.students.deleteMany({});
  await prisma.instructors.deleteMany({});
  await prisma.users.deleteMany({});

  console.log('🧹 Đã xóa sạch dữ liệu cũ.');

  const salt = await bcrypt.genSalt(10);
  const adminPasswordHash = await bcrypt.hash('Admin@123456', salt);
  const instructorPasswordHash = await bcrypt.hash('Giangvien@123456', salt);
  const studentPasswordHash = await bcrypt.hash('Sinhvien@123456', salt);
  const firstLoginPasswordHash = await bcrypt.hash('123456789', salt);

  // ---------------------------------------------------------------------------
  // 2. NGƯỜI DÙNG: 1 Admin, 2 Giảng viên, 8 Sinh viên
  // ---------------------------------------------------------------------------
  const admin = await prisma.users.create({
    data: {
      email: 'admin@lms.edu.vn',
      password_hash: adminPasswordHash,
      full_name: 'Quản Trị Viên Hệ Thống',
      role: Role.ADMIN,
      is_verified: true,
      instructor_status: 'APPROVED',
      avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    },
  });

  const instructor1 = await prisma.users.create({
    data: {
      email: 'giangvien@lms.edu.vn',
      instructor_code: 'GV202601',
      password_hash: instructorPasswordHash,
      full_name: 'TS. Nguyễn Văn Giảng',
      role: Role.INSTRUCTOR,
      is_verified: true,
      instructor_status: 'APPROVED',
      department: 'Khoa Công Nghệ Thông Tin',
      academic_title: 'Tiến sĩ',
      specialization: 'Kiến trúc Microservices, Cloud-Native & AI Adaptive Learning',
      bio: 'Phụ trách đề tài Nền tảng Học tập Thích ứng thông minh kết hợp AI.',
      avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
      instructor: {
        create: {
          instructor_code: 'GV202601',
          department: 'Khoa Công Nghệ Thông Tin',
          academic_title: 'Tiến sĩ',
          specialization: 'Kiến trúc Phần mềm & AI',
          bio: 'Giảng viên chuyên ngành CNTT.',
        },
      },
    },
  });

  const instructor2 = await prisma.users.create({
    data: {
      email: 'triettran@lms.edu.vn',
      instructor_code: 'GV202602',
      password_hash: instructorPasswordHash,
      full_name: 'TS. Trần Minh Triết',
      role: Role.INSTRUCTOR,
      is_verified: true,
      instructor_status: 'APPROVED',
      department: 'Khoa Kỹ Thuật Phần Mềm',
      academic_title: 'Tiến sĩ',
      specialization: 'Lập trình Web Fullstack & DevOps',
      bio: 'Phụ trách môn Lập trình Web hiện đại.',
      avatar_url: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80',
      instructor: {
        create: {
          instructor_code: 'GV202602',
          department: 'Khoa Kỹ Thuật Phần Mềm',
          academic_title: 'Tiến sĩ',
          specialization: 'Web Fullstack',
          bio: 'Giảng viên KTPM.',
        },
      },
    },
  });

  const studentSeeds = [
    { code: '22692271', email: 'sinhvien@lms.edu.vn', name: 'Nguyễn Văn An', major: 'Kỹ thuật Phần mềm', hash: studentPasswordHash, firstLogin: true },
    { code: '22692272', email: 'tranbinh@lms.edu.vn', name: 'Trần Thị Bình', major: 'Hệ thống Thông tin', hash: firstLoginPasswordHash, firstLogin: false },
    { code: '22692273', email: 'levancuong@lms.edu.vn', name: 'Lê Văn Cường', major: 'Khoa học Máy tính', hash: studentPasswordHash, firstLogin: true },
    { code: '22692274', email: 'hoangdung@lms.edu.vn', name: 'Phạm Hoàng Dũng', major: 'Kỹ thuật Phần mềm', hash: studentPasswordHash, firstLogin: true },
    { code: '22692275', email: 'thihem@lms.edu.vn', name: 'Hoàng Thị Em', major: 'Trí tuệ Nhân tạo', hash: studentPasswordHash, firstLogin: true },
    { code: '22692276', email: 'minhphuc@lms.edu.vn', name: 'Vũ Minh Phúc', major: 'Hệ thống Thông tin', hash: studentPasswordHash, firstLogin: true },
    { code: '22692277', email: 'thigiang@lms.edu.vn', name: 'Đặng Thị Giang', major: 'Khoa học Máy tính', hash: studentPasswordHash, firstLogin: true },
    { code: '22692278', email: 'vanhai@lms.edu.vn', name: 'Bùi Văn Hải', major: 'Kỹ thuật Phần mềm', hash: studentPasswordHash, firstLogin: true },
  ];

  const avatarPool = [
    'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1633332755192-727a05c4013d?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1500917293891-ef795e70e1f6?w=150&auto=format&fit=crop&q=80',
  ];

  const students = await Promise.all(
    studentSeeds.map((s, i) =>
      prisma.users.create({
        data: {
          student_code: s.code,
          email: s.email,
          password_hash: s.hash,
          full_name: s.name,
          role: Role.STUDENT,
          is_verified: true,
          must_change_password: !s.firstLogin,
          first_login_completed: s.firstLogin,
          avatar_url: avatarPool[i],
          student: { create: { student_code: s.code, major: s.major, class_name: `DH${18 + (i % 3)}${String.fromCharCode(65 + (i % 4))}` } },
        },
      })
    )
  );
  const [student1, student2, student3, student4, student5, student6, student7, student8] = students;

  console.log('👤 Đã tạo 1 Admin, 2 Giảng viên, 8 Sinh viên.');

  // ---------------------------------------------------------------------------
  // 3. DANH MỤC & KHÓA HỌC
  // ---------------------------------------------------------------------------
  const [catArch, catAI, catWeb] = await Promise.all([
    prisma.categories.create({ data: { name: 'Kiến Trúc Hệ Thống & Microservices', slug: 'kien-truc-he-thong', description: 'Thiết kế hệ thống phân tán, API, Cloud-Native.' } }),
    prisma.categories.create({ data: { name: 'Trí Tuệ Nhân Tạo & Dữ Liệu', slug: 'tri-tue-nhan-tao', description: 'Machine Learning, RAG, NLP và phân tích dữ liệu học tập.' } }),
    prisma.categories.create({ data: { name: 'Lập Trình Ứng Dụng Web', slug: 'lap-trinh-web', description: 'Phát triển ứng dụng web hiện đại full-stack.' } }),
  ]);

  const course1 = await prisma.courses.create({
    data: {
      instructor_id: instructor1.id,
      category_id: catArch.id,
      title: 'Kiến Trúc Microservices & Cloud-Native Systems',
      course_code: 'INT3306',
      description: 'Thiết kế và triển khai hệ thống microservices thực tế: API Gateway, Message Queue, Realtime Collaboration và container hóa.',
      thumbnail_url: 'https://images.unsplash.com/photo-1667372393119-3d4c48d07fc9?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.INTERMEDIATE,
      start_date: new Date('2026-08-03'),
      end_date: new Date('2026-11-15'),
    },
  });

  const course2 = await prisma.courses.create({
    data: {
      instructor_id: instructor1.id,
      category_id: catAI.id,
      title: 'Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng',
      course_code: 'AI4012',
      description: 'Xây dựng AI Tutor dựa trên RAG, mô hình dự đoán Dropout Risk và hệ thống gợi ý lộ trình học tập cá nhân hóa.',
      thumbnail_url: 'https://images.unsplash.com/photo-1620712943543-bcc4688e7485?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.ADVANCED,
      start_date: new Date('2026-08-10'),
      end_date: new Date('2026-11-20'),
    },
  });

  const course3 = await prisma.courses.create({
    data: {
      instructor_id: instructor2.id,
      category_id: catWeb.id,
      title: 'Lập Trình Web Hiện Đại Fullstack với Next.js',
      course_code: 'WEB204',
      description: 'Xây dựng ứng dụng web full-stack với Next.js, REST API, xác thực JWT và triển khai thực tế.',
      thumbnail_url: 'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.BEGINNER,
      start_date: new Date('2026-08-03'),
      end_date: new Date('2026-11-01'),
    },
  });

  console.log('📚 Đã tạo 3 danh mục và 3 khóa học.');

  // ---------------------------------------------------------------------------
  // 4. BÀI HỌC, QUIZ, BÀI TẬP, LỊCH HỌC — 1 bộ đầy đủ cho mỗi khóa học
  // ---------------------------------------------------------------------------
  async function seedCourseContent(course: typeof course1, prefix: string, lessonTitles: string[]) {
    const lessons = await Promise.all(
      lessonTitles.map((title, i) =>
        prisma.lessons.create({
          data: {
            course_id: course.id,
            title,
            content: `Nội dung chi tiết bài học "${title}" của môn ${course.title}.`,
            order_index: i + 1,
            is_preview: i === 0,
            summary: `Tóm tắt: ${title}.`,
          },
        })
      )
    );

    const quiz = await prisma.quizzes.create({
      data: {
        course_id: course.id,
        lesson_id: lessons[0].id,
        title: `Quiz Kiểm Tra - ${prefix}`,
        time_limit: 20,
        pass_percentage: 60,
        quiz_type: QuizType.REGULAR,
        due_date: new Date('2026-10-15'),
      },
    });

    await prisma.questions.createMany({
      data: [
        { quiz_id: quiz.id, content: `Câu hỏi 1 về ${prefix}?`, type: QuestionType.MCQ, options: ['A. Đáp án 1', 'B. Đáp án 2', 'C. Đáp án 3', 'D. Đáp án 4'], correct_answer: 'A', explanation: 'Giải thích đáp án A.' },
        { quiz_id: quiz.id, content: `${prefix} có hỗ trợ realtime không?`, type: QuestionType.TRUE_FALSE, correct_answer: 'True', explanation: 'Đúng, hệ thống hỗ trợ realtime.' },
        { quiz_id: quiz.id, content: `Nêu một khái niệm cốt lõi trong ${prefix}.`, type: QuestionType.SHORT_ANSWER, correct_answer: 'Tùy đáp án', explanation: 'Chấm theo nội dung trả lời.' },
      ],
    });

    const assignment = await prisma.assignments.create({
      data: {
        course_id: course.id,
        lesson_id: lessons[1].id,
        title: `Bài tập lớn - ${prefix}`,
        description: `Vận dụng kiến thức đã học để hoàn thành đồ án nhóm cho môn ${course.title}.`,
        max_score: 10,
        weight: 30,
        due_date: new Date('2026-10-30'),
      },
    });

    await prisma.assessments.create({
      data: { course_id: course.id, title: assignment.title, type: AssessmentType.ASSIGNMENT, max_score: 10, weight: 30, due_date: assignment.due_date, assignment_id: assignment.id },
    });
    await prisma.assessments.create({
      data: { course_id: course.id, title: quiz.title, type: AssessmentType.QUIZ, max_score: 10, weight: 20, due_date: quiz.due_date, quiz_id: quiz.id },
    });

    await prisma.calendar_Events.createMany({
      data: [
        { course_id: course.id, created_by: course.instructor_id, title: `Hạn nộp: ${assignment.title}`, event_type: 'ASSIGNMENT_DEADLINE', start_time: assignment.due_date, end_time: assignment.due_date, is_mandatory: true },
        { course_id: course.id, created_by: course.instructor_id, title: `Buổi học trực tuyến - ${prefix}`, event_type: 'CLASS_SESSION', start_time: new Date('2026-09-20T09:00:00'), end_time: new Date('2026-09-20T11:00:00'), is_mandatory: false },
      ],
    });

    return { lessons, quiz, assignment };
  }

  const content1 = await seedCourseContent(course1, 'Microservices', ['Tổng quan Kiến trúc Microservices', 'Thiết kế API Gateway & Service Discovery', 'Message Queue & Realtime Collaboration']);
  const content2 = await seedCourseContent(course2, 'AI & RAG', ['Nhập môn Machine Learning trong Giáo dục', 'Kỹ thuật RAG & Vector Database', 'Adaptive Learning Path & Recommendation']);
  const content3 = await seedCourseContent(course3, 'Web Fullstack', ['Kiến trúc Next.js App Router', 'Xây dựng REST API & Xác thực JWT', 'Triển khai ứng dụng Fullstack']);

  console.log('📝 Đã tạo bài học, quiz, bài tập và lịch học cho từng khóa học.');

  // ---------------------------------------------------------------------------
  // 5. GHI DANH, TIẾN ĐỘ, BÀI NỘP
  // ---------------------------------------------------------------------------
  async function enroll(user: typeof student1, course: typeof course1, progress: number, status: EnrollmentStatus = EnrollmentStatus.ACTIVE) {
    return prisma.enrollments.create({
      data: { user_id: user.id, course_id: course.id, progress_percentage: progress, status, enrollment_source: 'SELF', completed_at: status === EnrollmentStatus.COMPLETED ? new Date('2026-09-05') : null },
    });
  }

  await Promise.all([
    // Course 1: nhóm cộng tác chính (dùng cho demo Workspace bên dưới)
    enroll(student1, course1, 66),
    enroll(student2, course1, 33),
    enroll(student3, course1, 33),
    enroll(student4, course1, 0),
    enroll(student5, course1, 100, EnrollmentStatus.COMPLETED),
    // Course 2
    enroll(student1, course2, 33),
    enroll(student3, course2, 33),
    enroll(student6, course2, 0),
    // Course 3
    enroll(student2, course3, 50),
    enroll(student4, course3, 50),
    enroll(student7, course3, 0),
    enroll(student8, course3, 0),
  ]);

  await prisma.lesson_Completions.createMany({
    data: [
      { user_id: student1.id, lesson_id: content1.lessons[0].id },
      { user_id: student1.id, lesson_id: content1.lessons[1].id },
      { user_id: student2.id, lesson_id: content1.lessons[0].id },
      { user_id: student5.id, lesson_id: content1.lessons[0].id },
      { user_id: student5.id, lesson_id: content1.lessons[1].id },
      { user_id: student5.id, lesson_id: content1.lessons[2].id },
    ],
  });

  await prisma.quiz_Attempts.createMany({
    data: [
      { user_id: student1.id, quiz_id: content1.quiz.id, score: 8, total_correct: 2, is_passed: true, finished_at: new Date('2026-09-08') },
      { user_id: student2.id, quiz_id: content1.quiz.id, score: 5, total_correct: 1, is_passed: false, finished_at: new Date('2026-09-08') },
      { user_id: student5.id, quiz_id: content1.quiz.id, score: 10, total_correct: 3, is_passed: true, finished_at: new Date('2026-09-06') },
    ],
  });

  const submission1 = await prisma.assignment_Submissions.create({
    data: { assignment_id: content1.assignment.id, user_id: student1.id, content: 'Nhóm đã hoàn thành thiết kế kiến trúc hệ thống, đính kèm sơ đồ và mã nguồn demo.', status: SubmissionStatus.GRADED, score: 9, feedback: 'Trình bày rõ ràng, triển khai tốt.', graded_at: new Date('2026-09-09'), graded_by: instructor1.id },
  });
  await prisma.grades.create({
    data: { assessment_id: (await prisma.assessments.findFirstOrThrow({ where: { assignment_id: content1.assignment.id } })).id, user_id: student1.id, score: 9, feedback: 'Trình bày rõ ràng, triển khai tốt.', graded_by: instructor1.id },
  });
  await prisma.assignment_Submissions.create({
    data: { assignment_id: content1.assignment.id, user_id: student5.id, content: 'Bài nộp hoàn chỉnh kèm tài liệu triển khai Docker.', status: SubmissionStatus.SUBMITTED },
  });
  void submission1;

  console.log('🎯 Đã ghi danh, hoàn thành bài học, làm quiz và nộp bài mẫu.');

  // ---------------------------------------------------------------------------
  // 6. KHÔNG GIAN CỘNG TÁC (WORKSPACE) — đồng bộ với Nhóm chat
  //    Course 1 có sẵn 1 Workspace + Nhóm chat đồng bộ để demo đầy đủ tính năng:
  //    duyệt thành viên, vai trò, Kanban, Live Docs (Google Docs), Bình chọn,
  //    và luồng tin nhắn hợp nhất giữa Thảo luận Workspace <-> Nhóm chat.
  // ---------------------------------------------------------------------------
  const workspace1 = await prisma.workspaces.create({
    data: {
      course_id: course1.id,
      created_by: instructor1.id,
      name: course1.title,
      description: `Không gian cộng tác của lớp "${course1.title}".`,
      workspace_type: WorkspaceType.COURSE_GROUP,
      jitsi_room_code: 'lms-int3306-main',
      is_approval_required: true,
    },
  });

  const channel1 = await prisma.workspace_Channels.create({
    data: { workspace_id: workspace1.id, name: 'chung', description: 'Kênh thảo luận chung của lớp', type: ChannelType.TEXT, is_default: true },
  });

  await prisma.workspace_Canvas.create({
    data: { workspace_id: workspace1.id, title: `Bảng trắng - ${course1.title}`, canvas_data: { objects: [], version: '1.0' }, last_modified_by: instructor1.id },
  });

  await prisma.shared_Notes.create({
    data: {
      workspace_id: workspace1.id,
      author_id: instructor1.id,
      title: 'Đề cương & Kế hoạch Đồ án Nhóm',
      content: '',
      doc_url: 'https://docs.google.com/document/d/1a2b3c4d5e6f7g8h9i0jKlMnOpQrStUvWxYz/edit',
      doc_type: 'google_docs',
      last_edited_by: instructor1.id,
    },
  });

  // Thành viên: giảng viên là Chủ sở hữu, An là Nhóm phó, Bình/Cường đã tham gia,
  // Dũng đang chờ duyệt (demo bảng chờ duyệt thành viên).
  await prisma.workspace_Members.createMany({
    data: [
      { workspace_id: workspace1.id, user_id: instructor1.id, role: WorkspaceRole.OWNER, status: MemberStatus.ACTIVE, contribution_points: 20, contribution_percentage: 40 },
      { workspace_id: workspace1.id, user_id: student1.id, role: WorkspaceRole.DEPUTY, status: MemberStatus.ACTIVE, contribution_points: 15, contribution_percentage: 30 },
      { workspace_id: workspace1.id, user_id: student2.id, role: WorkspaceRole.MEMBER, status: MemberStatus.ACTIVE, contribution_points: 10, contribution_percentage: 20 },
      { workspace_id: workspace1.id, user_id: student3.id, role: WorkspaceRole.MEMBER, status: MemberStatus.ACTIVE, contribution_points: 5, contribution_percentage: 10 },
      { workspace_id: workspace1.id, user_id: student4.id, role: WorkspaceRole.MEMBER, status: MemberStatus.PENDING_APPROVAL },
    ],
  });

  await prisma.workspace_Tasks.createMany({
    data: [
      { workspace_id: workspace1.id, title: 'Thiết kế ERD PostgreSQL', status: TaskStatus.DONE, priority: TaskPriority.HIGH, assignee_id: student1.id, created_by: instructor1.id, order_index: 0, completed_at: new Date('2026-09-07') },
      { workspace_id: workspace1.id, title: 'Xây dựng API Gateway', status: TaskStatus.IN_PROGRESS, priority: TaskPriority.HIGH, assignee_id: student2.id, created_by: instructor1.id, order_index: 1 },
      { workspace_id: workspace1.id, title: 'Viết tài liệu triển khai Docker', status: TaskStatus.TODO, priority: TaskPriority.MEDIUM, assignee_id: student3.id, created_by: student1.id, order_index: 2 },
      { workspace_id: workspace1.id, title: 'Kiểm thử tải hệ thống Realtime', status: TaskStatus.REVIEW, priority: TaskPriority.URGENT, assignee_id: student1.id, created_by: instructor1.id, order_index: 3 },
    ],
  });

  // Nhóm chat đồng bộ 1:1 với Workspace — chỉ gồm các thành viên ACTIVE.
  const syncedConv = await prisma.direct_Conversations.create({
    data: {
      workspace_id: workspace1.id,
      type: ConversationType.GROUP,
      title: course1.title,
      created_by: instructor1.id,
      members: {
        create: [
          { user_id: instructor1.id, role: WorkspaceRole.OWNER },
          { user_id: student1.id, role: WorkspaceRole.DEPUTY },
          { user_id: student2.id, role: WorkspaceRole.MEMBER },
          { user_id: student3.id, role: WorkspaceRole.MEMBER },
        ],
      },
    },
  });

  // Tin nhắn "hợp nhất": vừa thuộc kênh Thảo luận của Workspace, vừa thuộc Nhóm chat.
  const msg1 = await prisma.chat_Messages.create({
    data: { workspace_id: workspace1.id, channel_id: channel1.id, conversation_id: syncedConv.id, user_id: instructor1.id, type: MessageType.SYSTEM, message: `Nhóm chat đã được đồng bộ với Không gian cộng tác "${course1.title}".` },
  });
  await prisma.chat_Messages.create({
    data: { workspace_id: workspace1.id, channel_id: channel1.id, conversation_id: syncedConv.id, user_id: instructor1.id, message: 'Chào cả nhóm! Deadline đồ án là 30/10, mọi người xem đề cương trong tab Tài liệu sống nhé.' },
  });
  const pinnedMsg = await prisma.chat_Messages.create({
    data: { workspace_id: workspace1.id, channel_id: channel1.id, conversation_id: syncedConv.id, user_id: student1.id, message: 'Em đã cập nhật xong ERD, mọi người review giúp em ạ.', is_pinned: true, pinned_at: new Date(), pinned_by: instructor1.id },
  });
  await prisma.direct_Conversations.update({ where: { id: syncedConv.id }, data: { last_message_id: pinnedMsg.id, last_activity_at: new Date() } });
  void msg1;

  const poll1 = await prisma.polls.create({
    data: {
      workspace_id: workspace1.id,
      created_by: instructor1.id,
      question: 'Cả nhóm chọn công cụ nào để họp hàng tuần?',
      is_multiple_choice: false,
      options: { create: [{ option_text: 'Jitsi Meet (trong Workspace)' }, { option_text: 'Google Meet' }, { option_text: 'Zoom' }] },
    },
    include: { options: true },
  });
  await prisma.poll_Votes.createMany({
    data: [
      { option_id: poll1.options[0].id, user_id: instructor1.id },
      { option_id: poll1.options[0].id, user_id: student1.id },
      { option_id: poll1.options[1].id, user_id: student2.id },
    ],
  });

  // Nhóm chat thường (KHÔNG đồng bộ Workspace) — để phân biệt với nhóm ở trên.
  const plainGroup = await prisma.direct_Conversations.create({
    data: {
      type: ConversationType.GROUP,
      title: 'Nhóm Ôn Thi Cuối Kỳ',
      created_by: student3.id,
      members: {
        create: [
          { user_id: student3.id, role: WorkspaceRole.OWNER },
          { user_id: student5.id, role: WorkspaceRole.MEMBER },
          { user_id: student6.id, role: WorkspaceRole.MEMBER },
        ],
      },
    },
  });
  await prisma.chat_Messages.create({
    data: { conversation_id: plainGroup.id, user_id: student3.id, type: MessageType.SYSTEM, message: 'Lê Văn Cường đã tạo nhóm chat "Nhóm Ôn Thi Cuối Kỳ".' },
  });
  await prisma.chat_Messages.create({
    data: { conversation_id: plainGroup.id, user_id: student3.id, message: 'Mọi người ôn chương 1-3 trước nha, cuối tuần mình tổng hợp đề cương.' },
  });

  // Đoạn chat 1-1
  const dm1 = await prisma.direct_Conversations.create({
    data: {
      type: ConversationType.DIRECT,
      created_by: student1.id,
      members: { create: [{ user_id: student1.id, role: WorkspaceRole.OWNER }, { user_id: student2.id, role: WorkspaceRole.MEMBER }] },
    },
  });
  await prisma.chat_Messages.create({ data: { conversation_id: dm1.id, user_id: student1.id, message: 'Bình ơi, bạn nộp bài tập lớn chưa?' } });
  const dmPinned = await prisma.chat_Messages.create({
    data: { conversation_id: dm1.id, user_id: student2.id, message: 'Mình nộp rồi nha, bạn check giúp mình link Drive nhé!', is_pinned: true, pinned_at: new Date(), pinned_by: student1.id },
  });
  await prisma.direct_Conversations.update({ where: { id: dm1.id }, data: { last_message_id: dmPinned.id, last_activity_at: new Date() } });

  console.log('💬 Đã tạo 1 Workspace đồng bộ Nhóm chat (kèm Kanban, Live Docs, Bình chọn), 1 Nhóm chat thường và 1 đoạn chat 1-1.');

  // ---------------------------------------------------------------------------
  // 7. THÔNG BÁO MẪU
  // ---------------------------------------------------------------------------
  await prisma.notifications.createMany({
    data: [
      { user_id: instructor1.id, title: 'Yêu cầu tham gia nhóm mới', message: `Phạm Hoàng Dũng đang chờ được duyệt vào nhóm "${course1.title}".`, type: NotificationType.WORKSPACE_JOIN_REQUEST, link_url: `/workspaces/${workspace1.id}` },
      { user_id: student2.id, title: 'Bạn được giao một công việc mới', message: 'TS. Nguyễn Văn Giảng đã giao cho bạn công việc "Xây dựng API Gateway".', type: NotificationType.TASK_ASSIGNED, link_url: `/workspaces/${workspace1.id}` },
      { user_id: student1.id, title: 'Bài tập của bạn đã được chấm điểm! 🎓', message: `Bài tập "${content1.assignment.title}" đã có điểm: 9/10.`, type: NotificationType.ASSIGNMENT_GRADED, link_url: `/courses/${course1.id}?tab=grades` },
      { user_id: student5.id, title: 'Đăng ký khóa học thành công! 🎉', message: `Bạn đã hoàn thành khóa học "${course1.title}".`, type: NotificationType.COURSE_ENROLLMENT, link_url: `/courses/${course1.id}` },
    ],
  });

  console.log('🔔 Đã tạo thông báo mẫu.');

  console.log('\n🎉 [SEED HOÀN TẤT] Tài khoản đăng nhập nhanh (khớp nút "Điền mẫu" trên trang đăng nhập):');
  console.log('   👑 Admin:        admin@lms.edu.vn / Admin@123456');
  console.log('   👨‍🏫 Giảng viên:   giangvien@lms.edu.vn / Giangvien@123456');
  console.log('   🎓 Sinh viên:     MSSV 22692271 / Sinhvien@123456');
  console.log('   ⚡ First Login:   MSSV 22692272 / 123456789 (bắt buộc đổi mật khẩu)');
  console.log(`   📚 3 khóa học, 1 Workspace mẫu ("${course1.title}") có sẵn yêu cầu chờ duyệt, Kanban, Live Docs và Bình chọn để test ngay.`);
}

main()
  .catch((e) => {
    console.error('❌ [SEED LỖI]', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
