import { PrismaClient, Role, CourseStatus, CourseLevel, QuestionType, EnrollmentStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Bắt đầu làm mới và gieo mầm dữ liệu (Reset & Seed Database)...');

  // 1. Clear toàn bộ dữ liệu cũ
  await prisma.otp_Codes.deleteMany({});
  await prisma.notifications.deleteMany({});
  await prisma.activity_Logs.deleteMany({});
  await prisma.quiz_Attempts.deleteMany({});
  await prisma.questions.deleteMany({});
  await prisma.quizzes.deleteMany({});
  await prisma.lesson_Completions.deleteMany({});
  await prisma.course_Materials.deleteMany({});
  await prisma.lessons.deleteMany({});
  await prisma.enrollments.deleteMany({});
  await prisma.courses.deleteMany({});
  await prisma.categories.deleteMany({});
  await prisma.users.deleteMany({});

  // 2. Tạo mật khẩu mạnh cho Admin mặc định (Admin@123456)
  const salt = await bcrypt.genSalt(10);
  const password_hash = await bcrypt.hash('Admin@123456', salt);

  // 3. Khởi tạo DUY NHẤT 1 tài khoản Admin mặc định
  const adminUser = await prisma.users.create({
    data: {
      email: 'admin@lms.edu.vn',
      password_hash,
      full_name: 'Quản Trị Viên Hệ Thống (Admin)',
      role: Role.ADMIN,
      is_verified: true,
      instructor_status: 'APPROVED',
      avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    },
  });

  console.log('✅ Khởi tạo thành công 1 tài khoản Admin mặc định:');
  console.log('   - Email: admin@lms.edu.vn');
  console.log('   - Mật khẩu: Admin@123456');

  // 4. Seed Categories
  const itCat = await prisma.categories.create({
    data: {
      name: 'Lập Trình & Công Nghệ Phần Mềm',
      slug: 'lap-trinh-phan-mem',
      description: 'Các khóa học phát triển ứng dụng Web, Mobile, Microservices',
    },
  });

  const aiCat = await prisma.categories.create({
    data: {
      name: 'Trí Tuệ Nhân Tạo & Data Science',
      slug: 'ai-data-science',
      description: 'Mô hình học máy, Deep Learning, RAG, LLM và Phân tích dữ liệu học tập',
    },
  });

  // 5. Seed Khóa học mẫu do Admin khởi tạo
  const courseWeb = await prisma.courses.create({
    data: {
      instructor_id: adminUser.id,
      category_id: itCat.id,
      title: 'Kiến Trúc Microservices & Fullstack E-Learning với Next.js & Node.js',
      description: 'Khóa học thực chiến xây dựng nền tảng học tập thông minh quy mô lớn với kiến trúc hướng dịch vụ, cơ chế phân quyền RBAC và xác thực bảo mật OTP.',
      thumbnail_url: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.BEGINNER,
    },
  });

  const courseAI = await prisma.courses.create({
    data: {
      instructor_id: adminUser.id,
      category_id: aiCat.id,
      title: 'Ứng Dụng Trí Tuệ Nhân Tạo & RAG trong Hệ Thống Giáo Dục',
      description: 'Tìm hiểu sâu về kỹ thuật Retrieval-Augmented Generation (RAG), Vector Database và mô hình dự đoán nguy cơ học tập.',
      thumbnail_url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.INTERMEDIATE,
    },
  });

  // 6. Lessons & Quiz
  const lesson1 = await prisma.lessons.create({
    data: {
      course_id: courseWeb.id,
      title: 'Bài 1: Tổng quan Kiến trúc Hệ thống & Xác thực Bảo mật OTP',
      content: 'Trong bài học này, chúng ta sẽ tìm hiểu về cơ chế xác thực 2 lớp qua Email OTP và phân quyền 3 cấp ADMIN - INSTRUCTOR - STUDENT.',
      video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      order_index: 1,
      is_preview: true,
      summary: 'Khái niệm xác thực 2FA, OTP Token, RBAC Guard.',
    },
  });

  const quiz1 = await prisma.quizzes.create({
    data: {
      lesson_id: lesson1.id,
      title: 'Quiz 1: Kiểm Tra Kiến Thức Bảo Mật & Xác Thực',
      time_limit: 10,
      pass_percentage: 60.0,
    },
  });

  await prisma.questions.createMany({
    data: [
      {
        quiz_id: quiz1.id,
        content: 'Mã OTP gửi qua email trong hệ thống Smart LMS có thời gian hết hạn là bao lâu?',
        type: QuestionType.MCQ,
        options: [
          'A. 5 phút',
          'B. 1 giờ',
          'C. 24 giờ',
          'D. Vô thời hạn',
        ],
        correct_answer: 'A',
        explanation: 'Mã OTP bảo mật được thiết lập hết hạn sau đúng 5 phút và tối đa 5 lần nhập sai.',
      },
      {
        quiz_id: quiz1.id,
        content: 'Tài khoản Giảng viên (Instructor) sau khi đăng ký có quyền tạo khóa học ngay lập tức không?',
        type: QuestionType.MCQ,
        options: [
          'A. Không, cần phải được Quản trị viên (Admin) phê duyệt trong hệ thống',
          'B. Có, tạo được ngay không cần duyệt',
          'C. Chỉ sinh viên mới cần duyệt',
          'D. Phải nộp phí mới được tạo',
        ],
        correct_answer: 'A',
        explanation: 'Tài khoản Giảng viên cần được Admin phê duyệt hồ sơ trong bảng quản lý trước khi cấp quyền giảng dạy.',
      },
    ],
  });

  console.log('🎉 Reset và nạp mới dữ liệu Database hoàn tất 100%!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
