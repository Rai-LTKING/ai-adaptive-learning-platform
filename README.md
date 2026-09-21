# AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace

Nền tảng học tập thích ứng thông minh ứng dụng Trí tuệ nhân tạo, Learning Analytics và Không gian cộng tác học tập.

## 👥 Nhóm Thực Hiện (Khóa Luận Tốt Nghiệp)
- **Lê Minh Tuấn**
- **Lê Huỳnh Công Tiếp**

---

## 🏛️ Kiến Trúc Hệ Thống (Microservices Architecture)
- **Frontend**: Next.js 14 (App Router, Tailwind CSS, TypeScript) + React Native (Mobile App)
- **Backend Services**:
  - `services/lms-api`: Authentication (JWT + RBAC), Course Management, Lessons, Quizzes & Auto-grading, Enrollments, Progress Tracking.
  - `collab-service` (Giai đoạn 2): Realtime WebSocket, Jitsi Meet & Group Workspaces.
  - `analytics-service` (Giai đoạn 2): Activity Logs Ingestion, Engagement metrics via RabbitMQ.
  - `ai-service` (Giai đoạn 2): FastAPI, LangChain, RAG AI Tutor, Qdrant Vector DB, ML Dropout/Performance Risk models.
- **Database & Messaging**:
  - PostgreSQL 16 (22 models theo ERD chuẩn hóa)
  - Redis 7 (Caching, Session, Pub/Sub)
  - RabbitMQ 3 Management (Event-driven message broker)
  - Qdrant Vector Database

---

## 🚀 Hướng Dẫn Khởi Chạy
Xem chi tiết tài liệu hướng dẫn từng bước tại: [**`RUN_GUIDE.md`**](./RUN_GUIDE.md)

Đặc tả hệ thống quiz, ma trận đề, XML và chấm điểm: [**`docs/QUIZ_SYSTEM.md`**](./docs/QUIZ_SYSTEM.md)

```bash
# 1. Cài đặt thư viện
npm install

# 2. Đồng bộ Database & Nạp dữ liệu mẫu
npm run db:generate
npm run db:push
npm run db:seed

# 3. Khởi động Backend API (Port 4000)
npm run dev:api

# 4. Khởi động Web App Next.js (Port 3000)
npm run dev:web
```
