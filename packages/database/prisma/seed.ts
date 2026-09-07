import { PrismaClient, Role, CourseStatus, CourseLevel, QuestionType, EnrollmentStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting Database Seeding...');

  // 1. Clear old data if exists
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

  // 2. Hash default password
  const salt = await bcrypt.genSalt(10);
  const password_hash = await bcrypt.hash('123456', salt);

  // 3. Seed Users
  const adminUser = await prisma.users.create({
    data: {
      email: 'admin@lms.edu.vn',
      password_hash,
      full_name: 'Quản Trị Viên (Admin)',
      role: Role.ADMIN,
      avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
    }
  });

  const instructorUser = await prisma.users.create({
    data: {
      email: 'instructor@lms.edu.vn',
      password_hash,
      full_name: 'TS. Nguyễn Văn Hùng (Giảng Viên)',
      role: Role.INSTRUCTOR,
      avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80'
    }
  });

  const studentUser = await prisma.users.create({
    data: {
      email: 'student@lms.edu.vn',
      password_hash,
      full_name: 'Lê Minh Tuấn (Sinh Viên)',
      role: Role.STUDENT,
      avatar_url: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80'
    }
  });

  console.log('✅ Users seeded: Admin, Instructor, Student (Password: 123456)');

  // 4. Seed Categories
  const itCat = await prisma.categories.create({
    data: {
      name: 'Lập Trình & Công Nghệ Phần Mềm',
      slug: 'lap-trinh-phan-mem',
      description: 'Các khóa học phát triển ứng dụng Web, Mobile, Microservices'
    }
  });

  const aiCat = await prisma.categories.create({
    data: {
      name: 'Trí Tuệ Nhân Tạo & Data Science',
      slug: 'ai-data-science',
      description: 'Mô hình học máy, Deep Learning, RAG, LLM và Phân tích dữ liệu học tập'
    }
  });

  console.log('✅ Categories seeded');

  // 5. Seed Courses
  const courseWeb = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: itCat.id,
      title: 'Kiến Trúc Microservices & Fullstack E-Learning với Next.js & NestJS',
      description: 'Khóa học thực chiến xây dựng nền tảng học tập thông minh quy mô lớn với kiến trúc hướng dịch vụ (Microservices), cơ chế Event-Driven với RabbitMQ và cơ sở dữ liệu PostgreSQL.',
      thumbnail_url: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.BEGINNER
    }
  });

  const courseAI = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: aiCat.id,
      title: 'Ứng Dụng Trí Tuệ Nhân Tạo & RAG trong Hệ Thống Giáo Dục',
      description: 'Tìm hiểu sâu về kỹ thuật Retrieval-Augmented Generation (RAG), Vector Database Qdrant và mô hình dự đoán nguy cơ học tập OULAD trong EdTech.',
      thumbnail_url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.INTERMEDIATE
    }
  });

  console.log('✅ Courses seeded');

  // 6. Seed Lessons for Course 1
  const lesson1 = await prisma.lessons.create({
    data: {
      course_id: courseWeb.id,
      title: 'Bài 1: Tổng quan Kiến trúc Microservices & Thiết kế Bounded Context',
      content: 'Trong bài học này, chúng ta sẽ phân tích sự khác biệt giữa kiến trúc Monolith nguyên khối và Microservices. Tìm hiểu cách phân rã domain giáo dục (LMS, Auth, Analytics, AI) thành các dịch vụ độc lập.',
      video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      order_index: 1,
      is_preview: true,
      summary: 'Khái niệm Microservices, API Gateway, Message Broker và giao tiếp giữa các dịch vụ.'
    }
  });

  const lesson2 = await prisma.lessons.create({
    data: {
      course_id: courseWeb.id,
      title: 'Bài 2: Thiết kế RESTful API, Xác thực JWT & Phân quyền RBAC',
      content: 'Tìm hiểu cơ chế xác thực Access Token & Refresh Token, bảo mật API Endpoint với Decorator & Guard trong NestJS.',
      order_index: 2,
      is_preview: false,
      summary: 'Quy trình tạo Access Token, Refresh Token và phân quyền 3 cấp ADMIN - INSTRUCTOR - STUDENT.'
    }
  });

  // 7. Seed Quiz for Lesson 1
  const quiz1 = await prisma.quizzes.create({
    data: {
      lesson_id: lesson1.id,
      title: 'Quiz 1: Kiểm Tra Kiến Thức Tổng Quan Kiến Trúc Microservices',
      time_limit: 10,
      pass_percentage: 60.0
    }
  });

  await prisma.questions.createMany({
    data: [
      {
        quiz_id: quiz1.id,
        content: 'Thành phần nào đóng vai trò là "cửa ngõ duy nhất" tiếp nhận và định tuyến mọi yêu cầu từ Client trong kiến trúc Microservices?',
        type: QuestionType.MCQ,
        options: [
          'A. API Gateway',
          'B. PostgreSQL Database',
          'C. Message Broker (RabbitMQ)',
          'D. Worker Service'
        ],
        correct_answer: 'A',
        explanation: 'API Gateway là cổng giao tiếp duy nhất nhận request từ Web/Mobile và định tuyến đến các microservices tương ứng bên trong.'
      },
      {
        quiz_id: quiz1.id,
        content: 'Trong hệ thống LMS phân tán, việc sử dụng Message Broker (RabbitMQ) giúp các microservices giao tiếp đồng bộ (Synchronous) hay bất đồng bộ (Asynchronous)?',
        type: QuestionType.MCQ,
        options: [
          'A. Bất đồng bộ (Asynchronous)',
          'B. Đồng bộ hoàn toàn (Synchronous)',
          'C. Không giao tiếp được',
          'D. Chỉ chạy khi có yêu cầu từ Admin'
        ],
        correct_answer: 'A',
        explanation: 'Message Broker hỗ trợ gửi nhận message bất đồng bộ, giúp các service hoạt động độc lập (decoupled).'
      },
      {
        quiz_id: quiz1.id,
        content: 'Next.js App Router hỗ trợ React Server Components (RSC) giúp tối ưu hiệu năng và SEO?',
        type: QuestionType.TRUE_FALSE,
        options: [
          'A. Đúng',
          'B. Sai'
        ],
        correct_answer: 'A',
        explanation: 'RSC trong Next.js cho phép render component trực tiếp ở server, giảm thiểu lượng JavaScript gửi về client.'
      }
    ]
  });

  // 8. Enroll student into Course 1
  await prisma.enrollments.create({
    data: {
      user_id: studentUser.id,
      course_id: courseWeb.id,
      progress_percentage: 0.0,
      status: EnrollmentStatus.ACTIVE
    }
  });

  console.log('✅ Quizzes, Questions & Enrollment seeded successfully!');
  console.log('🎉 Seeding completed perfectly!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
