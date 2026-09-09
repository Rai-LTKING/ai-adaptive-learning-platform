import { PrismaClient, Role, CourseStatus, CourseLevel, QuestionType, EnrollmentStatus, QuizType, AssessmentType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 [SEED] Bắt đầu dọn dẹp cơ sở dữ liệu cũ và khởi tạo dữ liệu mẫu chuẩn chỉ...');

  // 1. Dọn dẹp toàn bộ cơ sở dữ liệu theo thứ tự quan hệ khóa ngoại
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

  console.log('🧹 Đã xóa sạch toàn bộ dữ liệu cũ thành công!');

  const salt = await bcrypt.genSalt(10);

  // ---------------------------------------------------------------------------
  // 2. KHỞI TẠO TÀI KHOẢN NGƯỜI DÙNG (Admin, Giảng viên, Sinh viên)
  // ---------------------------------------------------------------------------
  const adminPasswordHash = await bcrypt.hash('Admin@123456', salt);
  const instructorPasswordHash = await bcrypt.hash('Giangvien@123456', salt);
  const studentPasswordHash = await bcrypt.hash('Sinhvien@123456', salt);
  const defaultPasswordHash = await bcrypt.hash('123456789', salt);

  // 2.1 Admin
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

  // 2.2 Giảng viên chính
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
      bio: 'Tiến sĩ Khoa học Máy tính với hơn 10 năm kinh nghiệm nghiên cứu và giảng dạy. Phụ trách Đề tài Nền tảng Học tập Thích ứng thông minh kết hợp AI.',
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

  // 2.3 Danh sách Sinh viên
  // Sinh viên 1: Sinh viên chính (Đã setup đầy đủ)
  const student1 = await prisma.users.create({
    data: {
      email: 'sinhvien@lms.edu.vn',
      student_code: '22692271',
      password_hash: studentPasswordHash,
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

  // Sinh viên 2: Trần Thị Bình
  const student2 = await prisma.users.create({
    data: {
      student_code: '22692272',
      email: 'tranbinh@lms.edu.vn',
      password_hash: studentPasswordHash,
      full_name: 'Trần Thị Bình',
      role: Role.STUDENT,
      is_verified: true,
      must_change_password: false,
      first_login_completed: true,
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

  // Sinh viên 3: Lê Văn Cường
  const student3 = await prisma.users.create({
    data: {
      student_code: '22692273',
      email: 'levancuong@lms.edu.vn',
      password_hash: studentPasswordHash,
      full_name: 'Lê Văn Cường',
      role: Role.STUDENT,
      is_verified: true,
      must_change_password: false,
      first_login_completed: true,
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

  // Sinh viên 4: Phạm Hoàng Dũng
  const student4 = await prisma.users.create({
    data: {
      email: 'hoangdung@lms.edu.vn',
      student_code: '22692274',
      password_hash: studentPasswordHash,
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

  // Sinh viên 5: Võ Thị Mai
  const student5 = await prisma.users.create({
    data: {
      email: 'vothimai@lms.edu.vn',
      student_code: '22692275',
      password_hash: studentPasswordHash,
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

  console.log('👤 Đã khởi tạo người dùng: 1 Admin, 1 Giảng viên, 5 Sinh viên.');

  // ---------------------------------------------------------------------------
  // 3. KHỞI TẠO DANH MỤC KHÓA HỌC
  // ---------------------------------------------------------------------------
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

  console.log('📂 Đã khởi tạo 4 danh mục đào tạo chuẩn.');

  const allStudents = [student1, student2, student3, student4, student5];

  // ---------------------------------------------------------------------------
  // 4. KHÓA HỌC 1: KIẾN TRÚC MICROSERVICES & CLOUD-NATIVE SYSTEMS (INT3306)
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

  // Materials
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
    ],
  });

  // 3 Lessons
  const c1L1 = await prisma.lessons.create({
    data: {
      course_id: course1.id,
      title: 'Bài 1: Nguyên lý Kiến trúc Microservices & Phân Tách Domain (DDD)',
      content: 'So sánh chi tiết giữa Monolithic và Microservices. Kỹ thuật Domain-Driven Design (DDD), xác định Bounded Context và nguyên tắc Database-per-service.',
      video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      order_index: 1,
      is_preview: true,
      summary: 'Khái niệm kiến trúc phân tán, tính độc lập khi scale, ưu và nhược điểm của microservices.',
    },
  });

  const c1L2 = await prisma.lessons.create({
    data: {
      course_id: course1.id,
      title: 'Bài 2: Giao tiếp Liên Dịch Vụ: REST API, gRPC & Message Broker',
      content: 'Xây dựng cơ chế giao tiếp đồng bộ với RESTful API và gRPC. Triển khai kiến trúc Event-Driven bất đồng bộ với Message Broker (RabbitMQ & Apache Kafka).',
      order_index: 2,
      is_preview: false,
      summary: 'Cơ chế đồng bộ vs bất đồng bộ, Pub/Sub pattern, xử lý Retry và Dead Letter Queue.',
    },
  });

  const c1L3 = await prisma.lessons.create({
    data: {
      course_id: course1.id,
      title: 'Bài 3: Tối ưu Hóa Hiệu Năng & Bộ Nhớ Đệm Phân Tán với Redis Cloud',
      content: 'Tích hợp Redis Caching cho API Gateway và các dịch vụ cốt lõi. Chiến lược Cache-Aside, Write-Through và kiểm soát Cache Invalidation.',
      order_index: 3,
      is_preview: false,
      summary: 'Tối ưu throughput, giảm tải database với Redis Cloud 13199.',
    },
  });

  // 1 Quiz
  const c1Quiz = await prisma.quizzes.create({
    data: {
      course_id: course1.id,
      lesson_id: c1L1.id,
      title: 'Quiz 01: Kiến Trúc Microservices & Docker Containers',
      time_limit: 15,
      pass_percentage: 60.0,
      quiz_type: QuizType.REGULAR,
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
            content: 'Ưu điểm lớn nhất của việc sử dụng Message Broker (RabbitMQ/Kafka) trong hệ thống phân tán là gì?',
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
          {
            content: 'Lợi ích chính của API Gateway trong kiến trúc Microservices là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Điểm truy cập duy nhất (Single Point of Entry), xác thực tập trung và định tuyến request',
              'B. Thay thế hoàn toàn cơ sở dữ liệu',
              'C. Tự động viết mã frontend',
              'D. Quản lý hệ điều hành máy chủ',
            ],
            correct_answer: 'A',
            explanation: 'API Gateway đứng trước các service nội bộ để xử lý định tuyến, xác thực token, rate limit và ẩn giấu hạ tầng mạng nội bộ.',
          },
        ],
      },
    },
  });

  const c1Midterm = await prisma.quizzes.create({
    data: {
      course_id: course1.id,
      title: 'Kiểm Tra Giữa Kỳ: Thiết Kế Hệ Thống Microservices',
      time_limit: 45,
      pass_percentage: 50.0,
      quiz_type: QuizType.MIDTERM,
      due_date: new Date('2026-10-18T23:59:00Z'),
      questions: {
        create: [
          {
            content: 'Chiến lược phân tách cơ sở dữ liệu (Database Decomposition) phổ biến trong Microservices là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Database per Service và Saga Pattern cho phân tán giao dịch',
              'B. Shared Database cho toàn bộ các service',
              'C. Không lưu trữ dữ liệu',
              'D. Dùng chung 1 bảng users',
            ],
            correct_answer: 'A',
            explanation: 'Database per Service kết hợp Saga Pattern giúp quản lý tính nhất quán dữ liệu phân tán.',
          },
        ],
      },
    },
  });

  const c1Final = await prisma.quizzes.create({
    data: {
      course_id: course1.id,
      title: 'Thi Kết Thúc Học Phần: Kiến Trúc Microservices & Cloud-Native',
      time_limit: 60,
      pass_percentage: 50.0,
      quiz_type: QuizType.FINAL,
      due_date: new Date('2026-12-15T23:59:00Z'),
      questions: {
        create: [
          {
            content: 'Trong Kubernetes, Service Mesh (ví dụ Istio) hỗ trợ tính năng quan trọng nào?',
            type: QuestionType.MCQ,
            options: [
              'A. Quản lý lưu lượng (Traffic Management), mTLS security và Observability giữa các service',
              'B. Tự động viết unit tests',
              'C. Quản lý tài khoản ngân hàng',
              'D. Thay thế Docker engine',
            ],
            correct_answer: 'A',
            explanation: 'Service Mesh cung cấp hạ tầng kết nối mTLS, định tuyến traffic canary và quan sát luồng gọi service.',
          },
        ],
      },
    },
  });

  // 2 Assignments
  const c1Assign1 = await prisma.assignments.create({
    data: {
      course_id: course1.id,
      lesson_id: c1L1.id,
      title: 'Bài tập 01: Thiết Kế Lược Đồ CSDL & API Gateway',
      description: 'Sinh viên nộp tài liệu phân tích hệ thống gồm ERD tối thiểu 10 thực thể và bảng đặc tả danh sách Endpoint RESTful API chuẩn hóa.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-25T23:59:00Z'),
    },
  });

  const c1Assign2 = await prisma.assignments.create({
    data: {
      course_id: course1.id,
      lesson_id: c1L2.id,
      title: 'Bài tập 02: Xây Dựng Hàng Đợi Thông Báo Với RabbitMQ & Redis',
      description: 'Triển khai dịch vụ Notification Service kết nối Message Broker để xử lý gửi thông báo bất đồng bộ khi sinh viên nộp bài.',
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-10-15T23:59:00Z'),
    },
  });

  // Assessments for Course 1
  const c1AssessAttendance = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Chuyên Cần & Tương Tác Lớp',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-25T00:00:00Z'),
    },
  });

  const c1AssessQuiz = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Quiz 01: Kiến Trúc Microservices',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-28T23:59:00Z'),
      quiz_id: c1Quiz.id,
    },
  });

  const c1AssessA1 = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Bài tập 01: Thiết Kế API & DB',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-25T23:59:00Z'),
      assignment_id: c1Assign1.id,
    },
  });

  const c1AssessA2 = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Bài tập 02: Message Queue & Redis Cache',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-15T23:59:00Z'),
      assignment_id: c1Assign2.id,
    },
  });

  const c1AssessMidterm = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Kiểm Tra Giữa Kỳ: Microservices',
      type: AssessmentType.MIDTERM,
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-10-18T23:59:00Z'),
      quiz_id: c1Midterm.id,
    },
  });

  const c1AssessFinal = await prisma.assessments.create({
    data: {
      course_id: course1.id,
      title: 'Thi Kết Thúc Học Phần: Microservices',
      type: AssessmentType.FINAL,
      max_score: 10.0,
      weight: 50.0,
      due_date: new Date('2026-12-15T23:59:00Z'),
      quiz_id: c1Final.id,
    },
  });

  // Calendar Events for Course 1
  await prisma.calendar_Events.createMany({
    data: [
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Buổi 01: Khởi động Học phần & Phân tách Domain Microservices',
        description: 'Buổi học trực tuyến: Giới thiệu đề tài, kiến trúc vi dịch vụ và thiết lập Docker Compose.',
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
        description: 'Demo thực hành đẩy message vào RabbitMQ và cache dữ liệu với Redis Cloud.',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-22T08:00:00Z'),
        end_time: new Date('2026-09-22T10:30:00Z'),
        meeting_url: 'https://meet.jit.si/LMS_Microservices_Live_02',
        is_mandatory: true,
      },
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Hạn nộp: Bài tập 01: Thiết Kế Lược Đồ CSDL & API Gateway',
        description: 'Nộp báo cáo phân tích ERD và danh sách API endpoints.',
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
        description: 'Bài kiểm tra trắc nghiệm 15 phút đánh giá kiến thức vi dịch vụ.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-09-28T23:59:00Z'),
        end_time: new Date('2026-09-28T23:59:00Z'),
        metadata: { quiz_id: c1Quiz.id, time_limit: 15 },
        is_mandatory: true,
      },
      {
        course_id: course1.id,
        created_by: instructorUser.id,
        title: 'Hạn nộp: Bài tập 02: Xây Dựng Hàng Đợi Thông Báo Với RabbitMQ & Redis',
        description: 'Nộp mã nguồn và video demo Notification Service.',
        event_type: 'ASSIGNMENT_DEADLINE',
        start_time: new Date('2026-10-15T23:59:00Z'),
        end_time: new Date('2026-10-15T23:59:00Z'),
        metadata: { assignment_id: c1Assign2.id },
        is_mandatory: true,
      },
    ],
  });

  // ---------------------------------------------------------------------------
  // 5. KHÓA HỌC 2: TRÍ TUỆ NHÂN TẠO, RAG & HỌC TẬP THÍCH ỨNG (AI4012)
  // ---------------------------------------------------------------------------
  const course2 = await prisma.courses.create({
    data: {
      instructor_id: instructorUser.id,
      category_id: catAI.id,
      title: 'Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng (AI Adaptive Learning)',
      course_code: 'AI4012',
      description: 'Nghiên cứu ứng dụng các kỹ thuật AI tiên tiến: Retrieval-Augmented Generation (RAG), Vector Database (Qdrant), nhúng dữ liệu (Embeddings) và các mô hình học sâu để xây dựng gia sư ảo (AI Tutor) và thuật toán dự đoán rủi ro học tập của sinh viên.',
      thumbnail_url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=800&auto=format&fit=crop&q=80',
      status: CourseStatus.PUBLISHED,
      level: CourseLevel.ADVANCED,
      start_date: new Date('2026-09-05T00:00:00Z'),
      end_date: new Date('2026-12-31T23:59:59Z'),
    },
  });

  // 3 Lessons
  const c2L1 = await prisma.lessons.create({
    data: {
      course_id: course2.id,
      title: 'Bài 1: Nguyên lý Retrieval-Augmented Generation (RAG) & Vector Database',
      content: 'Tìm hiểu cách thức hoạt động của mô hình RAG, chuyển đổi văn bản thành Vector Embeddings và đánh chỉ mục trên Qdrant Vector Store.',
      order_index: 1,
      is_preview: true,
      summary: 'Embeddings, Cosine Similarity, RAG architecture.',
    },
  });

  const c2L2 = await prisma.lessons.create({
    data: {
      course_id: course2.id,
      title: 'Bài 2: Tích hợp Large Language Models (Gemini / OpenAI) cho AI Tutor',
      content: 'Kỹ thuật Prompt Engineering nâng cao: Few-shot prompting, Chain of Thought và ReAct pattern để xây dựng trợ giảng AI trả lời câu hỏi môn học.',
      order_index: 2,
      is_preview: false,
      summary: 'Prompt design, LLM temperature, grounding context.',
    },
  });

  const c2L3 = await prisma.lessons.create({
    data: {
      course_id: course2.id,
      title: 'Bài 3: Thuật Toán Học Tập Thích Ứng & Phân Tích Hành Vi Học Viên',
      content: 'Mô hình phân tích dữ liệu tương tác học tập, tính toán điểm cảnh báo rủi ro (risk score) và tự động gợi ý lộ trình ôn tập cá nhân hóa.',
      order_index: 3,
      is_preview: false,
      summary: 'Learning analytics, adaptive recommendation, prediction models.',
    },
  });

  // 1 Quiz
  const c2Quiz = await prisma.quizzes.create({
    data: {
      course_id: course2.id,
      lesson_id: c2L1.id,
      title: 'Quiz 01: Công Nghệ RAG & Vector Embeddings',
      time_limit: 15,
      pass_percentage: 60.0,
      quiz_type: QuizType.REGULAR,
      questions: {
        create: [
          {
            content: 'Thành phần cốt lõi của kỹ thuật RAG (Retrieval-Augmented Generation) là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Truy xuất tài liệu phù hợp từ cơ sở dữ liệu ngoài rồi cung cấp làm ngữ cảnh cho LLM',
              'B. Huấn luyện lại toàn bộ mô hình ngôn ngữ lớn từ đầu',
              'C. Nén file PDF thành file zip',
              'D. Thay thế cơ sở dữ liệu quan hệ bằng file JSON',
            ],
            correct_answer: 'A',
            explanation: 'RAG truy xuất các đoạn văn bản liên quan nhất từ Vector Database để làm ngữ cảnh chuẩn xác cho mô hình AI trả lời mà không cần fine-tune.',
          },
          {
            content: 'Độ đo khoảng cách phổ biến nhất để so sánh sự tương đồng giữa 2 Vector Embeddings là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Khoảng cách Manhattan',
              'B. Cosine Similarity (Độ tương đồng Cosine)',
              'C. Hamming distance',
              'D. Jaccard index',
            ],
            correct_answer: 'B',
            explanation: 'Cosine Similarity đo góc giữa hai vector trong không gian đa chiều, phản ánh chính xác độ tương đồng ngữ nghĩa bất kể độ dài văn bản.',
          },
          {
            content: 'Mục đích chính của Adaptive Learning (Học tập thích ứng) là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Bắt buộc tất cả sinh viên làm cùng một bài tập giống hệt nhau',
              'B. Tự động điều chỉnh lộ trình, nội dung và độ khó bài học phù hợp với năng lực từng sinh viên',
              'C. Tự động cho điểm 10 cho mọi học viên',
              'D. Tắt tính năng làm bài kiểm tra',
            ],
            correct_answer: 'B',
            explanation: 'Học tập thích ứng phân tích năng lực và tiến độ của từng người học để đưa ra gợi ý nội dung và tốc độ học tập phù hợp nhất.',
          },
          {
            content: 'Trong hệ thống AI Tutor, hiện tượng "Hallucination" (ảo giác) của LLM có thể giảm thiểu bằng cách nào?',
            type: QuestionType.MCQ,
            options: [
              'A. Tăng nhiệt độ (temperature) lên mức tối đa',
              'B. Grounding ngữ cảnh bằng tài liệu giáo trình chính thống qua RAG',
              'C. Không cung cấp tài liệu tham khảo nào',
              'D. Xóa bỏ hoàn toàn câu lệnh prompt',
            ],
            correct_answer: 'B',
            explanation: 'Cung cấp tài liệu giáo trình cụ thể trong prompt qua RAG buộc mô hình chỉ trả lời dựa trên sự thật có trong tài liệu.',
          },
        ],
      },
    },
  });

  // 2 Assignments
  const c2Assign1 = await prisma.assignments.create({
    data: {
      course_id: course2.id,
      lesson_id: c2L1.id,
      title: 'Bài tập 01: Xây Dựng AI Chatbot Tra Cứu Giáo Trình Môn Học',
      description: 'Viết module phân tích tài liệu PDF, phân đoạn văn bản và lưu vào Vector Store để trả lời câu hỏi.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-10T23:59:00Z'),
    },
  });

  const c2Assign2 = await prisma.assignments.create({
    data: {
      course_id: course2.id,
      lesson_id: c2L2.id,
      title: 'Bài tập 02: Thuật Toán Gợi Ý Bài Học Thích Ứng (Adaptive Recommendation)',
      description: 'Xây dựng thuật toán phân tích kết quả quiz để đề xuất bài học tiếp theo phù hợp với điểm yếu của học viên.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-05T23:59:00Z'),
    },
  });

  // Assessments for Course 2
  await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Chuyên Cần & Thảo Luận AI',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-20T00:00:00Z'),
    },
  });
  await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Quiz 01: RAG & Vector Embeddings',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-30T23:59:00Z'),
      quiz_id: c2Quiz.id,
    },
  });
  await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Bài tập 01: Xây Dựng AI Chatbot Tra Cứu',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-10T23:59:00Z'),
      assignment_id: c2Assign1.id,
    },
  });
  await prisma.assessments.create({
    data: {
      course_id: course2.id,
      title: 'Bài tập 02: Thuật Toán Gợi Ý Thích Ứng',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-05T23:59:00Z'),
      assignment_id: c2Assign2.id,
    },
  });

  // Calendar Events for Course 2
  await prisma.calendar_Events.createMany({
    data: [
      {
        course_id: course2.id,
        created_by: instructorUser.id,
        title: 'Buổi 01: Giới thiệu Mô hình RAG & Cơ sở dữ liệu Vector',
        description: 'Lớp học trực tuyến: Tìm hiểu kiến trúc RAG, embedding text và demo Qdrant Vector Store.',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-17T13:30:00Z'),
        end_time: new Date('2026-09-17T16:00:00Z'),
        meeting_url: 'https://meet.jit.si/LMS_AI_RAG_Live_01',
        is_mandatory: true,
      },
      {
        course_id: course2.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Làm Quiz 01: RAG & Vector Embeddings',
        description: 'Kiểm tra trắc nghiệm 15 phút về RAG và vector embeddings.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-09-30T23:59:00Z'),
        end_time: new Date('2026-09-30T23:59:00Z'),
        metadata: { quiz_id: c2Quiz.id, time_limit: 15 },
        is_mandatory: true,
      },
      {
        course_id: course2.id,
        created_by: instructorUser.id,
        title: 'Hạn nộp: Bài tập 01: Xây Dựng AI Chatbot Tra Cứu Giáo Trình Môn Học',
        description: 'Nộp source code module chatbot tích hợp Gemini API.',
        event_type: 'ASSIGNMENT_DEADLINE',
        start_time: new Date('2026-10-10T23:59:00Z'),
        end_time: new Date('2026-10-10T23:59:00Z'),
        metadata: { assignment_id: c2Assign1.id },
        is_mandatory: true,
      },
    ],
  });

  // ---------------------------------------------------------------------------
  // 6. KHÓA HỌC 3: LẬP TRÌNH WEB HIỆN ĐẠI FULLSTACK VỚI NEXT.JS 14 (WEB204)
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

  // 3 Lessons
  const c3L1 = await prisma.lessons.create({
    data: {
      course_id: course3.id,
      title: 'Bài 1: Khám phá Server Components và Kiến trúc App Router trong Next.js 14',
      content: 'Sự khác biệt giữa Client Component và Server Component. Chiến lược render SSR, SSG và streaming giao diện với Suspense.',
      order_index: 1,
      is_preview: true,
      summary: 'React Server Components, Next.js 14 fundamentals.',
    },
  });

  const c3L2 = await prisma.lessons.create({
    data: {
      course_id: course3.id,
      title: 'Bài 2: Quản Lý Trạng Thái Toàn Cục & Tối Ưu Trải Nghiệm UI với TailwindCSS',
      content: 'Áp dụng React Context, custom hooks, micro-animations và xây dựng hệ thống component tái sử dụng chuẩn responsive.',
      order_index: 2,
      is_preview: false,
      summary: 'State management, custom hooks, Tailwind layout.',
    },
  });

  const c3L3 = await prisma.lessons.create({
    data: {
      course_id: course3.id,
      title: 'Bài 3: Xác Thực Phân Quyền Đa Tầng (RBAC) & Tích Hợp API RESTful',
      content: 'Triển khai JWT HttpOnly Cookies, Middleware bảo vệ route trong Next.js và xử lý xử lý lỗi API mượt mà.',
      order_index: 3,
      is_preview: false,
      summary: 'JWT auth, role-based protection, API client.',
    },
  });

  // Quizzes for Course 3: Practice, Regular, Midterm, Final
  const c3QuizPractice = await prisma.quizzes.create({
    data: {
      course_id: course3.id,
      title: 'Ôn tập: Nền Tảng TypeScript & Modern ES6+',
      time_limit: 10,
      pass_percentage: 50.0,
      quiz_type: QuizType.PRACTICE,
      questions: {
        create: [
          {
            content: 'Trong TypeScript, kiểu dữ liệu nào đại diện cho tập hợp giá trị không thể thay đổi?',
            type: QuestionType.MCQ,
            options: ['A. readonly tuple / as const', 'B. let', 'C. any', 'D. var'],
            correct_answer: 'A',
            explanation: 'Dùng "as const" hoặc modifier "readonly" để tạo kiểu bất biến.',
          },
        ],
      },
    },
  });

  const c3Quiz = await prisma.quizzes.create({
    data: {
      course_id: course3.id,
      lesson_id: c3L1.id,
      title: 'Quiz 01: Next.js 14 App Router & TypeScript Core',
      time_limit: 15,
      pass_percentage: 60.0,
      quiz_type: QuizType.REGULAR,
      questions: {
        create: [
          {
            content: 'Mặc định trong Next.js App Router, các component trong thư mục app/ là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. React Server Components (RSC)',
              'B. Client Components',
              'C. Class Components',
              'D. Web Workers',
            ],
            correct_answer: 'A',
            explanation: 'Trong App Router của Next.js 14, mọi component mặc định là React Server Components trừ khi có chỉ thị "use client".',
          },
          {
            content: 'Chỉ thị nào dùng để chuyển một Component thành Client Component trong Next.js?',
            type: QuestionType.MCQ,
            options: [
              'A. "use client"',
              'B. "use server"',
              'C. "enable client"',
              'D. "client only"',
            ],
            correct_answer: 'A',
            explanation: 'Chỉ thị "use client" đặt ở dòng đầu tiên của file sẽ đánh dấu component đó được render và xử lý sự kiện trên trình duyệt client.',
          },
          {
            content: 'Lợi ích chính của việc sử dụng TypeScript trong dự án Next.js quy mô lớn là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Phát hiện lỗi kiểu dữ liệu ngay khi viết code (Compile-time Type Checking) và tự động gợi ý code',
              'B. Giúp ứng dụng chạy nhanh hơn 100 lần',
              'C. Tự động sinh giao diện không cần CSS',
              'D. Không cần kiểm thử phần mềm nữa',
            ],
            correct_answer: 'A',
            explanation: 'TypeScript cung cấp static typing mạnh mẽ giúp giảm thiểu runtime bugs và tăng tốc độ phát triển nhóm.',
          },
          {
            content: 'Trong Next.js 14, Server Actions cho phép thực hiện điều gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Chạy code server-side trực tiếp từ các hàm gọi trong component mà không cần tự tạo API route thủ công',
              'B. Tăng tốc độ đường truyền internet',
              'C. Thay đổi màu sắc trình duyệt',
              'D. Tự động tải video YouTube',
            ],
            correct_answer: 'A',
            explanation: 'Server Actions cho phép gọi các hàm chạy trên máy chủ để mutate dữ liệu với tính năng tích hợp cache revalidation mạnh mẽ.',
          },
        ],
      },
    },
  });

  const c3Midterm = await prisma.quizzes.create({
    data: {
      course_id: course3.id,
      title: 'Kiểm Tra Giữa Kỳ: Lập Trình Next.js 14 & State Management',
      time_limit: 45,
      pass_percentage: 50.0,
      quiz_type: QuizType.MIDTERM,
      due_date: new Date('2026-10-20T23:59:00Z'),
      questions: {
        create: [
          {
            content: 'Kỹ thuật nào trong Next.js giúp giảm kích thước gói JavaScript tải về trình duyệt client nhất?',
            type: QuestionType.MCQ,
            options: [
              'A. Sử dụng React Server Components cho các phần tĩnh và chỉ dùng Client Components ở nơi có tương tác',
              'B. Import tất cả thư viện vào layout',
              'C. Tắt tính năng nén gzip',
              'D. Dùng inline base64 cho tất cả ảnh',
            ],
            correct_answer: 'A',
            explanation: 'RSC chạy hoàn toàn trên server, mã nguồn thư viện không bị đóng gói vào bundle gửi về client.',
          },
        ],
      },
    },
  });

  const c3Final = await prisma.quizzes.create({
    data: {
      course_id: course3.id,
      title: 'Thi Kết Thúc Học Phần: Next.js 14 & Fullstack Production Deployment',
      time_limit: 60,
      pass_percentage: 50.0,
      quiz_type: QuizType.FINAL,
      due_date: new Date('2026-11-28T23:59:00Z'),
      questions: {
        create: [
          {
            content: 'Để bảo mật JWT HttpOnly Cookie chống lại tấn công XSS và CSRF, cấu hình cờ cookie nào sau đây là chuẩn nhất?',
            type: QuestionType.MCQ,
            options: [
              'A. httpOnly: true, secure: true, sameSite: "lax" hoặc "strict"',
              'B. httpOnly: false, secure: false',
              'C. Lưu JWT vào localStorage và không đặt cờ gì',
              'D. Đính kèm token vào URL query parameter',
            ],
            correct_answer: 'A',
            explanation: 'HttpOnly ngăn JavaScript truy cập cướp token, Secure đảm bảo chỉ gửi qua HTTPS và SameSite chống tấn công CSRF.',
          },
        ],
      },
    },
  });

  // 2 Assignments
  const c3Assign1 = await prisma.assignments.create({
    data: {
      course_id: course3.id,
      lesson_id: c3L1.id,
      title: 'Bài tập 01: Xây Dựng Trang Chi Tiết Khóa Học Với Next.js 14 & Tailwind',
      description: 'Thiết kế giao diện trang khóa học chuẩn UX/UI gồm banner, danh sách tab, thanh tiến độ và thông tin giảng viên.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-24T23:59:00Z'),
    },
  });

  const c3Assign2 = await prisma.assignments.create({
    data: {
      course_id: course3.id,
      lesson_id: c3L3.id,
      title: 'Bài tập 02: Tích Hợp Xác Thực JWT Đa Phân Quyền & Route Guard Middleware',
      description: 'Viết Next.js Middleware để chặn các trang nhạy cảm theo Role: STUDENT, INSTRUCTOR, ADMIN.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-25T23:59:00Z'),
    },
  });

  // Assessments for Course 3 (Standard 4 Categories)
  const c3AssessLab = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Chuyên Cần & Thực Hành Lab',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-20T00:00:00Z'),
    },
  });

  const c3AssessQuiz = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Quiz 01: Next.js 14 App Router',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-27T23:59:00Z'),
      quiz_id: c3Quiz.id,
    },
  });

  const c3AssessA1 = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Bài tập 01: Giao Diện Khóa Học Next.js',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-24T23:59:00Z'),
      assignment_id: c3Assign1.id,
    },
  });

  const c3AssessA2 = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Bài tập 02: Xác Thực JWT & Middleware',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-25T23:59:00Z'),
      assignment_id: c3Assign2.id,
    },
  });

  const c3AssessMidterm = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Kiểm Tra Giữa Kỳ: Next.js 14',
      type: AssessmentType.MIDTERM,
      max_score: 10.0,
      weight: 30.0,
      due_date: new Date('2026-10-20T23:59:00Z'),
      quiz_id: c3Midterm.id,
    },
  });

  const c3AssessFinal = await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Thi Kết Thúc Học Phần: Next.js 14',
      type: AssessmentType.FINAL,
      max_score: 10.0,
      weight: 50.0,
      due_date: new Date('2026-11-28T23:59:00Z'),
      quiz_id: c3Final.id,
    },
  });

  await prisma.assessments.create({
    data: {
      course_id: course3.id,
      title: 'Ôn tập Nền Tảng TypeScript',
      type: AssessmentType.PRACTICE,
      max_score: 10.0,
      weight: 0.0,
      due_date: new Date('2026-09-20T23:59:00Z'),
      quiz_id: c3QuizPractice.id,
    },
  });

  // Calendar Events for Course 3
  await prisma.calendar_Events.createMany({
    data: [
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Buổi 01: Thực hành Xây Dựng Dự Án Next.js 14 App Router',
        description: 'Hướng dẫn thiết lập cấu trúc Monorepo và viết component React Server Components.',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-18T08:00:00Z'),
        end_time: new Date('2026-09-18T10:30:00Z'),
        meeting_url: 'https://meet.jit.si/LMS_NextJS_Live_01',
        is_mandatory: true,
      },
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Lớp Học Trực Tuyến: Giải Đáp Thắc Mắc & Hướng Dẫn Đồ Án Next.js 14',
        description: 'Phòng học trực tuyến Google Meet. Link: https://meet.google.com/lms-nextjs-class, Mã cuộc họp: lms-nextjs-class, Passcode: 2026',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-21T08:00:00Z'),
        end_time: new Date('2026-09-21T10:30:00Z'),
        meeting_url: 'https://meet.google.com/lms-nextjs-class',
        is_mandatory: true,
      },
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Hạn nộp: Bài tập 01: Xây Dựng Trang Chi Tiết Khóa Học',
        description: 'Hạn nộp bài tập thiết kế UI trang khóa học.',
        event_type: 'ASSIGNMENT_DEADLINE',
        start_time: new Date('2026-09-24T23:59:00Z'),
        end_time: new Date('2026-09-24T23:59:00Z'),
        metadata: { assignment_id: c3Assign1.id },
        is_mandatory: true,
      },
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Hạn nộp: Bài tập 02: Tích Hợp Xác Thực JWT Đa Phân Quyền & Route Guard Middleware',
        description: 'Hạn nộp bài tập bảo mật JWT và Middleware Next.js 14.',
        event_type: 'ASSIGNMENT_DEADLINE',
        start_time: new Date('2026-10-25T23:59:00Z'),
        end_time: new Date('2026-10-25T23:59:00Z'),
        metadata: { assignment_id: c3Assign2.id },
        is_mandatory: true,
      },
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Làm Quiz 01 - Next.js 14 App Router & TypeScript',
        description: 'Làm bài kiểm tra trắc nghiệm 15 phút về Server Components và TypeScript.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-09-27T23:59:00Z'),
        end_time: new Date('2026-09-27T23:59:00Z'),
        metadata: { quiz_id: c3Quiz.id, time_limit: 15 },
        is_mandatory: true,
      },
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Kiểm Tra Giữa Kỳ: Next.js 14',
        description: 'Bài kiểm tra trắc nghiệm giữa kỳ đánh giá kiến thức tổng hợp.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-10-20T23:59:00Z'),
        end_time: new Date('2026-10-20T23:59:00Z'),
        metadata: { quiz_id: c3Midterm.id },
        is_mandatory: true,
      },
      {
        course_id: course3.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Thi Kết Thúc Học Phần: Next.js 14',
        description: 'Đề thi trắc nghiệm kết thúc học phần Lập trình Web Hiện đại.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-11-28T23:59:00Z'),
        end_time: new Date('2026-11-28T23:59:00Z'),
        metadata: { quiz_id: c3Final.id },
        is_mandatory: true,
      },
    ],
  });

  // ---------------------------------------------------------------------------
  // 7. KHÓA HỌC 4: KỸ NGHỆ PHẦN MỀM CHUYÊN NGHIỆP: AGILE/SCRUM & DEVOPS (SE305)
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

  // 3 Lessons
  const c4L1 = await prisma.lessons.create({
    data: {
      course_id: course4.id,
      title: 'Bài 1: Khung Làm Việc Agile/Scrum & Quản Lý Sprint Chuyên Nghiệp',
      content: 'Tìm hiểu các vai trò trong Scrum (Product Owner, Scrum Master, Dev Team), các sự kiện Sprint Planning, Daily Scrum, Sprint Review và Sprint Retrospective.',
      order_index: 1,
      is_preview: true,
      summary: 'Agile manifesto, Scrum ceremonies, User Stories.',
    },
  });

  const c4L2 = await prisma.lessons.create({
    data: {
      course_id: course4.id,
      title: 'Bài 2: Quy Chuẩn Phối Hợp Mã Nguồn với Git Flow & Pull Request Review',
      content: 'Thiết lập quy tắc phân nhánh (feature, develop, release, hotfix), giải quyết conflict và văn hóa review code chuyên nghiệp.',
      order_index: 2,
      is_preview: false,
      summary: 'Git branching strategy, code review guidelines.',
    },
  });

  const c4L3 = await prisma.lessons.create({
    data: {
      course_id: course4.id,
      title: 'Bài 3: Thiết Lập CI/CD Pipeline Tự Động Hóa Với GitHub Actions & Docker',
      content: 'Viết workflow tự động chạy linting, unit test, build docker image và triển khai lên môi trường staging.',
      order_index: 3,
      is_preview: false,
      summary: 'CI/CD pipelines, automated testing, container deployment.',
    },
  });

  // 1 Quiz
  const c4Quiz = await prisma.quizzes.create({
    data: {
      course_id: course4.id,
      lesson_id: c4L1.id,
      title: 'Quiz 01: Quy Trình Phát Triển Agile/Scrum',
      time_limit: 15,
      pass_percentage: 60.0,
      quiz_type: QuizType.REGULAR,
      questions: {
        create: [
          {
            content: 'Trong mô hình Scrum, ai chịu trách nhiệm tối ưu hóa giá trị của sản phẩm và quản lý Product Backlog?',
            type: QuestionType.MCQ,
            options: [
              'A. Product Owner (PO)',
              'B. Scrum Master',
              'C. Developers',
              'D. Khách hàng bên ngoài',
            ],
            correct_answer: 'A',
            explanation: 'Product Owner là người duy nhất sở hữu và sắp xếp độ ưu tiên của các hạng mục trong Product Backlog.',
          },
          {
            content: 'Mục đích chính của cuộc họp Daily Scrum (Họp đứng hàng ngày) là gì?',
            type: QuestionType.MCQ,
            options: [
              'A. Báo cáo thành tích cho giám đốc',
              'B. Đồng bộ hóa tiến độ, rà soát công việc đã làm và nhận diện trở ngại (impediments)',
              'C. Phân tích thiết kế hệ thống chi tiết',
              'D. Đàm phán hợp đồng tài chính',
            ],
            correct_answer: 'B',
            explanation: 'Daily Scrum kéo dài tối đa 15 phút để nhóm phát triển đồng bộ công việc và phát hiện các nút thắt cản trở tiến độ.',
          },
          {
            content: 'Khái niệm "CI" trong CI/CD đại diện cho thuật ngữ nào?',
            type: QuestionType.MCQ,
            options: [
              'A. Continuous Integration (Tích hợp liên tục)',
              'B. Code Inspection',
              'C. Cloud Infrastructure',
              'D. Central Interface',
            ],
            correct_answer: 'A',
            explanation: 'Continuous Integration là kỹ thuật tự động kiểm tra, build và test mã nguồn mỗi khi thành viên trong nhóm tạo Pull Request.',
          },
          {
            content: 'Trong quy trình Git Flow, nhánh nào luôn đại diện cho trạng thái sản phẩm sẵn sàng triển khai (Production-ready)?',
            type: QuestionType.MCQ,
            options: [
              'A. main (hoặc master)',
              'B. develop',
              'C. feature',
              'D. experimental',
            ],
            correct_answer: 'A',
            explanation: 'Nhánh main phản ánh mã nguồn ổn định nhất đã được kiểm thử kỹ càng để bàn giao cho khách hàng hoặc đưa lên production.',
          },
        ],
      },
    },
  });

  // 2 Assignments
  const c4Assign1 = await prisma.assignments.create({
    data: {
      course_id: course4.id,
      lesson_id: c4L2.id,
      title: 'Bài tập 01: Phối Hợp Nhánh & Xử Lý Merge Conflict Chuẩn Git Flow',
      description: 'Thực hành tạo nhánh tính năng, giải quyết xung đột mã nguồn và tạo Pull Request có mô tả chuẩn.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-08T23:59:00Z'),
    },
  });

  const c4Assign2 = await prisma.assignments.create({
    data: {
      course_id: course4.id,
      lesson_id: c4L3.id,
      title: 'Bài tập 02: Viết GitHub Actions Workflow Tự Động Kiểm Thử & Build Docker',
      description: 'Xây dựng file workflow .github/workflows/ci.yml kiểm định mã nguồn Node.js.',
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-12T23:59:00Z'),
    },
  });

  // Assessments for Course 4
  await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Chuyên Cần & Họp Daily Scrum',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-12-15T00:00:00Z'),
    },
  });
  await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Quiz 01: Quy Trình Agile/Scrum',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-09-29T23:59:00Z'),
      quiz_id: c4Quiz.id,
    },
  });
  await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Bài tập 01: Git Flow & Merge Conflict',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-10-08T23:59:00Z'),
      assignment_id: c4Assign1.id,
    },
  });
  await prisma.assessments.create({
    data: {
      course_id: course4.id,
      title: 'Bài tập 02: CI/CD Pipeline GitHub Actions',
      type: AssessmentType.REGULAR,
      max_score: 10.0,
      weight: 20.0,
      due_date: new Date('2026-11-12T23:59:00Z'),
      assignment_id: c4Assign2.id,
    },
  });

  // Calendar Events for Course 4
  await prisma.calendar_Events.createMany({
    data: [
      {
        course_id: course4.id,
        created_by: instructorUser.id,
        title: 'Buổi 01: Thiết lập Quy trình Agile/Scrum & Sprint 0',
        description: 'Lớp học trực tuyến: Hướng dẫn lập bảng Trello/Jira và chia User Story.',
        event_type: 'CLASS_SESSION',
        start_time: new Date('2026-09-19T08:00:00Z'),
        end_time: new Date('2026-09-19T10:30:00Z'),
        meeting_url: 'https://meet.jit.si/LMS_Agile_Live_01',
        is_mandatory: true,
      },
      {
        course_id: course4.id,
        created_by: instructorUser.id,
        title: 'Hạn chót: Làm Quiz 01 - Quy Trình Phát Triển Agile/Scrum',
        description: 'Bài kiểm tra trắc nghiệm 15 phút về khung Scrum và vai trò.',
        event_type: 'QUIZ_DEADLINE',
        start_time: new Date('2026-09-29T23:59:00Z'),
        end_time: new Date('2026-09-29T23:59:00Z'),
        metadata: { quiz_id: c4Quiz.id, time_limit: 15 },
        is_mandatory: true,
      },
      {
        course_id: course4.id,
        created_by: instructorUser.id,
        title: 'Hạn nộp: Bài tập 01: Phối Hợp Nhánh & Xử Lý Merge Conflict',
        description: 'Nộp link Pull Request GitHub mô tả quá trình xử lý conflict.',
        event_type: 'ASSIGNMENT_DEADLINE',
        start_time: new Date('2026-10-08T23:59:00Z'),
        end_time: new Date('2026-10-08T23:59:00Z'),
        metadata: { assignment_id: c4Assign1.id },
        is_mandatory: true,
      },
    ],
  });

  console.log('📚 Đã khởi tạo 4 khóa học đầy đủ bài giảng, bài tập, quiz, sổ điểm và lịch học.');

  // ---------------------------------------------------------------------------
  // 8. GHI DANH & TẠO KẾT QUẢ HỌC TẬP THỰC TẾ
  // ---------------------------------------------------------------------------
  const coursesList = [course1, course2, course3, course4];

  // Ghi danh tất cả sinh viên vào các khóa học
  for (const course of coursesList) {
    for (const stu of allStudents) {
      await prisma.enrollments.create({
        data: {
          user_id: stu.id,
          course_id: course.id,
          progress_percentage: 0.0,
          status: EnrollmentStatus.ACTIVE,
          enrollment_source: 'INSTRUCTOR',
          enrolled_by: instructorUser.id,
        },
      });
    }
  }

  // Tạo các hành động học tập thực tế cho sinh viên chính: Nguyễn Văn An (student1)
  // --- Khóa 1 (INT3306 - Microservices): Hoàn thành Bài 1, nộp Bài tập 1, pass Quiz 1
  await prisma.lesson_Completions.create({
    data: { user_id: student1.id, lesson_id: c1L1.id },
  });
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student1.id,
      content: 'Em xin nộp bài tập 01: Thiết kế ERD 12 thực thể chuẩn 3NF, kèm tài liệu mô tả Swagger OpenAPI 3.0.',
      file_url: 'https://github.com/example/microservices-lms-design',
      status: 'GRADED',
      score: 9.0,
      feedback: 'Bài làm rất xuất sắc. Thiết kế cơ sở dữ liệu chuẩn hóa.',
      submitted_at: new Date('2026-09-20T14:30:00Z'),
      graded_at: new Date('2026-09-21T08:45:00Z'),
      graded_by: instructorUser.id,
    },
  });
  await prisma.quiz_Attempts.create({
    data: {
      quiz_id: c1Quiz.id,
      user_id: student1.id,
      score: 10.0,
      total_correct: 4,
      is_passed: true,
    },
  });

  // --- Khóa 2 (AI4012 - AI Adaptive Learning): Hoàn thành Bài 1, Bài 2, nộp Bài tập 1
  await prisma.lesson_Completions.create({
    data: { user_id: student1.id, lesson_id: c2L1.id },
  });
  await prisma.lesson_Completions.create({
    data: { user_id: student1.id, lesson_id: c2L2.id },
  });
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c2Assign1.id,
      user_id: student1.id,
      content: 'Mã nguồn chatbot tra cứu giáo trình kết nối Qdrant Vector Store thành công.',
      file_url: 'https://github.com/example/ai-tutor-rag',
      status: 'SUBMITTED',
      score: null,
      submitted_at: new Date('2026-09-22T10:00:00Z'),
    },
  });

  // --- Khóa 3: WEB1402 (Lập Trình Web Hiện Đại Fullstack Với Next.js 14 & TypeScript)
  await prisma.lesson_Completions.createMany({
    data: [
      { user_id: student1.id, lesson_id: c3L1.id },
      { user_id: student1.id, lesson_id: c3L2.id },
      { user_id: student1.id, lesson_id: c3L3.id },
      { user_id: student3.id, lesson_id: c3L1.id },
      { user_id: student3.id, lesson_id: c3L2.id },
      { user_id: student4.id, lesson_id: c3L1.id },
      { user_id: student5.id, lesson_id: c3L1.id },
    ],
  });

  // Bài tập 01 (c3Assign1): Đầy đủ các trạng thái bài nộp
  // 1. Nguyễn Văn An: Đã chấm 9.5
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign1.id,
      user_id: student1.id,
      content: 'Em xin nộp bài tập 01: Thiết kế giao diện khóa học chuẩn responsive Next.js 14 & Tailwind CSS, tích hợp đầy đủ tab và thanh tiến độ học tập.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961455/khoaluanlms/assignments/bia_iuh_1788961455.docx',
      status: 'GRADED',
      score: 9.5,
      feedback: 'Giao diện cực kỳ đẹp mắt, responsive mượt mà.',
      submitted_at: new Date('2026-09-21T15:00:00Z'),
      graded_at: new Date('2026-09-22T10:00:00Z'),
      graded_by: instructorUser.id,
    },
  });

  // 2. Lê Văn Cường: Đã chấm 8.5
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign1.id,
      user_id: student3.id,
      content: 'Em đã nộp bài tập 01 và đính kèm báo cáo Word chi tiết.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961307/khoaluanlms/assignments/bai_tap_1788961307.docx',
      status: 'GRADED',
      score: 8.5,
      feedback: 'Code sạch sẽ, tổ chức component Next.js 14 tốt.',
      submitted_at: new Date('2026-09-22T08:30:00Z'),
      graded_at: new Date('2026-09-22T14:20:00Z'),
      graded_by: instructorUser.id,
    },
  });

  // 3. Phạm Hoàng Dũng: Chờ chấm điểm (SUBMITTED)
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign1.id,
      user_id: student4.id,
      content: 'Em gửi thầy bài làm giao diện trang khóa học ạ, em đã hoàn thành theo layout Figma.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961803/khoaluanlms/assignments/bao_cao_do_an_nextjs14.docx',
      status: 'SUBMITTED',
      score: null,
      submitted_at: new Date('2026-09-22T20:15:00Z'),
    },
  });

  // 4. Võ Thị Mai: Chờ chấm điểm (SUBMITTED)
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign1.id,
      user_id: student5.id,
      content: 'Em nộp bài tập 01 đúng hạn, đã hoàn thành đầy đủ các tab và thanh điều hướng.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961455/khoaluanlms/assignments/bia_iuh_1788961455.docx',
      status: 'SUBMITTED',
      score: null,
      submitted_at: new Date('2026-09-23T07:45:00Z'),
    },
  });

  // Bài tập 02 (c3Assign2):
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign2.id,
      user_id: student1.id,
      content: 'Đã triển khai Middleware route guard bảo vệ các đường dẫn nhạy cảm cho các role STUDENT, INSTRUCTOR, ADMIN.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961307/khoaluanlms/assignments/bai_tap_1788961307.docx',
      status: 'GRADED',
      score: 9.0,
      feedback: 'Cấu hình bảo mật tốt.',
      submitted_at: new Date('2026-09-23T09:30:00Z'),
      graded_at: new Date('2026-09-23T14:00:00Z'),
      graded_by: instructorUser.id,
    },
  });

  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign2.id,
      user_id: student4.id,
      content: 'Em đã xây dựng xong Middleware xác thực JWT cho khóa học.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961803/khoaluanlms/assignments/bao_cao_do_an_nextjs14.docx',
      status: 'GRADED',
      score: 8.0,
      feedback: 'Middleware chạy ổn định.',
      submitted_at: new Date('2026-09-23T16:00:00Z'),
      graded_at: new Date('2026-09-24T09:00:00Z'),
      graded_by: instructorUser.id,
    },
  });

  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c3Assign2.id,
      user_id: student3.id,
      content: 'Em xin nộp bài tập 02 bảo mật JWT & Route Guard.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961455/khoaluanlms/assignments/bia_iuh_1788961455.docx',
      status: 'SUBMITTED',
      score: null,
      submitted_at: new Date('2026-09-24T10:30:00Z'),
    },
  });

  // Quiz attempts for students
  await prisma.quiz_Attempts.createMany({
    data: [
      { quiz_id: c1Quiz.id, user_id: student1.id, score: 10.0, total_correct: 4, is_passed: true },
      { quiz_id: c1Midterm.id, user_id: student1.id, score: 8.0, total_correct: 1, is_passed: true },
      { quiz_id: c3QuizPractice.id, user_id: student1.id, score: 10.0, total_correct: 1, is_passed: true },
      { quiz_id: c3Quiz.id, user_id: student1.id, score: 10.0, total_correct: 4, is_passed: true },
      { quiz_id: c3Midterm.id, user_id: student1.id, score: 8.5, total_correct: 1, is_passed: true },
      { quiz_id: c3Final.id, user_id: student1.id, score: 9.0, total_correct: 1, is_passed: true },

      { quiz_id: c3Quiz.id, user_id: student4.id, score: 7.5, total_correct: 3, is_passed: true },
      { quiz_id: c3Midterm.id, user_id: student4.id, score: 7.5, total_correct: 1, is_passed: true },
      { quiz_id: c3Final.id, user_id: student4.id, score: 8.0, total_correct: 1, is_passed: true },

      { quiz_id: c3Quiz.id, user_id: student3.id, score: 8.5, total_correct: 3, is_passed: true },
      { quiz_id: c3Midterm.id, user_id: student3.id, score: 8.0, total_correct: 1, is_passed: true },

      { quiz_id: c3Quiz.id, user_id: student5.id, score: 8.0, total_correct: 3, is_passed: true },
    ],
  });

  // --- Khóa 4 (SE305 - Agile & DevOps): Hoàn thành Bài 1
  await prisma.lesson_Completions.create({
    data: { user_id: student1.id, lesson_id: c4L1.id },
  });

  // Khóa 1 bài nộp
  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student4.id,
      content: 'Đã hoàn thành sơ đồ lược đồ quan hệ và thiết lập API Gateway cơ bản.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961307/khoaluanlms/assignments/bai_tap_1788961307.docx',
      status: 'GRADED',
      score: 8.5,
      feedback: 'Thiết kế tốt, cần chú ý thêm rate limiting.',
      submitted_at: new Date('2026-09-21T18:20:00Z'),
      graded_at: new Date('2026-09-22T09:10:00Z'),
      graded_by: instructorUser.id,
    },
  });

  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student5.id,
      content: 'Em vừa cập nhật hoàn thiện bản vẽ kiến trúc và file postman collection.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961803/khoaluanlms/assignments/bao_cao_do_an_nextjs14.docx',
      status: 'SUBMITTED',
      score: null,
      submitted_at: new Date('2026-09-22T21:00:00Z'),
    },
  });

  await prisma.assignment_Submissions.create({
    data: {
      assignment_id: c1Assign1.id,
      user_id: student3.id,
      content: 'Em nộp báo cáo phân tích Microservices và mô hình Domain Driven Design.',
      file_url: 'https://res.cloudinary.com/dftw9picq/raw/upload/v1788961455/khoaluanlms/assignments/bia_iuh_1788961455.docx',
      status: 'SUBMITTED',
      score: null,
      submitted_at: new Date('2026-09-23T11:00:00Z'),
    },
  });

  // Nhập điểm Sổ điểm (Grades table)
  await prisma.grades.createMany({
    data: [
      // Khóa 1 (INT3306): An có điểm Thường kỳ (Chuyên cần 9.5, Quiz 10.0, BT1 9.0, BT2 8.5) và Giữa kỳ 8.0, CHỜ Cuối kỳ
      { assessment_id: c1AssessAttendance.id, user_id: student1.id, score: 9.5, feedback: 'Tham gia đầy đủ các buổi học trực tuyến', graded_by: instructorUser.id },
      { assessment_id: c1AssessQuiz.id, user_id: student1.id, score: 10.0, feedback: 'Đạt điểm tối đa trắc nghiệm', graded_by: instructorUser.id },
      { assessment_id: c1AssessA1.id, user_id: student1.id, score: 9.0, feedback: 'Thiết kế ERD chuẩn hóa 3NF', graded_by: instructorUser.id },
      { assessment_id: c1AssessA2.id, user_id: student1.id, score: 8.5, feedback: 'Cấu hình RabbitMQ hoạt động tốt', graded_by: instructorUser.id },
      { assessment_id: c1AssessMidterm.id, user_id: student1.id, score: 8.0, feedback: 'Thiết kế hệ thống microservices tốt', graded_by: instructorUser.id },

      // Khóa 1: Sinh viên 4, 5, 3
      { assessment_id: c1AssessAttendance.id, user_id: student4.id, score: 8.5, feedback: 'Chuyên cần tốt', graded_by: instructorUser.id },
      { assessment_id: c1AssessA1.id, user_id: student4.id, score: 8.5, feedback: 'Bài làm đạt yêu cầu', graded_by: instructorUser.id },
      { assessment_id: c1AssessAttendance.id, user_id: student5.id, score: 9.0, feedback: 'Tương tác sôi nổi trên lớp', graded_by: instructorUser.id },
      { assessment_id: c1AssessAttendance.id, user_id: student3.id, score: 8.0, feedback: 'Có mặt đầy đủ', graded_by: instructorUser.id },

      // Khóa 3 (WEB1402): An có ĐẦY ĐỦ 4 hạng mục (Thường kỳ avg 9.5 -> 20%, Giữa kỳ 8.5 -> 30%, Cuối kỳ 9.0 -> 50%) -> GPA = 8.95 (Xuất sắc)
      { assessment_id: c3AssessLab.id, user_id: student1.id, score: 10.0, feedback: 'Thực hành Lab đầy đủ, hoàn thành trước hạn', graded_by: instructorUser.id },
      { assessment_id: c3AssessQuiz.id, user_id: student1.id, score: 9.5, feedback: 'Nắm vững kiến thức React Server Components', graded_by: instructorUser.id },
      { assessment_id: c3AssessA1.id, user_id: student1.id, score: 9.5, feedback: 'Giao diện cực kỳ đẹp mắt, responsive mượt mà', graded_by: instructorUser.id },
      { assessment_id: c3AssessA2.id, user_id: student1.id, score: 9.0, feedback: 'Cấu hình bảo mật tốt', graded_by: instructorUser.id },
      { assessment_id: c3AssessMidterm.id, user_id: student1.id, score: 8.5, feedback: 'Làm bài giữa kỳ mạch lạc', graded_by: instructorUser.id },
      { assessment_id: c3AssessFinal.id, user_id: student1.id, score: 9.0, feedback: 'Thi kết thúc học phần xuất sắc', graded_by: instructorUser.id },

      // Khóa 3: Sinh viên 4 (Phạm Hoàng Dũng) -> Đầy đủ điểm -> GPA = 7.83 (Khá)
      { assessment_id: c3AssessLab.id, user_id: student4.id, score: 8.0, feedback: 'Thực hành khá', graded_by: instructorUser.id },
      { assessment_id: c3AssessQuiz.id, user_id: student4.id, score: 7.5, feedback: 'Cần ôn lại App Router', graded_by: instructorUser.id },
      { assessment_id: c3AssessA1.id, user_id: student4.id, score: 8.0, feedback: 'Giao diện tốt', graded_by: instructorUser.id },
      { assessment_id: c3AssessA2.id, user_id: student4.id, score: 8.0, feedback: 'Middleware ổn định', graded_by: instructorUser.id },
      { assessment_id: c3AssessMidterm.id, user_id: student4.id, score: 7.5, feedback: 'Đạt yêu cầu', graded_by: instructorUser.id },
      { assessment_id: c3AssessFinal.id, user_id: student4.id, score: 8.0, feedback: 'Thi đạt điểm khá', graded_by: instructorUser.id },

      // Khóa 3: Sinh viên 3 (Lê Văn Cường) -> Điểm thường kỳ & giữa kỳ (Chờ cuối kỳ)
      { assessment_id: c3AssessLab.id, user_id: student3.id, score: 9.0, feedback: 'Thực hành lab năng nổ', graded_by: instructorUser.id },
      { assessment_id: c3AssessQuiz.id, user_id: student3.id, score: 8.5, feedback: 'Làm quiz tốt', graded_by: instructorUser.id },
      { assessment_id: c3AssessA1.id, user_id: student3.id, score: 8.5, feedback: 'Bài tập 01 hoàn thành tốt', graded_by: instructorUser.id },
      { assessment_id: c3AssessMidterm.id, user_id: student3.id, score: 8.0, feedback: 'Kiểm tra giữa kỳ đạt điểm giỏi', graded_by: instructorUser.id },

      // Khóa 3: Sinh viên 5 (Võ Thị Mai) -> Điểm thường kỳ (Chờ giữa kỳ & cuối kỳ)
      { assessment_id: c3AssessLab.id, user_id: student5.id, score: 8.5, feedback: 'Đi học chuyên cần', graded_by: instructorUser.id },
      { assessment_id: c3AssessQuiz.id, user_id: student5.id, score: 8.0, feedback: 'Hoàn thành quiz đúng giờ', graded_by: instructorUser.id },
      { assessment_id: c3AssessA1.id, user_id: student5.id, score: 8.0, feedback: 'Giao diện đạt yêu cầu', graded_by: instructorUser.id },
    ],
  });

  console.log('📝 Đã tạo bài nộp, lượt làm quiz, điểm số và bài học hoàn thành thực tế.');

  // ---------------------------------------------------------------------------
  // 9. TÍNH TOÁN TIẾN ĐỘ ĐỒNG BỘ CHÍNH XÁC CHO TẤT CẢ SINH VIÊN
  // ---------------------------------------------------------------------------
  console.log('🔄 Đang tính toán lại tiến độ % khóa học chuẩn xác cho từng học viên...');

  const allEnrollments = await prisma.enrollments.findMany();
  for (const enroll of allEnrollments) {
    const courseId = enroll.course_id;
    const userId = enroll.user_id;

    // 1. Lessons
    const totalLessons = await prisma.lessons.count({ where: { course_id: courseId } });
    const completedLessons = await prisma.lesson_Completions.count({
      where: { user_id: userId, lesson: { course_id: courseId } },
    });

    // 2. Assignments
    const totalAssignments = await prisma.assignments.count({ where: { course_id: courseId } });
    const completedAssignments = await prisma.assignment_Submissions.count({
      where: {
        user_id: userId,
        assignment: { course_id: courseId },
        status: { in: ['SUBMITTED', 'GRADED', 'LATE'] },
      },
    });

    // 3. Quizzes
    const courseQuizzes = await prisma.quizzes.findMany({
      where: {
        OR: [{ course_id: courseId }, { lesson: { course_id: courseId } }],
      },
      select: { id: true },
    });
    const totalQuizzes = courseQuizzes.length;

    const passedAttempts = await prisma.quiz_Attempts.findMany({
      where: {
        user_id: userId,
        is_passed: true,
        quiz_id: { in: courseQuizzes.map((q) => q.id) },
      },
      select: { quiz_id: true },
      distinct: ['quiz_id'],
    });
    const completedQuizzes = passedAttempts.length;

    // 4. Equal weighting
    const totalItems = totalLessons + totalAssignments + totalQuizzes;
    const validCompleted =
      Math.min(totalLessons, completedLessons) +
      Math.min(totalAssignments, completedAssignments) +
      Math.min(totalQuizzes, completedQuizzes);

    let progressPercentage = 0;
    if (totalItems > 0) {
      progressPercentage = Math.min(100, Math.round((validCompleted / totalItems) * 100));
    }
    const isCompleted = totalItems > 0 && validCompleted >= totalItems;

    await prisma.enrollments.update({
      where: { id: enroll.id },
      data: {
        progress_percentage: progressPercentage,
        status: isCompleted ? EnrollmentStatus.COMPLETED : EnrollmentStatus.ACTIVE,
        completed_at: isCompleted ? new Date() : null,
      },
    });
  }

  console.log('\n🎉 [SEED THÀNH CÔNG RỰC RỠ] Dữ liệu mẫu đã được nạp chuẩn 100%:');
  console.log('   👑 Quản trị viên: admin@lms.edu.vn / Admin@123456');
  console.log('   👨‍🏫 Giảng viên: giangvien@lms.edu.vn / Giangvien@123456');
  console.log('   🎓 Học viên: sinhvien@lms.edu.vn (Mã: 22692271) / Sinhvien@123456');
  console.log('   📘 4 Khóa học đầy đủ Bài học, Bài tập, Quiz, Cột điểm & Lịch học tháng 9, 10, 11/2026:');
  console.log('      1. INT3306 - Kiến Trúc Microservices & Cloud-Native Systems (Tiến độ An: 50%)');
  console.log('      2. AI4012 - Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng (Tiến độ An: 50%)');
  console.log('      3. WEB204 - Lập Trình Web Hiện Đại Fullstack với Next.js 14 (Tiến độ An: 100% - COMPLETED)');
  console.log('      4. SE305 - Kỹ Nghệ Phần Mềm Chuyên Nghiệp: Agile/Scrum (Tiến độ An: 17%)');
}

main()
  .catch((e) => {
    console.error('❌ Lỗi khi seed dữ liệu:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
