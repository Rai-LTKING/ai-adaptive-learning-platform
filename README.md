# AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace

Nền tảng học tập thích ứng thông minh ứng dụng Trí tuệ nhân tạo, Learning Analytics và Không gian cộng tác học tập.

## 👥 Nhóm Thực Hiện (Khóa Luận Tốt Nghiệp)
- **Lê Minh Tuấn**
- **Lê Huỳnh Công Tiếp**

---

## 🏛️ Kiến Trúc Hệ Thống (Microservices Architecture)
- **Frontend**:
  - `apps/web` — Next.js 14 (App Router, Tailwind CSS, TypeScript).
  - `apps/mobile` — React Native (Expo SDK 58, Expo Router, NativeWind v4).
- **API Gateway & Backend Services**:
  - `services/api-gateway` (Express + HTTP/WebSocket Reverse Proxy, cổng 8080): điểm vào duy nhất cho Web & Mobile, tích hợp Load Balancer (Round-Robin + Least-Active + Circuit Breaker), Rate Limiter phân tán (Redis + Memory fallback), CORS/Helmet và định tuyến REST, SSE, Multipart, Socket.IO.
  - `services/lms-api` (Express + Prisma, cổng 4000): xác thực JWT + RBAC, khóa học, bài học, quiz và chấm tự động, bài tập, sổ điểm, thông báo.
  - `services/collab-service` (Socket.IO, cổng 5002): chat, workspace nhóm, Kanban, Jitsi, cầu nối realtime cho mọi service.
  - `services/analytics-service` (cổng 5003): thu thập sự kiện học tập qua RabbitMQ, Engagement Score, dashboard giảng viên, can thiệp nguy cơ.
  - `services/ai-service` (FastAPI, cổng 8000): tìm kiếm ngữ nghĩa, AI Tutor RAG trên Qdrant, mô hình dự đoán bỏ học / trượt môn huấn luyện trên OULAD, mức thành thạo theo chủ đề và lộ trình gợi ý (Adaptive Learning), sinh nội dung bằng AI (tóm tắt, ghi chú, câu hỏi quiz, câu luyện tập, flashcard SM-2).
- **Database & Messaging**: PostgreSQL 16, Redis 7 (cache, pub/sub), RabbitMQ 3 (sự kiện học tập, hàng đợi tác vụ AI), Qdrant (vector).

---

## ✨ Chức Năng Chính
- **Học tập & đánh giá**: khóa học, bài học (video, tài liệu), quiz nhiều loại câu hỏi với ma trận đề và chấm tự động, bài tập, sổ điểm.
- **Cộng tác**: chat, workspace nhóm, Kanban, bảng trắng, họp trực tuyến.
- **Learning Analytics**: sự kiện học tập chuẩn hóa, Engagement Score, dashboard giảng viên realtime, cảnh báo sớm nguy cơ bỏ học / trượt môn kèm lý do và công cụ can thiệp.
- **AI**: tìm kiếm ngữ nghĩa, AI Tutor có trích dẫn nguồn, lộ trình học cá nhân hóa theo mức thành thạo từng chủ đề, tóm tắt bài / câu hỏi quiz do AI soạn (giảng viên duyệt), luyện tập và flashcard SM-2, Trợ lý học tập AI, thống kê AI cho Admin.

---

## 🚀 Hướng Dẫn Khởi Chạy
- Từng bước cài đặt, tài khoản, dữ liệu mẫu, kịch bản demo: [**`RUN_GUIDE.md`**](./RUN_GUIDE.md)
- Chức năng đã làm tuần 10–12 theo từng vai trò: [**`docs/ChucNang_Tuan10-12.md`**](./docs/ChucNang_Tuan10-12.md)
- Learning Analytics, AI Service, công thức và mô hình dự báo (tuần 10–11): [**`docs/TaiLieu_Tuan10-11.md`**](./docs/TaiLieu_Tuan10-11.md)
- Adaptive Learning, sinh nội dung bằng AI, Trợ lý học tập AI (tuần 12): [**`docs/TaiLieu_Tuan12.md`**](./docs/TaiLieu_Tuan12.md)
- Hệ thống quiz, ma trận đề, XML và chấm điểm: [**`docs/QUIZ_SYSTEM.md`**](./docs/QUIZ_SYSTEM.md)

```bash
npm install
docker compose -f docker/docker-compose.yml --env-file .env up -d   # PostgreSQL, Redis, RabbitMQ, Qdrant
npm run db:generate && npm run db:push && npm run db:seed          # bảng + dữ liệu nền
# mỗi lệnh một terminal
npm run dev:gateway
npm run dev:api
npm run dev:collab
npm run dev:analytics
npm run dev:ai          # cài Python lần đầu: services/ai-service/README.md
npm run dev:web
npm run seed:sample     # học kỳ mẫu: 4 khóa, 36 sinh viên, 6 tuần hoạt động
```
