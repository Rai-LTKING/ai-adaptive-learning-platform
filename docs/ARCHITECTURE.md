# KIẾN TRÚC HỆ THỐNG MICROSERVICES & THIẾT KẾ KỸ THUẬT (TUẦN 2)
## Đề tài: AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace

---

## 1. TỔNG QUAN KIẾN TRÚC PHÂN TẦNG

Hệ thống được thiết kế theo hướng Microservices, sử dụng Monorepo giúp phát triển nhanh chóng và dễ chia sẻ kiểu dữ liệu giữa các dịch vụ:

1. **Client Layer**:
   - Web Portal: Next.js (App Router, Tailwind CSS, TypeScript).
   - Mobile: React Native (Expo) - kế thừa các API chung.
2. **Gateway & Security Layer (`services/api-gateway` - Port `8080`)**:
   - Single Entry Point cho cả Web Portal và Mobile App (`http://localhost:8080`).
   - Định tuyến Reverse Proxy (HTTP, SSE Streaming, Multipart Upload, WebSocket `Upgrade` cho Socket.IO), Load Balancer (Round-Robin + Least-Active + Passive Circuit Breaker), Tiered Rate Limiting (`auth`, `ai`, `upload`, `general` qua Redis/Memory), trích xuất ngữ cảnh JWT (`X-User-Id`, `X-User-Role`), CORS & Helmet.
3. **Core Services Layer**:
   - `auth-service` (hoặc Auth Module): Xác thực người dùng, cấp phát JWT và quản lý Profile.
   - `lms-service` (hoặc LMS Core Module): Quản lý Khóa học, Bài học, Học liệu, Quiz, Chấm điểm, Ghi nhận hoàn thành bài học và Tiến độ khóa học.
   - `collab-service` (Tuần 7): Chat, Shared Notes, Jitsi Meet và Thông báo.
   - `analytics-service` (Tuần 8): Thu thập Activity Logs qua RabbitMQ và tính toán chỉ số tương tác.
   - `ai-service` (Tuần 10-12): FastAPI + LangChain + Qdrant + Mô hình Machine Learning OULAD.
4. **Data & Storage Layer**:
   - PostgreSQL: Cơ sở dữ liệu quan hệ cho toàn bộ dữ liệu nghiệp vụ chính (22 bảng theo ERD).
   - Redis: Bộ đệm (Cache) danh mục/khóa học, phiên làm việc (Session), Pub/Sub cho Socket.io.
   - RabbitMQ: Message Broker điều phối sự kiện bất đồng bộ giữa các service (Event-Driven Architecture).
   - Qdrant: Vector Database phục vụ tìm kiếm ngữ nghĩa và RAG AI Tutor.

---

## 2. THIẾT KẾ GIAO THỨC & LUỒNG DỮ LIỆU TUẦN 4 - TUẦN 6

### 2.1. Luồng Xác thực (Authentication Flow)
1. User gửi `POST /api/auth/login` với `{ email, password }`.
2. Service kiểm tra `Users` qua Prisma, đối chiếu mật khẩu với `bcrypt`.
3. Trả về `accessToken` (thời hạn 1h) và `refreshToken` (thời hạn 7 ngày) kèm thông tin User (`id, email, full_name, role`).
4. Các request tiếp theo đính kèm `Authorization: Bearer <accessToken>`. Middleware giải mã token, kiểm tra role hợp lệ trước khi cho phép truy cập.

### 2.2. Luồng Học bài & Cập nhật Tiến độ (Progress Tracking)
1. Học viên mở bài học: Client gửi `GET /api/courses/:courseId/lessons/:lessonId`.
2. Hệ thống ghi nhận event vào `Activity_Logs` (`event_type: "LESSON_START"`).
3. Học viên ấn "Hoàn thành bài học":
   - Client gửi `POST /api/lessons/:id/complete`.
   - Backend tạo bản ghi `Lesson_Completions`.
   - Tính toán lại `% tiến độ` = `(Số bài học đã hoàn thành / Tổng số bài học của khóa) * 100`.
   - Cập nhật `Enrollments.progress_percentage` và nếu đạt 100% chuyển `status = COMPLETED`.

### 2.3. Luồng Làm bài Quiz & Chấm điểm Tự động (Auto-Grading)
1. Học viên bấm "Bắt đầu làm Quiz": Client nhận danh sách câu hỏi (`options`, nhưng không bao gồm `correct_answer` để chống gian lận).
2. Học viên chọn đáp án và ấn "Nộp bài":
   - Gửi payload dạng `{ quizId, answers: [{ questionId, selectedAnswer }] }`.
   - Backend lấy danh sách `Questions` có `correct_answer` trong DB.
   - Đối chiếu từng câu hỏi: Tính `total_correct`, quy đổi `score = (total_correct / total_questions) * 10`.
   - So sánh với `Quizzes.pass_percentage`: Xác định `is_passed = score >= pass_score`.
   - Lưu vào `Quiz_Attempts`.
   - Trả về kết quả tức thì kèm giải thích chi tiết (`explanation`) của từng câu hỏi.
