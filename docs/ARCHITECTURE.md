# KIẾN TRÚC HỆ THỐNG MICROSERVICES & THIẾT KẾ KỸ THUẬT
## Đề tài: AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace

---

## 1. TỔNG QUAN KIẾN TRÚC PHÂN TẦNG (4 TIERS)

Hệ thống được thiết kế theo kiến trúc **Microservices kết hợp Hướng sự kiện (Event-Driven Architecture)** trên nền tảng Monorepo (`npm workspaces`), chia sẻ 4 gói thư viện cốt lõi (`@khoaluanlms/database`, `@khoaluanlms/learning-events`, `@khoaluanlms/quiz-domain`, `@khoaluanlms/ui-semantics`):

1. **Client Layer (`apps/*`)**:
   - **Web Portal (`apps/web` - Port `:3000`)**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Recharts, Socket.IO Client.
   - **Mobile App (`apps/mobile` - Expo SDK 54)**: React Native, Expo Router, NativeWind, TanStack Query, Zustand, Expo SecureStore — đồng bộ 100% tính năng cho cả 3 vai trò (`STUDENT`, `INSTRUCTOR`, `ADMIN`) qua cổng API Gateway.
2. **Gateway & Security Layer (`services/api-gateway` - Port `:8080`)**:
   - Single Entry Point cho cả Web Portal và Mobile App (`http://localhost:8080`).
   - Định tuyến Reverse Proxy đa giao thức (HTTP REST, SSE Streaming `/api/ai/tutor/*`, Multipart Upload `/api/upload`, WebSocket `Upgrade` cho `/socket.io`).
   - Load Balancer (`Round-Robin` + `Least-Active Connections` + `Passive Circuit Breaker` tự động cách ly node lỗi và failover).
   - Tiered Rate Limiting 4 tầng (`auth`: 30 req/phút, `ai`: 40 req/phút, `upload`: 30 req/phút, `general`: 300 req/phút) lưu trên Redis hoặc bộ nhớ trong.
   - Giải mã JWT hợp lệ và truyền ngữ cảnh định danh (`X-User-Id`, `X-User-Role`, `X-User-Email`, `X-Request-Id`) xuống các dịch vụ đích, kết hợp gộp kiểm tra sức khỏe tại `/api/health/services`.
3. **Core Microservices Layer (`services/*`)**:
   - **`lms-api` (Port `:4000` — Express.js + TypeScript + Prisma ORM)**: Xác thực JWT kép (`token_version`, OTP, khóa tài khoản `is_locked`), quản lý Danh mục (Redis Cache), Khóa học, Bài học, theo dõi thời lượng xem video chống tua (`Lesson_Video_Progress`), Hệ thống Quiz 19 loại câu hỏi, Ngân hàng câu hỏi, Ma trận đề (`Quiz_Blueprints`), Chia sẻ mẫu đề XML, tiến trình nền chấm bài lập trình tự động (`code-grading.worker.ts` có `lease_token`), Bài tập nộp (theo dõi `first_submitted_at`, `last_edited_at`, `edit_count`), Bảng điểm, Lịch học và điểm danh buổi học trực tuyến (`Attendance_Logs` gắn với `Calendar_Events` loại `CLASS_SESSION`: ghi lúc vào/rời phòng, tính có mặt / đi muộn / vắng và số phút có mặt).
   - **`collab-service` (Port `:5002` — Express.js + Socket.IO 4.8 + Redis Adapter)**: Quản lý Không gian cộng tác (`Workspaces` & chia nhóm con `Subgroups`), phân quyền phòng (`Owner`, `Deputy`, `Member`), đa kênh thảo luận & nhắn tin trực tiếp, tài liệu chung (`Shared_Notes` & Live Docs), bảng trắng (`Workspace_Canvas`), bảng công việc Kanban (`Workspace_Tasks`), bình chọn thời gian thực (`Polls`), phòng họp nhóm Jitsi Meet (mời họp qua Socket.IO) và cầu nối thông báo thời gian thực qua kênh Redis `collab:sync` (Realtime Bridge).
   - **`analytics-service` (Port `:5003` — Express.js + TypeScript + RabbitMQ Consumer)**: Tiêu thụ hàng đợi `analytics.activity` (kèm Dead-Letter Queue), ghi lô 28 loại sự kiện hành vi xAPI vào `Activity_Logs`, cộng dồn chuỗi thống kê ngày `Learning_Daily_Stats` theo múi giờ Việt Nam (`UTC+7`), tính điểm gắn kết học tập `Engagement Score` (0–100 từ 4 trụ cột) vào `Student_Course_Metrics`, chạy job đối soát ban đêm (`nightly.ts`, `reconcile.ts`) và quản lý nhật ký can thiệp rủi ro của giảng viên (`Risk_Interventions`).
   - **`ai-service` (Port `:8000` — Python 3.12 + FastAPI + SQLAlchemy Async + Qdrant + Scikit-Learn)**: Vận hành 3 consumer RabbitMQ (`ai.ingest`, `ai.adaptive`, `ai.generate`), bóc tách học liệu PDF/DOCX/PPTX/HTML tạo vector Dense + Sparse BM25 (`FastEmbed`) lưu vào Qdrant (`course_materials_chunks`), hỏi đáp trợ lý AI Tutor theo kỹ thuật Hybrid RAG qua luồng SSE kèm trích dẫn nguồn (`retrieved_sources`), suy luận bộ mô hình học máy OULAD hiệu chuẩn (`d28`, `d56`, `d84`) kết hợp luật hành vi LMS (`AI_Analytics_Predictions`), tính độ thành thạo chủ đề (`Student_Topic_Mastery`), gợi ý lộ trình học thích ứng (`Adaptive_Learning_Paths`), tự động sinh học liệu và tính lịch ôn tập thẻ ghi nhớ Flashcard theo thuật toán SuperMemo-2 (SM-2).
4. **Data, Messaging & Storage Layer**:
   - **PostgreSQL 16 (`:5432`)**: Cơ sở dữ liệu quan hệ trung tâm gồm **67 bảng (models)** và **32 enums** chia thành 6 phân vùng nghiệp vụ trong `packages/database/prisma/schema.prisma`: người dùng & thông báo (6), khóa học & lịch học (12), kiểm tra đánh giá (19), cộng tác & lớp trực tuyến (15), phân tích học tập (5), AI (10).
   - **Redis 7 (`:6379`)**: Cache danh mục & KPI thống kê, bộ đếm Rate Limit tại API Gateway, `@socket.io/redis-adapter` và kênh Pub/Sub `collab:sync` (Realtime Bridge).
   - **RabbitMQ 3 (`:5672`)**: Topic Exchange `learning.events` (+ DLX `learning.events.dlx`) điều phối sự kiện vào 4 hàng đợi: `analytics.activity`, `ai.ingest`, `ai.adaptive`, `ai.generate`.
   - **Qdrant Vector DB (`:6333`)**: Lưu trữ collection `course_materials_chunks` hỗ trợ Hybrid Vector Search (Dense FastEmbed + Sparse BM25) trên cấu trúc đồ thị HNSW kèm bộ lọc `course_id` và `lesson_id`.

---

## 2. SƠ ĐỒ KIẾN TRÚC & LƯỢC ĐỒ CƠ SỞ DỮ LIỆU

- **Sơ đồ kiến trúc tổng thể & CI/CD**: `docs/diagrams/system.png` (và mã nguồn PlantUML `docs/diagrams/system-overview.puml`)
- **Sơ đồ kiến trúc phân tầng 4 lớp qua API Gateway**: `docs/diagrams/kientruc.png`
- **Sơ đồ phân rã miền dịch vụ (Service Domains) & Shared Packages**: `docs/diagrams/services.png`
- **Lược đồ thực thể liên kết (ERD — 67 bảng Prisma)**: `erd.png` (và `docs/diagrams/database.png`), sinh lại từ schema bằng `node scripts/render-erd.mjs`
- **Tích hợp liên tục**: `.github/workflows/ci.yml` chạy 3 job khi push / pull request: `node` (test các workspace, typecheck, mobile jest), `integration` (Postgres 16 + Redis + RabbitMQ, dựng DB bằng migration rồi chạy test route của lms-api), `python` (pytest ai-service)

---

## 3. CÁC LUỒNG GIAO THỨC & XỬ LÝ CỐT LÕI

### 3.1. Luồng Xác thực & Duy trì phiên (Dual-Token JWT & Concurrent Refresh)
1. Client gửi `POST /api/auth/login` qua API Gateway (`:8080`). Gateway kiểm tra Rate Limit tầng `auth` (30 req/phút) và chuyển tiếp tới `lms-api` (`:4000`).
2. `lms-api` đối chiếu mật khẩu băm `bcrypt`, kiểm tra trạng thái khóa (`is_locked`) và cấp cặp `accessToken` + `refreshToken` gắn kèm `token_version`.
3. Khi `accessToken` hết hạn, cơ chế `Concurrent Refresh Deduplication` trên Web và Mobile gom tất cả yêu cầu bị `401` đồng thời thành một lệnh `POST /api/auth/refresh` duy nhất.

### 3.2. Luồng Sự kiện Học tập Bất đồng bộ (xAPI Event-Driven Pipeline)
1. Khi học viên xem video bài giảng, hoàn thành bài học, nộp bài Quiz, nộp bài tập, thảo luận nhóm hoặc ôn tập Flashcard, dịch vụ tương ứng phát sự kiện chuẩn hóa (28 loại `LearningEventType`) lên exchange `learning.events` của RabbitMQ.
2. `analytics-service` tiêu thụ hàng đợi `analytics.activity`, ghi lô vào `Activity_Logs` (chống trùng lặp bằng `event_id`), cộng dồn `Learning_Daily_Stats` theo ngày `UTC+7` và tính lại `Engagement Score` (0–100) trong `Student_Course_Metrics`.
3. Đồng thời, các sự kiện nộp bài Quiz và hoàn thành bài học được đẩy vào hàng đợi `ai.adaptive` để `ai-service` cập nhật mức thành thạo chủ đề (`Student_Topic_Mastery`) và làm mới lộ trình học thích ứng (`Adaptive_Learning_Paths`).

### 3.3. Luồng Hỏi đáp AI Tutor (Hybrid RAG SSE) & Cảnh báo sớm Rủi ro (OULAD ML)
1. **RAG Ingest & Hybrid Search**: Khi giảng viên tạo/cập nhật bài giảng hoặc tài liệu, sự kiện `content.#` đi qua hàng đợi `ai.ingest`. `ai-service` bóc tách văn bản, chia đoạn (`chunking`), sinh vector Dense + Sparse BM25 bằng `FastEmbed` và đồng bộ vào Qdrant (`course_materials_chunks`) cùng bảng `Vector_Store_Chunks`.
2. **AI Tutor Streaming**: Khi học viên đặt câu hỏi tại `POST /api/ai/tutor/chat/stream`, `ai-service` kiểm tra khóa thi (`QUIZ_IN_PROGRESS`) và hạn mức ngày, truy xuất các đoạn giáo trình sát nhất từ Qdrant và truyền câu trả lời từng từ qua giao thức `text/event-stream` (SSE) kèm trích dẫn nguồn (`retrieved_sources`).
3. **OULAD ML Risk Engine**: Khi chạy job đối soát hoặc khi giảng viên nhấn tính lại chỉ số lớp, `analytics-service` gọi nội bộ `POST /internal/risk/recompute` sang `ai-service` để suy luận xác suất `dropout_risk` và `performance_risk` theo mốc tiến độ khóa học (`d28`, `d56`, `d84`), lưu vào `AI_Analytics_Predictions` và hỗ trợ giảng viên gửi nhắc nhở qua `Risk_Interventions`. Mô hình được chọn trong 4 thuật toán (Logistic Regression, HistGradientBoosting, XGBoost, Random Forest) theo quy tắc 1-SE trên ROC-AUC kiểm định chéo; kết quả so sánh ở `services/ai-service/ml/reports/risk_models.md`.
