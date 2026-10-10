# HƯỚNG DẪN CÀI ĐẶT VÀ CHẠY HỆ THỐNG SMART LMS
## Đề tài: AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace
**Sinh viên thực hiện**: Lê Minh Tuấn & Lê Huỳnh Công Tiếp · *Cập nhật đến tuần 12*

- Chức năng tuần 10–12 theo từng vai trò: [`docs/ChucNang_Tuan10-12.md`](./docs/ChucNang_Tuan10-12.md)
- Tài liệu kỹ thuật Learning Analytics, AI Service, AI Tutor, mô hình dự báo (tuần 10–11): [`docs/TaiLieu_Tuan10-11.md`](./docs/TaiLieu_Tuan10-11.md)
- Tài liệu kỹ thuật Adaptive Learning, sinh nội dung AI, Trợ lý AI (tuần 12): [`docs/TaiLieu_Tuan12.md`](./docs/TaiLieu_Tuan12.md)

---

## 1. Hệ thống gồm những gì?

| Thành phần | Công nghệ | Cổng | Lệnh chạy | Vai trò |
| :-- | :-- | --: | :-- | :-- |
| `apps/web` | Next.js 14, React, Tailwind | 3000 | `npm run dev:web` | Giao diện cho sinh viên, giảng viên, admin |
| `services/lms-api` | Express, Prisma | 4000 | `npm run dev:api` | Tài khoản, khóa học, bài học, quiz, bài tập, điểm, thông báo |
| `services/collab-service` | Socket.IO, Redis | 5002 | `npm run dev:collab` | Realtime: chat, workspace, Kanban, thông báo, đẩy sự kiện tới trình duyệt |
| `services/analytics-service` | Express, RabbitMQ consumer | 5003 | `npm run dev:analytics` | Thu thập sự kiện học tập, Engagement Score, dashboard, can thiệp |
| `services/ai-service` | FastAPI (Python), Qdrant, scikit-learn | 8000 | `npm run dev:ai` | Tìm kiếm ngữ nghĩa, AI Tutor (RAG), mô hình dự đoán nguy cơ, mức thành thạo và lộ trình gợi ý, sinh nội dung AI, luyện tập, flashcard |
| PostgreSQL 16 | Docker | 5432 | Docker Compose | Cơ sở dữ liệu chính (Prisma schema) |
| Redis 7 | Docker | 6379 | Docker Compose | Cache, giới hạn tần suất, kênh `collab:sync` cho realtime |
| RabbitMQ 3 | Docker | 5672 / 15672 | Docker Compose | Hàng đợi sự kiện học tập (`learning.events`): `analytics.activity`, `ai.ingest`, `ai.adaptive`; hàng đợi tác vụ AI `ai.generate`; trang quản trị ở cổng 15672 |
| Qdrant | Docker | 6333 | Docker Compose | Cơ sở dữ liệu vector cho tìm kiếm ngữ nghĩa và AI Tutor |

```mermaid
flowchart LR
  Web[apps/web :3000] -->|REST| API[lms-api :4000]
  Web -->|REST| AN[analytics-service :5003]
  Web -->|REST + SSE| AI[ai-service :8000]
  Web <-->|Socket.IO| CO[collab-service :5002]
  API -->|sự kiện| MQ[(RabbitMQ)]
  AI -->|sự kiện| MQ
  MQ --> AN
  MQ -->|"content.* · ai.adaptive"| AI
  AI <-->|ai.generate| MQ
  API & AN & AI -->|collab:sync| R[(Redis)]
  R --> CO
  API & AN & AI --> PG[(PostgreSQL)]
  AI --> Q[(Qdrant)]
```

---

## 2. Yêu cầu máy

| Thành phần | Phiên bản / ghi chú |
| :-- | :-- |
| Node.js | 20 trở lên (đã chạy với 22.12) và npm 10 trở lên |
| Docker Desktop | Chạy PostgreSQL, Redis, RabbitMQ, Qdrant |
| Python | 3.12 hoặc 3.13 cho ai-service (Windows: `py -0` để xem bản đã cài; 3.14 có thể thiếu thư viện) |
| Ổ đĩa | ~6 GB trống cho thư viện Python và model embedding `multilingual-e5-large` (~4 GB) |
| RAM | Tối thiểu 8 GB; khuyên dùng 16 GB khi chạy đủ 5 service (ai-service chiếm ~1,2 GB, Next.js dev ~1 GB) |
| Khóa LLM | `PROXY_API_KEY` (proxy Gemini CLI) cho AI Tutor; không có thì tìm kiếm và mọi chức năng khác vẫn chạy |

---

## 3. Cài đặt lần đầu

### Bước 1. Cài thư viện Node
```bash
npm install
```
Một lệnh cài cho mọi workspace (`apps/*`, `services/*`, `packages/*`).

### Bước 2. Tạo file `.env` ở thư mục gốc
```bash
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
```
Bắt buộc sửa các dòng sau (các dòng còn lại để mặc định là chạy được ở máy cá nhân):

| Biến | Điền gì |
| :-- | :-- |
| `POSTGRES_PASSWORD` | Mật khẩu PostgreSQL trong Docker (tự đặt) |
| `DATABASE_URL` | `postgresql://postgres:<POSTGRES_PASSWORD>@localhost:5432/lms_db?schema=public` |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Hai chuỗi ngẫu nhiên dài, khác nhau |
| `INTERNAL_SERVICE_TOKEN` | Chuỗi ngẫu nhiên dài, dùng chung giữa các service khi gọi nhau |
| `ADMIN_SECRET_KEY` | Mã bí mật khi đăng ký tài khoản admin |

Không bắt buộc: `SMTP_*` (gửi OTP quên mật khẩu qua email), `CLOUDINARY_*` (tải ảnh/video, xuất XML quiz).
Tạo chuỗi ngẫu nhiên: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
**Không commit file `.env`** (đã có trong `.gitignore`).

### Bước 3. Bật hạ tầng bằng Docker
```bash
docker compose -f docker/docker-compose.yml --env-file .env up -d
docker ps        # phải thấy lms_postgres, lms_redis, lms_rabbitmq, lms_qdrant
```

### Bước 4. Tạo bảng và dữ liệu nền
```bash
npm run db:generate     # sinh Prisma Client
npm run db:push         # tạo / cập nhật bảng theo packages/database/prisma/schema.prisma
npm run db:seed         # tài khoản admin, giảng viên, sinh viên mẫu, 3 khóa học, workspace demo
```
> `db:seed` **xóa toàn bộ dữ liệu cũ** rồi tạo lại. Chỉ chạy khi muốn làm mới cơ sở dữ liệu.

### Bước 5. Cài ai-service (Python)
```bash
cd services/ai-service
py -3.13 -m venv .venv                                   # macOS/Linux: python3.13 -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt  # macOS/Linux: .venv/bin/python ...
cp .env.example .env                                     # điền PROXY_API_KEY, EMBEDDING_CACHE_DIR
cd ../..
npm run ai:model -- gemini-3.8-flash --test              # chọn model LLM và gửi thử 1 câu
```
Chi tiết từng biến và cách đổi model: [`services/ai-service/README.md`](./services/ai-service/README.md).
Các biến của tuần 12 (đều có giá trị mặc định, không bắt buộc điền):

| Biến | Mặc định | Ý nghĩa |
| :-- | :-- | :-- |
| `ADAPTIVE_DEBOUNCE_SECONDS` | 30 | Sau sự kiện học tập bao lâu thì tính lại mức thành thạo và lộ trình |
| `GENERATE_CONCURRENCY` | 2 | Số tác vụ sinh nội dung AI chạy cùng lúc |
| `GENERATE_DAILY_LIMIT` / `TUTOR_DAILY_LIMIT` | 20 / 50 | Hạn mức mặc định mỗi sinh viên / ngày (Admin đổi được trong `/admin`) |
| `QUIZ_DEDUPE_SIMILARITY` | 0.92 | Ngưỡng loại câu AI trùng câu đã có |
| `FLASHCARD_REMINDER_HOUR` | 19 | Giờ gửi nhắc ôn thẻ (giờ Việt Nam) |
Lần chạy đầu ai-service tải model embedding (~4 GB) nên mất vài phút; các lần sau dùng bản đã lưu.

### Bước 6. Chạy các service (mỗi lệnh một cửa sổ terminal)
```bash
npm run dev:api
npm run dev:collab
npm run dev:analytics
npm run dev:ai
npm run dev:web
```
Không bắt buộc: `npm run dev:code-worker` (chấm câu hỏi lập trình trong Docker, chuẩn bị bằng `npm run setup:code-worker`).

Kiểm tra:

| Service | Địa chỉ kiểm tra |
| :-- | :-- |
| Web | http://localhost:3000 |
| lms-api | http://localhost:4000/api/health |
| collab-service | http://localhost:5002/health |
| analytics-service | http://localhost:5003/health |
| ai-service | http://localhost:8000/health (`embedding.status` phải là `ready`, `risk_model` là `oulad-v1`) |
| RabbitMQ | http://localhost:15672 (guest / guest) |
| Qdrant | http://localhost:6333/dashboard |

### Bước 7. Nạp dữ liệu mẫu cho học kỳ (nên chạy khi các service đã bật)
```bash
npm run seed:sample
```
Script thêm 4 khóa học có nội dung thật, 2 giảng viên, 36 sinh viên và khoảng 6 tuần lịch sử học tập (mục 5).
Nếu ai-service và analytics-service đang chạy, script tự đưa nội dung vào Qdrant và tính Engagement + nguy cơ.
Nếu chưa chạy, bật service rồi bấm "Tính lại" trong tab Phân tích học tập của từng khóa.

---

## 4. Tài khoản đăng nhập

Sinh viên đăng nhập bằng **MSSV hoặc email**. Trang đăng nhập có nút "Điền mẫu" cho các tài khoản đầu bảng.

| Vai trò | Tài khoản | Mật khẩu | Ghi chú |
| :-- | :-- | :-- | :-- |
| Admin | `admin@lms.edu.vn` | `Admin@123456` | Quản trị hệ thống |
| Giảng viên | `giangvien@lms.edu.vn` | `Giangvien@123456` | Phụ trách khóa DS1010 (Python) và các khóa của `db:seed` |
| Giảng viên | `triettran@lms.edu.vn` | `Giangvien@123456` | Phụ trách SE2020 (Công nghệ phần mềm) |
| Giảng viên | `gv.hoa@lms.edu.vn` | `Giangvien@123456` | Phụ trách IT3090 (Cơ sở dữ liệu) — tạo bởi `seed:sample` |
| Giảng viên | `gv.khoa@lms.edu.vn` | `Giangvien@123456` | Phụ trách NT1050 (Mạng máy tính) — tạo bởi `seed:sample` |
| Sinh viên | `22692271` (Nguyễn Văn An) | `Sinhvien@123456` | Tài khoản demo chính, học IT3090 và DS1010 |
| Sinh viên | `23110001` … `23110036` | `Sinhvien@123456` | Sinh viên mẫu, email `<MSSV>@sv.lms.edu.vn` |
| Sinh viên | `22692272` | `123456789` | Bắt buộc đổi mật khẩu ở lần đăng nhập đầu |

---

## 5. Dữ liệu mẫu

### 5.1. Khóa học (`npm run seed:sample`)

| Mã | Khóa học | Giảng viên | Nội dung |
| :-- | :-- | :-- | :-- |
| IT3090 | Cơ sở dữ liệu | ThS. Phạm Thị Hoa | Mô hình quan hệ, SQL, chuẩn hóa (có đoạn đọc tiếng Anh), giao dịch ACID, chỉ mục, NoSQL |
| DS1010 | Lập trình Python cho Khoa học dữ liệu | TS. Nguyễn Văn Giảng | Python cơ bản, hàm, list/dict, NumPy, Pandas, Matplotlib |
| NT1050 | Mạng máy tính | ThS. Lê Đăng Khoa | OSI/TCP-IP, địa chỉ IP và chia mạng con, TCP/UDP, DNS/HTTP, định tuyến, bảo mật |
| SE2020 | Nhập môn Công nghệ phần mềm | TS. Trần Minh Triết | Quy trình, yêu cầu, UML, kiểm thử, Agile/Scrum, Git |

Mỗi khóa: 6 bài học mở dần theo tuần, chủ đề câu hỏi theo bài (mỗi bài đã gắn chủ đề kiến thức để tính mức thành thạo), **Quiz 1 đã hết hạn**, **Quiz 2 đang mở** (còn 3 ngày),
**Bài tập 1 đã chấm**, **Bài tập 2 còn hạn** (còn khoảng 6 ngày, dùng để thử chế độ gợi ý của AI Tutor), lịch học
hằng tuần, workspace của lớp (kênh chat, nhóm chat, Kanban). Khóa học bắt đầu khoảng 6 tuần trước ngày chạy script.

### 5.2. Kiểu hành vi của sinh viên mẫu

| Kiểu | Mô tả | Kết quả thường thấy trên dashboard |
| :-- | :-- | :-- |
| GIOI | Học đều 5 ngày/tuần, nộp sớm, điểm cao | Engagement cao, nguy cơ LOW |
| KHA | Học 3–4 ngày/tuần, nộp đúng hạn | Engagement trung bình, đa số LOW, một số MEDIUM |
| NUOC_RUT | Gần như không học, dồn sát hạn, có bài nộp muộn | Nguy cơ MEDIUM/HIGH, lý do "Nộp trễ…" |
| GIAM_DAN | Học tốt 2 tuần đầu rồi bỏ dần | Nguy cơ HIGH, lý do "… ngày chưa vào học", "Hoạt động giảm …%" |
| BO_HOC | Chỉ vào tuần đầu | Nguy cơ HIGH, không nộp bài |
| MOI_VAO | Ghi danh 4 ngày trước | "Chưa đủ dữ liệu" (chưa đánh giá nguy cơ) |

Mỗi sinh viên có một thói quen chung; ở từng môn có thể lệch một bậc. Dữ liệu sinh bằng số ngẫu nhiên có seed nên
chạy lại cho cùng kết quả (ngày tháng tính theo ngày chạy).

### 5.3. Lệnh dữ liệu

| Lệnh | Tác dụng |
| :-- | :-- |
| `npm run db:seed` | Làm mới toàn bộ cơ sở dữ liệu với dữ liệu nền (xóa hết dữ liệu cũ) |
| `npm run seed:sample` / `seed:sample:reset` | Thêm / xóa học kỳ mẫu (4 khóa, 36 sinh viên) |
| `npm run seed:analytics-demo` / `:reset` | Khóa `DEMO-LA` với 24 sinh viên ảo (không đăng nhập được), dùng minh họa dashboard |
| `node scripts/seed-analytics-demo.mjs --refresh-content` | Cập nhật nội dung bài và đề bài tập của `DEMO-LA`, đưa lại vào Qdrant |

Dữ liệu mẫu chỉ dùng để demo, không dùng để huấn luyện hay đánh giá mô hình dự đoán (mô hình huấn luyện trên OULAD).

---

## 6. Kịch bản demo

Mở hai trình duyệt (hoặc một cửa sổ ẩn danh) để thấy realtime giữa giảng viên và sinh viên.

### Sinh viên (`22692271`)
1. **Học bài và tìm kiếm**: vào khóa *Cơ sở dữ liệu* → "Vào học". Ô tìm kiếm ở cột trái: thử "chuẩn hóa dữ liệu để làm gì" hoặc "What is third normal form?" (câu tiếng Anh vẫn ra bài tiếng Việt).
2. **AI Tutor**: bấm "Hỏi AI Tutor" ở góc phải → hỏi "3NF khác 2NF ở điểm nào?". Câu trả lời hiện dần, có trích dẫn [1]; bấm vào số trích dẫn để xem đoạn tài liệu. Hỏi "công thức nấu phở" → AI từ chối vì không có trong tài liệu. Dán đề *Bài tập 2* vào → AI chỉ gợi ý, không giải hộ.
3. **Quiz đang mở**: mở *Kiểm tra: Chuẩn hóa và giao dịch* → bắt đầu làm. Trong lúc làm, panel AI Tutor báo đang bị khóa; nộp bài xong thì dùng lại được.
4. **Tiến độ cá nhân**: trang sinh viên hiển thị Engagement, hạn nộp sắp tới, điểm (sinh viên không thấy mức nguy cơ).
5. **Lộ trình của bạn** (tuần 12): trang `/student` và cột trái trang học hiển thị gợi ý (sắp hết hạn, cần ôn lại, luyện tập, học tiếp, ôn thẻ). Làm quiz đang mở và cố ý sai nhiều câu một chủ đề → khoảng 30 giây sau widget tự đổi sang gợi ý ôn chủ đề đó. Bấm "Bài tiếp theo", học rồi "Hoàn thành bài học" → gợi ý chuyển xong.
6. **Trợ lý AI**: nút "Trợ lý AI" trên trang học → 6 tab Hỏi đáp / Tìm kiếm / Lộ trình (mức thành thạo theo chủ đề) / Ôn tập / Luyện tập / Ghi chú. Bôi đen một đoạn bài → "Giải thích đoạn đang chọn".
7. **Luyện tập**: "Kiểm tra nhanh 5 câu" hoặc một chủ đề yếu → làm, nộp, xem đáp án và giải thích, thử "Báo câu sai". Lần đầu của một chủ đề cần chờ AI soạn kho câu (có thanh tiến độ), các bạn sau dùng ngay.
8. **Flashcard**: tab Ôn tập → "Tạo bộ thẻ" → "Thêm vào bộ ôn" → "Ôn ngay": lật thẻ bằng phím cách, chấm bằng phím 1–4. 19:00 có nhắc ôn nếu còn thẻ đến hạn.
9. **Trang `/assistant`**: hội thoại theo khóa, khung chat, cột nguồn trích dẫn.

### Giảng viên (`gv.hoa@lms.edu.vn` hoặc `giangvien@lms.edu.vn`)
1. **Dashboard**: trang khóa học → tab "Phân tích học tập": thẻ KPI (đang học, nguy cơ cao, cần theo dõi…), panel "Cần chú ý", bảng sinh viên lọc theo nguy cơ, heatmap giờ học, phễu hoàn thành bài.
2. **Realtime**: trong lúc sinh viên học / nộp bài ở trình duyệt kia, luồng "Hoạt động mới" và bảng sinh viên cập nhật ngay.
3. **Cảnh báo và can thiệp**: bấm "Xử lý" ở một sinh viên nguy cơ cao → xem xác suất, lý do, biểu đồ diễn biến → "Gửi nhắc nhở" (mẫu tin đã soạn sẵn, sửa được) → sinh viên nhận thông báo ngay trên chuông. "Bỏ qua" bắt buộc nhập lý do.
4. **Tính lại**: nút "Tính lại" chạy lại Engagement và nguy cơ; sinh viên chuyển lên mức cao hơn sẽ sinh thông báo `AI_ALERT` cho giảng viên.
5. **Tắt AI Tutor**: "Chỉnh sửa khóa học" → tắt "AI Tutor cho sinh viên" → Trợ lý AI của sinh viên đang mở bị khóa ngay.
6. **Chủ đề và tóm tắt AI** (tuần 12): "Sửa bài học" → chọn chủ đề kiến thức (hoặc "Gợi ý chủ đề") → "Tạo tóm tắt bằng AI" → xem tiến độ → sửa bản nháp → "Duyệt & dùng làm tóm tắt". Sinh viên thấy tóm tắt có nhãn "AI tạo · GV đã duyệt".
7. **Câu hỏi AI**: tạo quiz nháp → bước "Câu hỏi" → "Tạo câu hỏi bằng AI" → chọn bài, số câu, loại câu (hoặc "Theo ma trận đề") → xem câu, câu bị loại kèm lý do → chọn câu → "Thêm vào quiz". Câu có nhãn "AI" và nguồn; tự bấm công bố.
8. **Ẩn nội dung AI**: trong Trợ lý AI trên trang học, giảng viên ẩn được ghi chú / bộ thẻ AI không phù hợp.

### Admin (`admin@lms.edu.vn`)
Quản lý người dùng, duyệt giảng viên, danh mục. Tab **"Thống Kê AI"** (tuần 12): lượt dùng theo ngày và chức năng, token, tỷ lệ lỗi, độ trễ, đánh giá 👍/👎; đổi hạn mức mỗi sinh viên / ngày; bật / tắt AI theo khóa.

---

## 7. Lệnh thường dùng

| Lệnh | Tác dụng |
| :-- | :-- |
| `npm run dev:api` / `dev:web` / `dev:collab` / `dev:analytics` / `dev:ai` | Chạy từng service ở chế độ phát triển |
| `npm run db:studio` | Xem / sửa dữ liệu bằng Prisma Studio |
| `npm run ai:model` | Xem model LLM đang dùng và đổi model (không cần khởi động lại ai-service) |
| `npm run ai:check` | Kiểm tra kết nối LLM |
| `POST http://127.0.0.1:8000/internal/reindex` | Đưa lại toàn bộ bài học / tài liệu vào Qdrant (header `X-Internal-Token`, body `{"course_id": "..."}` hoặc rỗng) |
| `POST http://127.0.0.1:8000/internal/risk/recompute` | Tính nguy cơ ngay cho một khóa hoặc mọi khóa (header `X-Internal-Token`) |
| `POST http://127.0.0.1:8000/internal/flashcards/remind` | Gửi ngay lượt nhắc ôn thẻ (bình thường tự chạy 19:00; vẫn 1 thông báo / sinh viên / ngày) |
| `cd services/ai-service && .venv/Scripts/python -m ml.train` | Huấn luyện lại mô hình nguy cơ (cần `requirements-train.txt`, dữ liệu OULAD) |

## 8. Chạy kiểm thử

```bash
npm test --workspace=apps/web                     # hàm thuần của giao diện (định dạng, SSE, Markdown, nguy cơ, lộ trình, tác vụ AI)
npm test --workspace=services/lms-api             # quiz, chấm điểm, tiến độ, thêm câu AI vào quiz
npm test --workspace=services/analytics-service   # Engagement Score, múi giờ
npm test --workspace=packages/learning-events     # định dạng sự kiện
cd services/ai-service && .venv/Scripts/python -m pytest      # RAG, AI Tutor, nguy cơ, mức thành thạo, lộ trình, sinh nội dung, SM-2
cd services/ai-service && .venv/Scripts/python -m eval.eval_retrieval   # đánh giá truy xuất (cần khóa DEMO-LA)
```

---

## 9. Xử lý sự cố

| Hiện tượng | Cách xử lý |
| :-- | :-- |
| `Can't reach database server` | Docker Desktop chưa chạy hoặc container chưa bật: mở Docker Desktop rồi chạy lại lệnh `docker compose … up -d` |
| `db:push` / `db:generate` báo `EPERM … query_engine` | Windows đang khóa file Prisma: dừng lms-api, collab-service, analytics-service rồi chạy lại |
| ai-service báo 503 "đang khởi động" | Model embedding đang nạp (lần đầu còn tải về); chờ `/health` báo `ready` |
| Sửa code Python nhưng ai-service không đổi | Trên Windows chế độ tự nạp lại bị tắt (lỗi của uvicorn): dừng và chạy lại `npm run dev:ai`, hoặc dùng `npm run dev:ai -- --reload` |
| Lỗi `UnicodeEncodeError` / chữ Việt bị lỗi khi chạy Python | Chạy qua `npm run dev:ai` (đã bật UTF-8) hoặc đặt `PYTHONUTF8=1` |
| Node gọi ai-service bị `ECONNREFUSED ::1` | Dùng `http://127.0.0.1:8000` thay vì `localhost` cho lời gọi nội bộ |
| AI Tutor trả lời rất chậm (30–60 giây) | Proxy LLM miễn phí đang quá tải; thử lại sau hoặc đổi model bằng `npm run ai:model` |
| AI Tutor báo chưa cấu hình | Chưa điền `PROXY_API_KEY` trong `services/ai-service/.env` |
| Dashboard không có số liệu nguy cơ | Bấm "Tính lại" trong tab Phân tích học tập (cần ai-service đang chạy) |
| Next.js dev bị "JavaScript heap out of memory" | Máy thiếu RAM: tắt bớt service không dùng tới, đóng bớt ứng dụng |
| Cổng đã bị chiếm (`EADDRINUSE`) | Một bản service cũ vẫn chạy: tắt cửa sổ terminal cũ hoặc dừng tiến trình chiếm cổng |
| Lộ trình chưa đổi ngay sau khi nộp quiz | Bình thường: hệ thống gom sự kiện 30 giây rồi mới tính lại (`ADAPTIVE_DEBOUNCE_SECONDS`); cần ai-service đang chạy |
| Tác vụ AI đứng ở "Đang xếp hàng" | ai-service chưa chạy hoặc mất kết nối RabbitMQ; bật lại ai-service, tác vụ trong hàng đợi sẽ tự chạy tiếp |
| Tạo nội dung AI báo "sai định dạng" hoặc "AI tạm thời không phản hồi" | Proxy LLM quá tải hoặc model trả JSON lỗi: thử lại sau, hoặc đổi model bằng `npm run ai:model`; lượt của sinh viên được hoàn lại |
| Gợi ý "Cần ôn lại" không kèm tài liệu | Khóa chưa có tài liệu (PDF, DOCX…) đã được AI xử lý; dữ liệu mẫu chỉ có nội dung bài nên chỉ gợi ý bài |
| lms-api khởi động nhưng không mở cổng 4000 | Thường do chạy trước khi Docker / RabbitMQ sẵn sàng: dừng và chạy lại `npm run dev:api` |

---

## 10. Cấu trúc thư mục

```text
ai-adaptive-learning-platform/
├── apps/web/                    # Next.js: trang học, quiz, dashboard, AI Tutor, tìm kiếm
├── services/
│   ├── lms-api/                 # REST API chính (Express + Prisma)
│   ├── collab-service/          # Socket.IO: chat, workspace, realtime bridge
│   ├── analytics-service/       # Consumer RabbitMQ, Engagement Score, dashboard, can thiệp
│   └── ai-service/              # FastAPI: RAG (app/rag), AI Tutor (app/tutor), nguy cơ (app/risk), ML (ml/),
│                                #   Adaptive (app/adaptive), sinh nội dung (app/generation), luyện tập (app/practice), flashcard (app/flashcards)
├── packages/
│   ├── database/                # Prisma schema + seed nền
│   ├── learning-events/         # Định nghĩa sự kiện học tập dùng chung, publisher RabbitMQ
│   └── quiz-domain/             # Kiểu câu hỏi, đáp án dùng chung
├── scripts/                     # seed-sample-data, seed-analytics-demo, chạy ai-service, smoke test
├── docker/docker-compose.yml    # PostgreSQL, Redis, RabbitMQ, Qdrant
└── docs/                        # SRS, kiến trúc, quiz, kế hoạch, tài liệu tuần 10–11 và 12, chức năng tuần 10–12
```
