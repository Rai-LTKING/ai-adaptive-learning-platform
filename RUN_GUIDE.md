# HƯỚNG DẪN CÀI ĐẶT & VẬN HÀNH HỆ THỐNG SMART LMS (TUẦN 1 - TUẦN 6)
## Đề tài: AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace
**Sinh viên thực hiện**: Lê Minh Tuấn & Lê Huỳnh Công Tiếp

---

## 📌 1. TỔNG QUAN KẾT QUẢ ĐÃ HOÀN THIỆN (TUẦN 1 - TUẦN 6)

| Tuần | Nội dung đã hoàn thành | Vị trí mã nguồn / Tài liệu |
| :--- | :--- | :--- |
| **Tuần 1 & 2** | • Đặc tả yêu cầu phần mềm SRS (3 vai trò Admin - Instructor - Student)<br>• Thiết kế kiến trúc Microservices, Event-driven RabbitMQ<br>• Lược đồ cơ sở dữ liệu ERD chuẩn hóa 22 thực thể | [`docs/SRS.md`](./docs/SRS.md)<br>[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)<br>[`erd.png`](./erd.png) |
| **Tuần 3** | • Khởi tạo kiến trúc Monorepo (npm workspaces)<br>• Cấu hình Docker Compose (PostgreSQL, Redis, RabbitMQ, Qdrant)<br>• Viết Prisma ORM Schema 22 thực thể và script Seed dữ liệu mẫu | [`package.json`](./package.json)<br>[`docker/docker-compose.yml`](./docker/docker-compose.yml)<br>[`packages/database/prisma/schema.prisma`](./packages/database/prisma/schema.prisma) |
| **Tuần 4** | • Microservice Xác thực: Đăng ký, Đăng nhập, JWT Access Token & Refresh Token, phân quyền RBAC<br>• Giao diện Web: Đăng nhập, Đăng ký, Profile, Quick Login 1-click cho demo | [`services/lms-api/src/routes/auth.routes.ts`](./services/lms-api/src/routes/auth.routes.ts)<br>[`apps/web/app/login/page.tsx`](./apps/web/app/login/page.tsx) |
| **Tuần 5** | • Microservice Khóa học & Bài học: CRUD Danh mục, Khóa học, Bài giảng, Học liệu, Ghi danh (Enrollment)<br>• Giao diện Web: Khám phá khóa học (Catalog), Bộ lọc danh mục, Chi tiết khóa học & nút Ghi danh | [`services/lms-api/src/routes/course.routes.ts`](./services/lms-api/src/routes/course.routes.ts)<br>[`apps/web/app/page.tsx`](./apps/web/app/page.tsx)<br>[`apps/web/app/courses/[id]/page.tsx`](./apps/web/app/courses/[id]/page.tsx) |
| **Tuần 6** | • Microservice Đánh giá & Tiến độ: Tạo Quiz, Câu hỏi trắc nghiệm, Nộp bài chấm điểm tự động, tính % tiến độ<br>• Giao diện Web: LMS Course Player học bài, đánh dấu hoàn thành, Quiz tương tác đếm ngược thời gian, chấm điểm tức thì kèm lời giải chi tiết | [`services/lms-api/src/routes/quiz.routes.ts`](./services/lms-api/src/routes/quiz.routes.ts)<br>[`apps/web/app/courses/[id]/learn/page.tsx`](./apps/web/app/courses/[id]/learn/page.tsx)<br>[`apps/web/app/courses/[id]/quiz/[quizId]/page.tsx`](./apps/web/app/courses/[id]/quiz/[quizId]/page.tsx) |

---

## ⚙️ 2. YÊU CẦU MÔI TRƯỜNG

1. **Node.js**: Phiên bản 18+ hoặc 20+ (Máy bạn hiện đang có Node `v22.12.0` và npm `11.6.2` - hoàn toàn tương thích).
2. **Cơ sở dữ liệu (PostgreSQL)**:
   - **Cách 1 (Khuyên dùng khi có Docker Desktop)**: Khởi chạy file `docker/docker-compose.yml` để có trọn bộ PostgreSQL, Redis, RabbitMQ và Qdrant.
   - **Cách 2 (Dễ nhất khi chưa cài Docker)**: Sử dụng PostgreSQL Database miễn phí trên [Supabase](https://supabase.com) hoặc [Neon.tech](https://neon.tech), chỉ cần dán chuỗi kết nối vào file `.env` ở dòng `DATABASE_URL`.

---

## 🚀 3. HƯỚNG DẪN TỪNG BƯỚC KHỞI CHẠY (STEP-BY-STEP)

### Bước 1: Cài đặt toàn bộ thư viện dependencies
Mở Terminal (PowerShell hoặc Command Prompt) tại thư mục dự án `e:\HOC\KHOALUAN\khoaluanlms` và chạy:
```powershell
npm install
```
*(Lệnh này sẽ tự động cài đặt gói cho cả Monorepo root, `packages/database`, `services/lms-api` và `apps/web`)*.

---

### Bước 2: Cấu hình Cơ sở dữ liệu & Biến môi trường
Mở file `.env` tại thư mục gốc:
```env
# Nếu dùng PostgreSQL cục bộ hoặc Docker:
DATABASE_URL="postgresql://postgres:postgres123@localhost:5432/lms_db?schema=public"

# Nếu bạn dùng Cloud Database (Neon / Supabase), chỉ cần thay thế chuỗi trên:
# DATABASE_URL="postgresql://username:password@ep-cool-xyz.us-east-2.aws.neon.tech/neondb?sslmode=require"

PORT=4000
NEXT_PUBLIC_API_URL="http://localhost:4000/api"
```

Nếu bạn có Docker Desktop, khởi động hạ tầng bằng lệnh:
```powershell
cd docker
docker-compose up -d
cd ..
```

---

### Bước 3: Đồng bộ Lược đồ Database & Nạp Dữ liệu mẫu (Seed Data)
Chạy lệnh đẩy 22 bảng trong file `schema.prisma` lên cơ sở dữ liệu:
```powershell
# 1. Tạo Prisma Client
npm run db:generate

# 2. Đẩy cấu trúc 22 bảng lên PostgreSQL
npm run db:push

# 3. Nạp dữ liệu mẫu (Users, Categories, Courses, Lessons, Quizzes, Questions)
npm run db:seed
```

> **Sau khi seed xong, hệ thống đã sẵn sàng với:**
> - Tài khoản **Admin**: `admin@lms.edu.vn` (Mật khẩu: `Admin@123456`)
> - Tài khoản **Giảng viên**: `giangvien@lms.edu.vn` (Mật khẩu: `Giangvien@123456`)
> - Tài khoản **Sinh viên**: Mã SV `22692271` hoặc email `sinhvien@lms.edu.vn` (Mật khẩu: `Sinhvien@123456`)
> - Tài khoản **First Login**: Mã SV `22692272` (Mật khẩu mặc định: `123456789`)
> - Đầy đủ khóa học mẫu về Microservices & AI RAG kèm bài giảng và bài thi trắc nghiệm trọn gói!

---

### Bước 4: Khởi động Backend API Service
Mở một cửa sổ Terminal và chạy:
```powershell
npm run dev:api
```
Backend API sẽ khởi động tại: **`http://localhost:4000`**  
Kiểm tra tình trạng service tại: **`http://localhost:4000/api/health`**

---

### Bước 5: Khởi động Frontend Web Next.js
Mở một cửa sổ Terminal thứ 2 và chạy:
```powershell
npm run dev:web
```
Ứng dụng Web sẽ khởi động tại: **`http://localhost:3000`**

---

### Bước 6 (Tuần 10): Collab, Learning Analytics và AI Service
Hạ tầng Redis, RabbitMQ, Qdrant khởi động cùng PostgreSQL bằng `docker/docker-compose.yml`
(`docker compose -f docker/docker-compose.yml --env-file .env up -d`). Mỗi service một Terminal:
```powershell
npm run dev:collab      # Socket.IO realtime, cổng 5002
npm run dev:analytics   # Learning Analytics (RabbitMQ consumer + API dashboard), cổng 5003
npm run dev:ai          # FastAPI ai-service, cổng 8000 (cài đặt lần đầu: services/ai-service/README.md)
```
- Dữ liệu demo cho dashboard: `npm run seed:analytics-demo` (khóa `DEMO-LA`, 24 sinh viên ảo; xóa: `npm run seed:analytics-demo:reset`).
- Đưa toàn bộ tài liệu, bài học hiện có vào Qdrant: `POST http://127.0.0.1:8000/internal/reindex` với header `X-Internal-Token` = `INTERNAL_SERVICE_TOKEN`.
- Chọn model LLM qua proxy: `cd services/ai-service && .venv/Scripts/python -m scripts.check_llm`.

### Bước 7 (Tuần 11): AI Tutor, tìm kiếm ngữ nghĩa và cảnh báo nguy cơ
- Điền `PROXY_API_KEY` trong `services/ai-service/.env`, chọn model bằng `npm run ai:model` (đổi model không cần khởi động lại).
- Nội dung bài học và đề bài tập thật cho khóa demo + đưa lại vào Qdrant: `node scripts/seed-analytics-demo.mjs --refresh-content`.
- AI Tutor: nút "Hỏi AI Tutor" trên trang học bài (sinh viên đã ghi danh, giảng viên phụ trách). Giảng viên tắt / bật trong "Chỉnh sửa khóa học".
- Mô hình nguy cơ đã có sẵn trong `services/ai-service/ml/models/`; huấn luyện lại: `cd services/ai-service && .venv/Scripts/python -m pip install -r requirements-train.txt && .venv/Scripts/python -m ml.train`.
- Tính nguy cơ ngay: bấm "Tính lại" trong tab "Phân tích học tập" của khóa, hoặc `POST http://127.0.0.1:8000/internal/risk/recompute` (body `{"course_id": "..."}`, header `X-Internal-Token`). Job ban đêm của analytics-service tự tính cho mọi khóa.
- Kịch bản demo: mở tab "Phân tích học tập" của khóa `DEMO-LA` bằng tài khoản giảng viên → panel "Cần chú ý", bấm "Xử lý" một sinh viên → "Gửi nhắc nhở"; sinh viên đó nhận thông báo ngay trên chuông.

---

## 🎯 4. KỊCH BẢN THỰC HÀNH & THUYẾT MINH DEMO (TESTING SCENARIOS)

### Kịch bản 1: Thử nghiệm Sinh viên học bài và làm Quiz (Tuần 4 - 6)
1. Truy cập `http://localhost:3000`.
2. Ở thanh Navbar, bấm nút **Demo: Sinh viên** (hệ thống tự động đăng nhập tài khoản sinh viên `student@lms.edu.vn`).
3. Kéo xuống mục **Khóa học của tôi**:
   - Thấy khóa học *"Kiến Trúc Microservices & Fullstack E-Learning với Next.js & NestJS"*.
   - Bấm **"Vào học ngay"** để mở không gian học tập LMS Player (`/courses/[id]/learn`).
4. Tại giao diện học bài:
   - Xem video bài giảng, đọc tóm tắt kiến thức.
   - Bấm nút **"Hoàn thành bài này"**: Thanh tiến độ (Progress Bar) sẽ lập tức tăng tỷ lệ % trực quan!
   - Bấm nút **"Làm bài kiểm tra Quiz (10 phút)"** để chuyển sang phòng thi.
5. Tại giao diện thi Quiz (`/courses/[id]/quiz/[quizId]`):
   - Quan sát đồng hồ đếm ngược thời gian thực.
   - Chọn các phương án trả lời cho các câu hỏi trắc nghiệm Microservices, RabbitMQ, Next.js.
   - Bấm **"Nộp bài kiểm tra"**:
     - Hệ thống tự động tính điểm theo thang 10, hiển thị kết quả Đạt / Chưa đạt.
     - Hiển thị bảng giải thích đáp án chi tiết từng câu hỏi (màu xanh là đúng, màu đỏ là sai kèm lời giải của giảng viên).

### Kịch bản 2: Thử nghiệm Giảng viên tạo khóa học & quản lý bài giảng (Tuần 5)
1. Ở thanh Navbar, bấm nút **Demo: Giảng viên**.
2. Bấm vào menu **"Quản lý Giảng viên"** trên thanh điều hướng (`/instructor`).
3. Giảng viên có thể:
   - Bấm **"Tạo Khóa Học Mới"**: Điền tiêu đề, cấp độ, danh mục và mô tả để xuất bản khóa học mới.
   - Bấm **"Thêm bài học"** vào khóa học có sẵn: Nhập tiêu đề bài giảng và link video Youtube.

### Kịch bản 3: Thử nghiệm Quản trị viên (Admin)
1. Ở thanh Navbar, bấm nút **Demo: Admin**.
2. Có toàn quyền quản lý hệ thống, duyệt khóa học và phân quyền người dùng.

---

## 📁 5. CẤU TRÚC THƯ MỤC MONOREPO

```text
khoaluanlms/
├── docs/                       # Tài liệu SRS & Thiết kế kiến trúc kỹ thuật
│   ├── SRS.md                  # Đặc tả yêu cầu phần mềm Tuần 1
│   └── ARCHITECTURE.md         # Kiến trúc Microservices & Data flow Tuần 2
├── docker/
│   └── docker-compose.yml      # Cấu hình Postgres, Redis, RabbitMQ, Qdrant
├── packages/
│   └── database/               # Prisma ORM & Database Layer
│       ├── prisma/
│       │   ├── schema.prisma   # 22 Bảng chuẩn theo file erd.png
│       │   └── seed.ts         # Script nạp dữ liệu mẫu có sẵn
│       └── src/index.ts        # Prisma client dùng chung
├── services/
│   └── lms-api/                # Backend Microservice chính (Express + TypeScript)
│       └── src/
│           ├── middlewares/    # Xác thực JWT & phân quyền RBAC
│           ├── routes/         # Auth, Course, Lesson, Quiz, Enrollment, Activity Log
│           └── index.ts        # Entrypoint máy chủ cổng 4000
├── apps/
│   └── web/                    # Frontend Web Portal (Next.js 14 + Tailwind CSS)
│       ├── app/                # Pages: Catalog, Learn, Quiz, Instructor Dashboard
│       ├── components/         # Navbar, Layout components
│       └── lib/                # AuthContext & API client
├── .env                        # File cấu hình biến môi trường
├── package.json                # Monorepo root cấu hình npm workspaces
└── RUN_GUIDE.md                # File hướng dẫn bạn đang đọc
```

---

🎉 **Chúc hai bạn Lê Minh Tuấn và Lê Huỳnh Công Tiếp hoàn thành xuất sắc khóa luận tốt nghiệp!**
