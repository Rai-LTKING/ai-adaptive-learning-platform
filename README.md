# AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace

Nền tảng học tập thích ứng thông minh ứng dụng Trí tuệ nhân tạo, Learning Analytics và Không gian cộng tác học tập.

## 👥 Nhóm Thực Hiện (Khóa Luận Tốt Nghiệp)
- **Lê Minh Tuấn**
- **Lê Huỳnh Công Tiếp**

---

## 🏛️ Kiến Trúc Hệ Thống (Microservices Architecture)
- **Frontend**: `apps/web` — Next.js 14 (App Router, Tailwind CSS, TypeScript).
- **Backend Services**:
  - `services/lms-api` (Express + Prisma, cổng 4000): xác thực JWT + RBAC, khóa học, bài học, quiz và chấm tự động, bài tập, sổ điểm, thông báo.
  - `services/collab-service` (Socket.IO, cổng 5002): chat, workspace nhóm, Kanban, Jitsi, cầu nối realtime cho mọi service.
  - `services/analytics-service` (cổng 5003): thu thập sự kiện học tập qua RabbitMQ, Engagement Score, dashboard giảng viên, can thiệp nguy cơ.
  - `services/ai-service` (FastAPI, cổng 8000): tìm kiếm ngữ nghĩa, AI Tutor RAG trên Qdrant, mô hình dự đoán bỏ học / trượt môn huấn luyện trên OULAD.
- **Database & Messaging**: PostgreSQL 16, Redis 7 (cache, pub/sub), RabbitMQ 3 (sự kiện học tập), Qdrant (vector).

---

## 🚀 Hướng Dẫn Khởi Chạy
- Từng bước cài đặt, tài khoản, dữ liệu mẫu, kịch bản demo: [**`RUN_GUIDE.md`**](./RUN_GUIDE.md)
- Learning Analytics, AI Service, công thức và mô hình dự báo (tuần 10–11): [**`docs/TaiLieu_Tuan10-11.md`**](./docs/TaiLieu_Tuan10-11.md)
- Hệ thống quiz, ma trận đề, XML và chấm điểm: [**`docs/QUIZ_SYSTEM.md`**](./docs/QUIZ_SYSTEM.md)

```bash
npm install
docker compose -f docker/docker-compose.yml --env-file .env up -d   # PostgreSQL, Redis, RabbitMQ, Qdrant
npm run db:generate && npm run db:push && npm run db:seed          # bảng + dữ liệu nền
# mỗi lệnh một terminal
npm run dev:api
npm run dev:collab
npm run dev:analytics
npm run dev:ai          # cài Python lần đầu: services/ai-service/README.md
npm run dev:web
npm run seed:sample     # học kỳ mẫu: 4 khóa, 36 sinh viên, 6 tuần hoạt động
```
