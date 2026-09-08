import { PrismaClient, Role, CourseStatus, CourseLevel, QuestionType, EnrollmentStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 [SEED] Bắt đầu xóa toàn bộ dữ liệu khóa học cũ và khởi tạo dữ liệu chuẩn...');

  // 1. Clear toàn bộ dữ liệu khóa học và người dùng
  await prisma.otp_Codes.deleteMany({});
  await prisma.notifications.deleteMany({});
  await prisma.activity_Logs.deleteMany({});
  await prisma.quiz_Attempts.deleteMany({});
  await prisma.questions.deleteMany({});
  await prisma.quizzes.deleteMany({});
  await prisma.lesson_Completions.deleteMany({});
  await prisma.course_Materials.deleteMany({});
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

  console.log('🧹 Đã dọn dẹp sạch sẽ toàn bộ database.');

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

  // 3. Tài khoản INSTRUCTOR chính thức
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
      specialization: 'Kiến trúc Microservices, Cloud Native & AI Adaptive Learning',
      bio: 'Tiến sĩ Khoa học Máy tính với hơn 10 năm kinh nghiệm nghiên cứu và giảng dạy tại các trường Đại học hàng đầu. Phụ trách đề tài Nền tảng Học tập Thích ứng thông minh kết hợp AI.',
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

  // 4. Khởi tạo danh sách Sinh viên đa dạng
  const defaultPasswordHash = await bcrypt.hash('123456789', salt);
  const student1PasswordHash = await bcrypt.hash('Sinhvien@123456', salt);

  // Student 1: Đã hoàn tất setup, có tài khoản đầy đủ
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

  // Student 2: Mới tạo từ Admin, cần First Login
  const student2 = await prisma.users.create({
    data: {
      student_code: '22692272',
      email: null,
      password_hash: defaultPasswordHash,
      full_name: 'Trần Thị Bình',
      role: Role.STUDENT,
      is_verified: false,
      must_change_password: true,
      first_login_completed: false,
      avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
      student: {
        create: {
          student_code: '22692272',
          major: 'Hệ thống Thông tin',
          class_name: 'DHHTTT18B',
        },
      },
    },
  });

  // Student 3: Có email, cần First Login
  const student3 = await prisma.users.create({
    data: {
      student_code: '22692273',
      email: 'levancuong@lms.edu.vn',
      password_hash: defaultPasswordHash,
      full_name: 'Lê Văn Cường',
      role: Role.STUDENT,
      is_verified: false,
      must_change_password: true,
      first_login_completed: false,
      avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
      student: {
        create: {
          student_code: '22692273',
          major: 'Khoa học Máy tính',
          class_name: 'DHKHMT18C',
        },
      },
    },
  });

  // Student 4: Đã kích hoạt
  const student4 = await prisma.users.create({
    data: {
      email: 'hoangdung@lms.edu.vn',
      student_code: '22692274',
      password_hash: student1PasswordHash,
      full_name: 'Phạm Hoàng Dũng',
      role: Role.STUDENT,
      is_verified: true,
      must_change_password: false,
      first_login_completed: true,
      avatar_url: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=150&auto=format&fit=crop&q=80',
      student: {
        create: {
          student_code: '22692274',
          major: 'Kỹ thuật Phần mềm',
          class_name: 'DHKTPM18A',
        },
      },
    },
  });

  // Student 5: Đã kích hoạt
  const student5 = await prisma.users.create({
    data: {
      email: 'vothimai@lms.edu.vn',
      student_code: '22692275',
      password_hash: student1PasswordHash,
      full_name: 'Võ Thị Mai',
      role: Role.STUDENT,
      is_verified: true,
      must_change_password: false,
      first_login_completed: true,
      avatar_url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
      student: {
        create: {
          student_code: '22692275',
          major: 'Trí tuệ Nhân tạo',
          class_name: 'DHTTNT18A',
        },
      },
    },
  });

  console.log('✅ Khởi tạo người dùng mẫu: 1 Admin, 1 Giảng viên, 5 Sinh viên.');

  // 5. Danh mục khóa học chuẩn
  const catSoftware = await prisma.categories.create({
    data: {
      name: 'Kiến Trúc Hệ Thống & Microservices',
      slug: 'kien-truc-microservices',
      description: 'Chuyên ngành phát triển phần mềm phân tán quy mô lớn, API Gateway và Cloud-Native',
    },
  });

  const catAI = await prisma.categories.create({
    data: {
      name: 'Trí Tuệ Nhân Tạo & Mô Hình RAG',
      slug: 'ai-rag-llm',
      description: 'Học máy, xử lý ngôn ngữ tự nhiên, Vector Database và AI Adaptive Learning',
    },
  });

  const catWeb = await prisma.categories.create({
    data: {
      name: 'Lập Trình Web Fullstack & DevOps',
      slug: 'web-fullstack-devops',
      description: 'Next.js, Node.js, TypeScript, Docker, CI/CD Pipeline và tối ưu trải nghiệm người dùng',
    },
  });

  const catSE = await prisma.categories.create({
    data: {
      name: 'Kỹ Nghệ Phần Mềm & Quản Trị Agile',
      slug: 'ky-nghe-phan-mem-agile',
      description: 'Quy trình phát triển phần mềm Agile/Scrum, thiết kế mẫu (Design Patterns), kiểm thử tự động',
    },
  });

  const catData = await prisma.categories.create({
    data: {
      name: 'Khoa Học Dữ Liệu & Khai Phá Dữ Liệu',
      slug: 'khoa-hoc-du-lieu-data-science',
      description: 'Phân tích dữ liệu lớn, trực quan hóa dữ liệu, xác suất thống kê và mô hình phân tích hành vi học tập',
    },
  });

  const catSecurity = await prisma.categories.create({
    data: {
      name: 'An Ninh Mạng & An Toàn Thông Tin',
      slug: 'an-ninh-mang-bao-mat',
      description: 'Mật mã học, kiểm thử thâm nhập (Penetration Testing), an toàn mạng và phòng chống tấn công hệ thống',
    },
  });

  const catMobile = await prisma.categories.create({
    data: {
      name: 'Phát Triển Ứng Dụng Di Động',
      slug: 'phat-trien-ung-dung-di-dong',
      description: 'Lập trình ứng dụng di động đa nền tảng Flutter, React Native và Native Android/iOS hiện đại',
    },
  });

  const catCloud = await prisma.categories.create({
    data: {
      name: 'Điện Toán Đám Mây & Hạ Tầng Phân Tán',
      slug: 'dien-toan-dam-may-cloud-computing',
      description: 'Hạ tầng AWS/GCP, Kubernetes Cluster, Serverless và quản trị hệ thống điện toán đám mây quy mô lớn',
    },
  });

  // ---------------------------------------------------------------------------
  // 6. KHÓA HỌC 1: KIẾN TRÚC MICROSERVICES & CLOUD-NATIVE SYSTEMS (TRỌNG TÂM)
  // ---------------------------------------------------------------------------
  const course1 = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: catSoftware.id,
      title: 'Kiến Trúc Microservices & Cloud-Native Systems',
      course_code: 'INT3306',
      description: 'Khóa học thực chiến chuyên sâu đào tạo kỹ sư phần mềm thiết kế và xây dựng hệ thống vi dịch vụ (Microservices). Sinh viên làm chủ kỹ thuật Domain-Driven Design (DDD), phân rã cơ sở dữ liệu độc lập, giao tiếp RESTful API & Message Broker (RabbitMQ/Kafka), triển khai bộ nhớ đệm Redis và đóng gói dịch vụ với Docker & Kubernetes.',
      thumbnail_url: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=800&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.ADVANCED,
      start_date: new Date('2026-09-01T00:00:00Z'),
      end_date: new Date('2026-12-31T23:59:59Z'),
    },
  });

  // Tài liệu môn học (Course Materials) cho Khóa 1
  await prisma.course_Materials.createMany({
    data: [
      {
        course_id: course1.id,
        file_name: 'Slide_BaiGiang_Chuong01_TongQuan_KienTruc_Microservices.pdf',
        file_url: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800',
        file_type: 'pdf',
      },
      {
        course_id: course1.id,
        file_name: 'HuongDan_DoAn_ThietKe_Database_PhanTan.docx',
        file_url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800',
        file_type: 'doc',
      },
      {
        course_id: course1.id,
        file_name: 'MaNguon_Mau_LMS_Core_API_Docker_Compose.zip',
        file_url: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=800',
        file_type: 'source_code',
      },
    ],
  });

  // Bài học (Lessons) cho Khóa 1
  const c1Lesson1 = await prisma.lessons.create({
    data: {
      course_id: course1.id,
      title: 'Bài 1: Nguyên lý Kiến trúc Microservices & Phân Tách Domain (DDD)',
      content: 'So sánh chi tiết giữa kiến trúc Monolithic và Microservices. Phương pháp tiếp cận Domain-Driven Design (DDD), xác định Bounded Context và nguyên tắc Database-per-service.',
      video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      order_index: 1,
      is_preview: true,
      summary: 'Khái niệm kiến trúc phân tán, tính độc lập khi scale, ưu và nhược điểm của microservices.',
    },
  });

  const c1Lesson2 = await prisma.lessons.create({
    data: {
      course_id: course1.id,
      title: 'Bài 2: Giao tiếp Liên Dịch Vụ: REST API, gRPC & Message Broker',
      content: 'Xây dựng cơ chế giao tiếp đồng bộ với RESTful API và gRPC. Triển khai kiến trúc Event-Driven bất đồng bộ với Message Broker (RabbitMQ & Apache Kafka).',
      order_index: 2,
      is_preview: false,
      summary: 'Cơ chế đồng bộ vs bất đồng bộ, Pub/Sub pattern, xử lý Retry và Dead Letter Queue.',
    },
  });

  const c1Lesson3 = await prisma.lessons.create({
    data: {
      course_id: course1.id,
      title: 'Bài 3: Tối ưu Hóa Hiệu Năng & Bộ Nhớ Đệm Phân Tán với Redis Cloud',
      content: 'Tích hợp Redis Caching cho API Gateway và các dịch vụ cốt lõi. Chiến lược Cache-Aside, Write-Through và kiểm soát Cache Invalidation.',
      order_index: 3,
      is_preview: false,
      summary: 'Tối ưu throughput, giảm tải database với Redis Cloud 13199.',
    },
  });

  // Quizzes cho Khóa 1
  const c1Quiz1 = await prisma.quizzes.create({
    data: {
      course_id: course1.id,
      lesson_id: c1Lesson1.id,
      title: 'Kiểm Tra Trắc Nghiệm: Kiến Trúc Microservices & Docker',
      time_limit: 15,
      pass_percentage: 60.0,
      questions: {
        create: [
          {
            content: 'Nguyên tắc quản lý cơ sở dữ liệu chuẩn trong kiến trúc Microservices là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Tất cả các service dùng chung 1 database duy nhất',
              'B. Mỗi service sở hữu cơ sở dữ liệu riêng biệt (Database-per-service)',
              'C. Không sử dụng cơ sở dữ liệu mà dùng file text',
              'D. Chỉ dịch vụ Auth mới có quyền lưu database',
            ],
            correct_answer: 'B',
            explanation: 'Mỗi microservice cần sở hữu cơ sở dữ liệu độc lập để đảm bảo tính lỏng (loose coupling) và tự do lựa chọn công nghệ lưu trữ phù hợp.',
          },
          {
            content: 'Ưu điểm lớn nhất của việc sử dụng Message Broker (như RabbitMQ/Kafka) trong hệ thống phân tán là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Giảm dung lượng code',
              'B. Bắt buộc các service phải phản hồi ngay lập tức',
              'C. Tách biệt thời gian xử lý (Decoupling) và chống quá tải dịch vụ nhận',
              'D. Thay thế hoàn toàn giao thức HTTP',
            ],
            correct_answer: 'C',
            explanation: 'Message Broker giúp giao tiếp bất đồng bộ, đệm tải và tăng độ chịu lỗi khi dịch vụ đích tạm thời bận.',
          },
          {
            content: 'Trong đề tài Smart LMS, bộ nhớ đệm Redis Cloud đóng vai trò gì nổi bật?',
            type: QuestionType.MCQ,
            options: [
              'A. Lưu trữ file video bài giảng',
              'B. Tăng tốc truy vấn dữ liệu lặp lại và giảm tải cho PostgreSQL',
              'C. Biên dịch mã nguồn Next.js',
              'D. Tự động chấm bài tập',
            ],
            correct_answer: 'B',
            explanation: 'Redis Cloud lưu trữ cache session, danh mục và dữ liệu truy vấn thường xuyên giúp giảm độ trễ API xuống dưới 10ms.',
          },
        ],
      },
    },
  });

  // Bài tập (Assignments) cho Khóa 1
  const c1Assign1 = await prisma.assignments.create({
    data: {
      course_id: course1.id,
      lesson_id: c1Lesson1.id,
      title: 'Bài tập 01: Thiết Kế Lược Đồ CSDL & API Gateway',
      description: 'Sinh viên nộp tài liệu phân tích hệ thống gồm ERD tối thiểu 10 thực thể và bảng đặc tả danh sách Endpoint RESTful API chuẩn hóa.',
      max_score: 10.0,
      weight: 15.0,
      due_date: new Date('2026-09-25T23:59:00Z'),
    },
  });

  const c1Assign2 = await prisma.assignments.create({
    data: {
      course_id: course1.id,
      lesson_id: c1Lesson2.id,
      title: 'Bài tập 02: Xây Dựng Hàng Đợi Thông Báo Với RabbitMQ & Redis',
      description: 'Triển khai dịch vụ Notification Service kết nối Message Broker để xử lý gửi thông báo khi sinh viên nộp bài tập.',
      max_score: 10.0,
      weight: 25.0,
      due_date: new Date('2026-10-15T23:59:00Z'),
    },
  });

  const c1AssignFinal = await prisma.assignments.create({
    data: {
      course_id: course1.id,
      title: 'Đồ Án Cuối Kỳ: Triển Khai Toàn Diện Hệ Thống Microservices LMS',
      description: 'Đóng gói toàn bộ các dịch vụ bằng Docker Compose, thiết lập API Gateway, xác thực RBAC và kết nối cơ sở dữ liệu phân tán.',
      max_score: 10.0,
      weight: 50.0,
      due_date: new Date('2026-11-30T23:59:00Z'),
    },
  });

  // Cấu hình Cột Điểm Đánh Giá (Assessments) trong Sổ Điểm do Giảng viên quản lý
  const assessAttendance = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Chuyên Cần & Tương Tác Lớp',
      type: 'OTHER',
      max_score: 10.0,
      weight: 10.0,
      due_date: new Date('2026-11-25T00:00:00Z'),
    },
  });

  const assessAssign1 = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Bài tập 01 (Thiết Kế API & DB)',
      type: 'ASSIGNMENT',
      max_score: 10.0,
      weight: 15.0,
      due_date: new Date('2026-09-25T23:59:00Z'),
      assignment_id: c1Assign1.id,
    },
  });

  const assessQuiz1 = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Quiz 01 (Trắc Nghiệm Kiến Trúc)',
      type: 'QUIZ',
      max_score: 10.0,
      weight: 10.0,
      due_date: new Date('2026-09-28T23:59:00Z'),
      quiz_id: c1Quiz1.id,
    },
  });

  const assessAssign2 = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Bài tập 02 (Message Queue & Cache)',
      type: 'ASSIGNMENT',
      max_score: 10.0,
      weight: 25.0,
      due_date: new Date('2026-10-15T23:59:00Z'),
      assignment_id: c1Assign2.id,
    },
  });

  const assessFinalProject = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Bảo Vệ Đồ Án Cuối Kỳ',
      type: 'FINAL',
      max_score: 10.0,
      weight: 40.0,
      due_date: new Date('2026-11-30T23:59:00Z'),
      assignment_id: c1AssignFinal.id,
    },
  });

  // Ghi danh 5 sinh viên vào Khóa học 1
  const enrolledStudents = [student1, student2, student3, student4, student5];
  for (const stu of enrolledStudents) {
    await prisma.enrollments.create({
      data: {
        user_id: stu.id,
        course_id: course1.id,
        progress_percentage: stu.id === student1.id ? 75.0 : stu.id === student4.id ? 50.0 : 20.0,
        status: EnrollmentStatus.ACTIVE,
        enrollment_source: 'INSTRUCTOR',
        enrolled_by: instructorUser.id,
      },
    });
  }

  // Bài nộp (Submissions) thực tế cho Bài tập 01:
  // - Sinh viên 1: Đã nộp, Giảng viên đã chấm 9.0
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student1.id,
      content: 'Em xin nộp bài tập 01: Thiết kế ERD 12 thực thể chuẩn 3NF, kèm tài liệu mô tả Swagger OpenAPI 3.0 và sơ đồ kiến trúc vi dịch vụ.',
      file_url: 'https://github.com/example/microservices-lms-design',
      status: 'GRADED',
      score: 9.0,
      feedback: 'Bài làm rất xuất sắc. Thiết kế cơ sở dữ liệu chuẩn hóa, phân định ranh giới giữa các service rõ ràng.',
      submitted_at: new Date('2026-09-20T14:30:00Z'),
      graded_at: new Date('2026-09-21T08:45:00Z'),
      graded_by: instructorUser.id,
    },
  });

  // - Sinh viên 4: Đã nộp, Giảng viên đã chấm 8.5
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student4.id,
      content: 'Đã hoàn thành sơ đồ lược đồ quan hệ và thiết lập API Gateway cơ bản với Express.',
      file_url: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800',
      status: 'GRADED',
      score: 8.5,
      feedback: 'Thiết kế tốt, cần chú ý thêm cơ chế rate limiting cho API Gateway.',
      submitted_at: new Date('2026-09-21T18:20:00Z'),
      graded_at: new Date('2026-09-22T09:10:00Z'),
      graded_by: instructorUser.id,
    },
  });

  // - Sinh viên 5: Đã nộp, Chờ chấm điểm
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student5.id,
      content: 'Em vừa cập nhật hoàn thiện bản vẽ kiến trúc và file postman collection kiểm thử API.',
      file_url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800',
      status: 'SUBMITTED',
      score: null,
      feedback: null,
      submitted_at: new Date('2026-09-22T21:00:00Z'),
    },
  });

  // Điểm số trong Sổ điểm (Grades table) do Giảng viên nhập
  await prisma.grades.createMany({
    data: [
      // Sinh viên 1 (Nguyễn Văn An)
      { assessment_id: assessAttendance.id, user_id: student1.id, score: 9.5, feedback: 'Tham gia đầy đủ các buổi học trực tuyến', graded_by: instructorUser.id },
      { assessment_id: assessAssign1.id, user_id: student1.id, score: 9.0, feedback: 'Thiết kế ERD chuẩn', graded_by: instructorUser.id },
      { assessment_id: assessQuiz1.id, user_id: student1.id, score: 9.0, feedback: 'Đạt điểm tối đa phần lý thuyết', graded_by: instructorUser.id },
      { assessment_id: assessAssign2.id, user_id: student1.id, score: 8.5, feedback: 'Cấu hình RabbitMQ ổn định', graded_by: instructorUser.id },

      // Sinh viên 4 (Phạm Hoàng Dũng)
      { assessment_id: assessAttendance.id, user_id: student4.id, score: 8.5, feedback: 'Chuyên cần tốt', graded_by: instructorUser.id },
      { assessment_id: assessAssign1.id, user_id: student4.id, score: 8.5, feedback: 'Bài làm đạt yêu cầu', graded_by: instructorUser.id },
      { assessment_id: assessQuiz1.id, user_id: student4.id, score: 8.0, feedback: 'Nắm vững kiến thức cơ bản', graded_by: instructorUser.id },

      // Sinh viên 5 (Võ Thị Mai)
      { assessment_id: assessAttendance.id, user_id: student5.id, score: 9.0, feedback: 'Tương tác sôi nổi trên lớp', graded_by: instructorUser.id },
      { assessment_id: assessQuiz1.id, user_id: student5.id, score: 8.5, feedback: 'Hoàn thành bài quiz đúng giờ', graded_by: instructorUser.id },
    ],
  });

  // Lịch học & Sự kiện (Calendar Events) cho Khóa 1
  await prisma.calendar_Events.createMany({
    data: [
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Buổi 01: Khởi động Học phần & Phân tách Domain Microservices',
        description: 'Buổi học trực tuyến đầu tiên: Giới thiệu đề tài, phương pháp làm việc nhóm và thiết lập môi trường Docker Compose.',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-15T08:00:00Z'),
        end_time: new Date('2026-09-15T10:30:00Z'),
        meeting_url: 'https://meet.jit.si/LMS_Microservices_Live_01',
        is_mandatory: true,
      },
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Buổi 02: Thực hành Kết nối Message Broker & Redis Cache',
        description: 'Hướng dẫn demo trực tiếp cách đẩy tin nhắn vào hàng đợi và cấu hình Redis cache.',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-22T08:00:00Z'),
        end_time: new Date('2026-09-22T10:30:00Z'),
        meeting_url: 'https://meet.jit.si/LMS_Microservices_Live_02',
        is_mandatory: true,
      },
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Nộp Bài tập 01 (Thiết Kế CSDL & API)',
        description: 'Học viên nộp bài tập qua hệ thống trước thời hạn để Giảng viên chấm điểm.',
        event_type: 'ASSIGNMENT_DEADLINE',
        start_time: new Date('2026-09-25T23:59:00Z'),
        end_time: new Date('2026-09-25T23:59:00Z'),
        metadata: { assignment_id: c1Assign1.id },
        is_mandatory: true,
      },
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Làm Quiz 01 - Trắc Nghiệm Kiến Trúc',
        description: 'Bài kiểm tra trắc nghiệm 15 phút đánh giá mức độ hiểu bài của học viên.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-09-28T23:59:00Z'),
        end_time: new Date('2026-09-28T23:59:00Z'),
        metadata: { quiz_id: c1Quiz1.id },
        is_mandatory: true,
      },
    ],
  });

  // ---------------------------------------------------------------------------
  // 7. KHÓA HỌC 2: TRÍ TUỆ NHÂN TẠO, RAG & HỌC TẬP THÍCH ỨNG (AI ADAPTIVE LEARNING)
  // ---------------------------------------------------------------------------
  const course2 = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: catAI.id,
      title: 'Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng (AI Adaptive Learning)',
      course_code: 'AI4012',
      description: 'Nghiên cứu ứng dụng các kỹ thuật AI tiên tiến nhất: Retrieval-Augmented Generation (RAG), Vector Database (Qdrant), nhúng dữ liệu (Embeddings) và các mô hình học sâu để xây dựng gia sư ảo (AI Tutor) và thuật toán dự đoán rủi ro học tập của sinh viên.',
      thumbnail_url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=800&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.ADVANCED,
      start_date: new Date('2026-09-05T00:00:00Z'),
      end_date: new Date('2026-12-31T23:59:59Z'),
    },
  });

  await prisma.course_Materials.createMany({
    data: [
      {
        course_id: course2.id,
        file_name: 'TaiLieu_HuongDan_RAG_Vector_Database_Qdrant.pdf',
        file_url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=800',
        file_type: 'pdf',
      },
      {
        course_id: course2.id,
        file_name: 'GiaoTrinh_MoHinh_DuDoan_NguyCo_HocTap_AI.docx',
        file_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=800',
        file_type: 'doc',
      },
    ],
  });

  const c2Lesson1 = await prisma.lessons.create({
    data: {
      course_id: course2.id,
      title: 'Bài 1: Nguyên lý Retrieval-Augmented Generation (RAG) & Vector Database',
      content: 'Tìm hiểu cách thức hoạt động của mô hình RAG, chuyển đổi văn bản thành Vector Embeddings và đánh chỉ mục trên Qdrant Vector Store.',
      order_index: 1,
      is_preview: true,
      summary: 'Embeddings, Cosine Similarity, RAG architecture.',
    },
  });

  const c2Assign1 = await prisma.assignments.create({
    data: {
      course_id: course2.id,
      lesson_id: c2Lesson1.id,
      title: 'Bài tập: Xây Dựng AI Chatbot Tra Cứu Giáo Trình Môn Học',
      description: 'Viết module đọc file tài liệu PDF, phân đoạn văn bản và lưu vào cơ sở dữ liệu Vector để trả lời câu hỏi.',
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-10-20T23:59:00Z'),
    },
  });

  // Assessments & Grades cho Course 2
  const c2AssessAttendance = await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Chuyên Cần & Thảo Luận AI',
      type: 'OTHER',
      max_score: 10.0,
      weight: 10.0,
      due_date: new Date('2026-12-25T00:00:00Z'),
    },
  });
  const c2AssessAssign1 = await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Bài tập: Xây Dựng AI RAG Chatbot',
      type: 'ASSIGNMENT',
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-10-20T23:59:00Z'),
      assignment_id: c2Assign1.id,
    },
  });
  const c2AssessFinal = await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Đồ Án Nghiên Cứu AI Adaptive Learning',
      type: 'FINAL',
      max_score: 10.0,
      weight: 60.0,
      due_date: new Date('2026-12-30T23:59:00Z'),
    },
  });

  // Điểm mẫu cho Student 1 trong Khóa 2
  await prisma.grades.createMany({
    data: [
      { assessment_id: c2AssessAttendance.id, user_id: student1.id, score: 9.0, feedback: 'Tham gia tích cực thảo luận trên lớp.' },
      { assessment_id: c2AssessAssign1.id, user_id: student1.id, score: 8.5, feedback: 'Mô hình RAG hoạt động tốt với Qdrant.' },
    ],
  });

  // Ghi danh Student 1 và Student 5
  await prisma.enrollments.createMany({
    data: [
      { user_id: student1.id, course_id: course2.id, progress_percentage: 45.0, status: EnrollmentStatus.ACTIVE, enrollment_source: 'STUDENT' },
      { user_id: student5.id, course_id: course2.id, progress_percentage: 60.0, status: EnrollmentStatus.ACTIVE, enrollment_source: 'STUDENT' },
    ],
  });

  // ---------------------------------------------------------------------------
  // 8. KHÓA HỌC 3: LẬP TRÌNH WEB HIỆN ĐẠI FULLSTACK VỚI NEXT.JS 14 & TYPESCRIPT
  // ---------------------------------------------------------------------------
  const course3 = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: catWeb.id,
      title: 'Lập Trình Web Hiện Đại Fullstack với Next.js 14 & TypeScript',
      course_code: 'WEB204',
      description: 'Làm chủ công nghệ phát triển web hiện đại nhất hiện nay: React 18, Next.js 14 App Router, TypeScript, TailwindCSS, Server Actions và tích hợp API xác thực đa phân quyền bảo mật cao.',
      thumbnail_url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.INTERMEDIATE,
      start_date: new Date('2026-09-01T00:00:00Z'),
      end_date: new Date('2026-11-30T23:59:59Z'),
    },
  });

  await prisma.course_Materials.create({
    data: {
      course_id: course3.id,
      file_name: 'Slide_NextJS_14_App_Router_Architecture.pdf',
      file_url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800',
      file_type: 'pdf',
    },
  });

  const c3Lesson1 = await prisma.lessons.create({
    data: {
      course_id: course3.id,
      title: 'Bài 1: Khám phá Server Components và Kiến trúc App Router trong Next.js 14',
      content: 'Sự khác biệt giữa Client Component và Server Component. Chiến lược render SSR, SSG và streaming giao diện với Suspense.',
      order_index: 1,
      is_preview: true,
      summary: 'React Server Components, Next.js 14 fundamentals.',
    },
  });

  // Assessments & Grades cho Course 3
  const c3AssessAttendance = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Chuyên Cần & Thực Hành Lab',
      type: 'OTHER',
      max_score: 10.0,
      weight: 10.0,
      due_date: new Date('2026-11-20T00:00:00Z'),
    },
  });
  const c3AssessMidterm = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Kiểm Tra Giữa Kỳ: React & TypeScript',
      type: 'MIDTERM',
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-10-25T23:59:00Z'),
    },
  });
  const c3AssessFinal = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Dự Án Cuối Khóa: Next.js 14 Fullstack App',
      type: 'FINAL',
      max_score: 10.0,
      weight: 60.0,
      due_date: new Date('2026-11-30T23:59:00Z'),
    },
  });

  // Điểm mẫu cho Student 1 trong Khóa 3
  await prisma.grades.createMany({
    data: [
      { assessment_id: c3AssessAttendance.id, user_id: student1.id, score: 9.5, feedback: 'Đi học và nộp lab đầy đủ.' },
      { assessment_id: c3AssessMidterm.id, user_id: student1.id, score: 9.0, feedback: 'Nắm vững kiến thức TypeScript và Hooks.' },
    ],
  });

  await prisma.enrollments.createMany({
    data: [
      { user_id: student1.id, course_id: course3.id, progress_percentage: 80.0, status: EnrollmentStatus.ACTIVE, enrollment_source: 'STUDENT' },
      { user_id: student2.id, course_id: course3.id, progress_percentage: 10.0, status: EnrollmentStatus.ACTIVE, enrollment_source: 'INSTRUCTOR' },
      { user_id: student3.id, course_id: course3.id, progress_percentage: 30.0, status: EnrollmentStatus.ACTIVE, enrollment_source: 'INSTRUCTOR' },
    ],
  });

  // ---------------------------------------------------------------------------
  // 9. KHÓA HỌC 4: KỸ NGHỆ PHẦN MỀM CHUYÊN NGHIỆP: AGILE/SCRUM & DEVOPS
  // ---------------------------------------------------------------------------
  const course4 = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: catSE.id,
      title: 'Kỹ Nghệ Phần Mềm Chuyên Nghiệp: Agile/Scrum & CI/CD Pipeline',
      course_code: 'SE305',
      description: 'Trang bị quy trình phát triển phần mềm chuẩn công nghiệp: Quản lý dự án theo Agile/Scrum, kiểm thử tự động (Unit Test & Integration Test), Git flow chuyên nghiệp và xây dựng đường ống CI/CD tự động hóa kiểm định và đóng gói.',
      thumbnail_url: 'https://images.unsplash.com/photo-1618401471353-b98afee0b2eb?w=800&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.BEGINNER,
      start_date: new Date('2026-09-10T00:00:00Z'),
      end_date: new Date('2026-12-20T23:59:59Z'),
    },
  });

  // Assessments & Grades cho Course 4
  const c4AssessAttendance = await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Chuyên Cần & Họp Daily Scrum',
      type: 'OTHER',
      max_score: 10.0,
      weight: 10.0,
      due_date: new Date('2026-12-15T00:00:00Z'),
    },
  });
  const c4AssessGitFlow = await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Bài tập: Phối Hợp Nhánh & Git Flow',
      type: 'ASSIGNMENT',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-10T23:59:00Z'),
    },
  });
  const c4AssessMidterm = await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Kiểm Tra: Kỹ Năng Thiết Kế Kiến Trúc Agile',
      type: 'MIDTERM',
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-11-05T23:59:00Z'),
    },
  });
  const c4AssessFinal = await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Đồ Án: Xây Dựng CI/CD Pipeline & Deploy Production',
      type: 'FINAL',
      max_score: 10.0,
      weight: 40.0,
      due_date: new Date('2026-12-20T23:59:00Z'),
    },
  });

  // Điểm mẫu cho Student 1 trong Khóa 4
  await prisma.grades.createMany({
    data: [
      { assessment_id: c4AssessAttendance.id, user_id: student1.id, score: 9.0, feedback: 'Thực hiện vai trò Scrum Master xuất sắc.' },
      { assessment_id: c4AssessGitFlow.id, user_id: student1.id, score: 9.5, feedback: 'Xử lý Merge Conflict và Pull Request chuẩn chỉ.' },
    ],
  });

  await prisma.enrollments.create({
    data: {
      user_id: student1.id,
      course_id: course4.id,
      progress_percentage: 35.0,
      status: EnrollmentStatus.ACTIVE,
      enrollment_source: 'STUDENT',
    },
  });

  console.log('🎉 [SEED THÀNH CÔNG] Dữ liệu khóa học mới đã được nạp chuẩn chỉ 100%:');
  console.log('   📘 4 Khóa học chuyên sâu: INT3306, AI4012, WEB204, SE305');
  console.log('   📚 Đầy đủ Bài học, Tài liệu PDF/DOCX, Đề kiểm tra Quiz, Bài tập trọng số');
  console.log('   📊 Sổ điểm (Gradebook) của Giảng viên có sẵn điểm và bài nộp thực tế');
  console.log('   🗓️ Lịch học trực tuyến và Deadline bài tập tháng 09/2026');
  console.log('   👑 Giảng viên phụ trách: giangvien@lms.edu.vn / Giangvien@123456');
  console.log('   🎓 Học viên: sinhvien@lms.edu.vn (Mã: 22692271) / Sinhvien@123456');
}

main()
  .catch((e) => {
    console.error('❌ Lỗi khi seed dữ liệu:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
