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
  await prisma.students.deleteMany({});
  await prisma.instructors.deleteMany({});
  await prisma.users.deleteMany({});

  const salt = await bcrypt.genSalt(10);

  // 2. Tài khoản ADMIN
  const adminPasswordHash = await bcrypt.hash('Admin@123456', salt);
  const adminUser = await prisma.users.create({
    data: {
      email: 'admin@lms.edu.vn',
      password_hash: adminPasswordHash,
      full_name: 'Quản Trị Viên Hệ Thống (Admin)',
      role: Role.ADMIN,
      is_verified: true,
      instructor_status: 'APPROVED',
      avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      must_change_password: false,
      first_login_completed: true,
    },
  });

  // 3. Tài khoản INSTRUCTOR
  const instructorPasswordHash = await bcrypt.hash('Giangvien@123456', salt);
  const instructorUser = await prisma.users.create({
    data: {
      email: 'giangvien@lms.edu.vn',
      instructor_code: 'GV202601',
      password_hash: instructorPasswordHash,
      full_name: 'TS. Nguyễn Văn Giảng',
      role: Role.INSTRUCTOR,
      is_verified: true,
      instructor_status: 'APPROVED',
      department: 'Khoa Công Nghệ Thông Tin',
      academic_title: 'Tiến sĩ - Giảng viên chính',
      specialization: 'Kiến trúc Phần mềm, Hệ thống phân tán & AI EdTech',
      bio: 'Tiến sĩ Khoa học Máy tính với 10 năm kinh nghiệm nghiên cứu và giảng dạy về Microservices, AI Adaptive Learning và Phân tích Dữ liệu Giáo dục.',
      avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
      must_change_password: false,
      first_login_completed: true,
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

  // 4. Tài khoản STUDENT 1 (Đã hoàn tất First Login, đăng nhập được bằng Mã sinh viên HOẶC Email)
  const student1PasswordHash = await bcrypt.hash('Sinhvien@123456', salt);
  const student1 = await prisma.users.create({
    data: {
      email: 'sinhvien@lms.edu.vn',
      student_code: '22692271',
      password_hash: student1PasswordHash,
      full_name: 'Nguyễn Văn An',
      role: Role.STUDENT,
      is_verified: true,
      phone: '0901234567',
      gender: 'Nam',
      must_change_password: false,
      first_login_completed: true,
      avatar_url: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80',
      student: {
        create: {
          student_code: '22692271',
          major: 'Kỹ thuật Phần mềm',
          class_name: 'DHKTPM18A',
        },
      },
    },
  });

  // 5. Tài khoản STUDENT 2 (Mới tạo bởi Admin: Mật khẩu mặc định 123456789, bắt buộc First Login Setup)
  const defaultPasswordHash = await bcrypt.hash('123456789', salt);
  const student2 = await prisma.users.create({
    data: {
      student_code: '22692272',
      email: null, // Chưa có email ban đầu
      password_hash: defaultPasswordHash,
      full_name: 'Trần Thị Bình',
      role: Role.STUDENT,
      is_verified: false,
      must_change_password: true,
      first_login_completed: false,
      student: {
        create: {
          student_code: '22692272',
          major: 'Hệ thống Thông tin',
          class_name: 'DHHTTT18B',
        },
      },
    },
  });

  // 6. Tài khoản STUDENT 3 (Có email từ Admin import nhưng chưa hoàn tất First Login Setup)
  const student3 = await prisma.users.create({
    data: {
      student_code: '22692273',
      email: 'levanc@lms.edu.vn',
      password_hash: defaultPasswordHash,
      full_name: 'Lê Văn Cường',
      role: Role.STUDENT,
      is_verified: false,
      must_change_password: true,
      first_login_completed: false,
      student: {
        create: {
          student_code: '22692273',
          major: 'Khoa học Máy tính',
          class_name: 'DHKHMT18C',
        },
      },
    },
  });

  console.log('✅ Khởi tạo các tài khoản người dùng mẫu:');
  console.log('   👑 ADMIN: admin@lms.edu.vn / Admin@123456');
  console.log('   👨‍🏫 INSTRUCTOR: giangvien@lms.edu.vn (Mã: GV202601) / Giangvien@123456');
  console.log('   🎓 STUDENT 1 (Đã kích hoạt): sinhvien@lms.edu.vn hoặc Mã 22692271 / Sinhvien@123456');
  console.log('   🎓 STUDENT 2 (Cần First Login): Mã 22692272 / 123456789');
  console.log('   🎓 STUDENT 3 (Cần First Login có sẵn email): Mã 22692273 / 123456789');

  // 7. Seed Categories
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

  // 8. Seed Khóa học do Giảng viên khởi tạo
  const courseWeb = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: itCat.id,
      title: 'Kiến Trúc Microservices & Fullstack E-Learning với Next.js & Node.js',
      description: 'Khóa học thực chiến xây dựng nền tảng học tập thông minh quy mô lớn với kiến trúc hướng dịch vụ, cơ chế phân quyền RBAC và xác thực bảo mật.',
      thumbnail_url: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.BEGINNER,
    },
  });

  const courseAI = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: aiCat.id,
      title: 'Ứng Dụng Trí Tuệ Nhân Tạo & RAG trong Hệ Thống Giáo Dục',
      description: 'Tìm hiểu sâu về kỹ thuật Retrieval-Augmented Generation (RAG), Vector Database và mô hình dự đoán nguy cơ học tập.',
      thumbnail_url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=600&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.INTERMEDIATE,
    },
  });

  // 9. Lessons & Quizzes
  const lesson1 = await prisma.lessons.create({
    data: {
      course_id: courseWeb.id,
      title: 'Bài 1: Tổng quan Kiến trúc Hệ thống & Xác thực Đa vai trò',
      content: 'Trong bài học này, chúng ta sẽ tìm hiểu về cơ chế xác thực không chọn vai trò, phân quyền RBAC 3 cấp ADMIN - INSTRUCTOR - STUDENT và bảo mật API.',
      video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      order_index: 1,
      is_preview: true,
      summary: 'Khái niệm xác thực RBAC Guard, JWT token, Zero-Role Selector.',
    },
  });

  const quiz1 = await prisma.quizzes.create({
    data: {
      lesson_id: lesson1.id,
      title: 'Quiz 1: Kiểm Tra Kiến Thức Phân Quyền & Xác Thực',
      time_limit: 10,
      pass_percentage: 60.0,
    },
  });

  await prisma.questions.createMany({
    data: [
      {
        quiz_id: quiz1.id,
        content: 'Trong hệ thống LMS chuẩn, người dùng có cần phải tự chọn vai trò (Role) khi đăng nhập không?',
        type: QuestionType.MCQ,
        options: [
          'A. Không, hệ thống tự động nhận diện vai trò từ cơ sở dữ liệu dựa trên tài khoản',
          'B. Có, bắt buộc phải chọn qua Dropdown',
          'C. Chỉ giảng viên mới cần chọn',
          'D. Tùy thuộc vào thiết bị sử dụng',
        ],
        correct_answer: 'A',
        explanation: 'Hệ thống Smart LMS tự động xác định vai trò dựa trên Database sau khi xác thực danh tính để đảm bảo bảo mật và trải nghiệm tiện lợi.',
      },
      {
        quiz_id: quiz1.id,
        content: 'Mật khẩu mặc định khi Quản trị viên khởi tạo tài khoản Sinh viên là gì và cờ gì sẽ được kích hoạt?',
        type: QuestionType.MCQ,
        options: [
          'A. 123456789 và kích hoạt cờ mustChangePassword = true',
          'B. admin123 và không cần đổi mật khẩu',
          'C. Mật khẩu ngẫu nhiên gửi qua bưu điện',
          'D. Để trống',
        ],
        correct_answer: 'A',
        explanation: 'Sinh viên được cấp mật khẩu mặc định đã băm là 123456789 và bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.',
      },
    ],
  });

  // 10. Ghi danh mẫu cho Sinh viên 1 vào Course Web
  await prisma.enrollments.create({
    data: {
      user_id: student1.id,
      course_id: courseWeb.id,
      progress_percentage: 50.0,
      status: EnrollmentStatus.ACTIVE,
      enrollment_source: 'INSTRUCTOR',
      enrolled_by: instructorUser.id,
    },
  });

  console.log('🎉 Reset và gieo mầm dữ liệu Database hoàn tất 100%!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
