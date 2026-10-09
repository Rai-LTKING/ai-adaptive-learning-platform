# TÀI LIỆU KỸ THUẬT TUẦN 10–11
## Learning Analytics, AI Service, tìm kiếm ngữ nghĩa, AI Tutor và dự báo nguy cơ học tập

Đề tài: *AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace*
Nhóm thực hiện: Lê Minh Tuấn, Lê Huỳnh Công Tiếp

Tài liệu giải thích **hệ thống làm gì, hoạt động ra sao, dùng công thức và mô hình nào, vì sao chọn như vậy**,
để người chưa đọc mã nguồn cũng hiểu được. Cách cài đặt và chạy xem [`RUN_GUIDE.md`](../RUN_GUIDE.md);
kế hoạch gốc xem [`KeHoach_Tuan10-12.md`](./KeHoach_Tuan10-12.md); quy tắc nghiệp vụ dạng đặc tả xem mục 4–5 của [`SRS.md`](./SRS.md).

---

## Mục lục
1. [Tóm tắt](#1-tóm-tắt)
2. [Kiến trúc và công nghệ](#2-kiến-trúc-và-công-nghệ)
3. [Tuần 10 và tuần 11 đã làm những gì](#3-tuần-10-và-tuần-11-đã-làm-những-gì)
4. [Dòng sự kiện học tập](#4-dòng-sự-kiện-học-tập)
5. [Analytics-service hoạt động ra sao](#5-analytics-service-hoạt-động-ra-sao)
6. [Engagement Score: công thức và ví dụ](#6-engagement-score-công-thức-và-ví-dụ)
7. [AI-service: tổng quan](#7-ai-service-tổng-quan)
8. [Đưa tài liệu vào cơ sở dữ liệu vector (RAG ingest)](#8-đưa-tài-liệu-vào-cơ-sở-dữ-liệu-vector-rag-ingest)
9. [Tìm kiếm ngữ nghĩa](#9-tìm-kiếm-ngữ-nghĩa)
10. [AI Tutor](#10-ai-tutor)
11. [Dự báo nguy cơ: phân tích dữ liệu và huấn luyện mô hình](#11-dự-báo-nguy-cơ-phân-tích-dữ-liệu-và-huấn-luyện-mô-hình)
12. [Dự báo nguy cơ: chạy trên dữ liệu LMS, cảnh báo và can thiệp](#12-dự-báo-nguy-cơ-chạy-trên-dữ-liệu-lms-cảnh-báo-và-can-thiệp)
13. [Giao diện](#13-giao-diện)
14. [Danh mục API và sự kiện realtime](#14-danh-mục-api-và-sự-kiện-realtime)
15. [Kiểm thử và đánh giá](#15-kiểm-thử-và-đánh-giá)
16. [Hạn chế và hướng phát triển](#16-hạn-chế-và-hướng-phát-triển)
17. [Thuật ngữ](#17-thuật-ngữ)

---

## 1. Tóm tắt

| Câu hỏi | Trả lời ngắn |
| :-- | :-- |
| Hệ thống đo việc học thế nào? | Mọi hành vi học (xem bài, hoàn thành, làm quiz, nộp bài, chat nhóm…) được ghi thành **sự kiện học tập** có định dạng chuẩn, gửi qua **RabbitMQ** tới **analytics-service**. Thời gian học thực đo bằng tín hiệu "đang học" mỗi phút từ trình duyệt. |
| Mức độ tham gia tính ra sao? | **Engagement Score** 0–100 trên 14 ngày gần nhất, trung bình có trọng số của 5 thành phần: đều đặn, thời gian, nội dung, nộp bài đúng hạn, cộng tác. Thành phần không áp dụng được thì bỏ ra khỏi phép tính. |
| Giảng viên thấy gì? | Dashboard realtime: ai đang học, KPI lớp, bảng sinh viên, heatmap giờ học, phễu hoàn thành bài, luồng hoạt động, panel "Cần chú ý" với mức nguy cơ và lý do, công cụ can thiệp (nhắc nhở, ghi chú…). |
| AI Tutor trả lời dựa vào đâu? | **RAG**: tài liệu và nội dung bài học được chia đoạn, mã hóa thành vector (mô hình `multilingual-e5-large`) và lưu ở **Qdrant**. Câu hỏi được tìm kiếm lai (ngữ nghĩa + từ khóa BM25), lấy các đoạn liên quan nhất làm ngữ cảnh cho LLM, câu trả lời có trích dẫn `[n]`. Không có tài liệu liên quan thì từ chối, không bịa. |
| Dự báo nguy cơ bằng gì? | Hai mô hình **Logistic Regression đã hiệu chỉnh xác suất**, huấn luyện trên bộ dữ liệu mở **OULAD** (~32.000 sinh viên) tại các mốc 28/56/84 ngày: nguy cơ **bỏ học** và nguy cơ **trượt môn**. Chạy trên dữ liệu LMS bằng cùng bộ đặc trưng, cho mức LOW/MEDIUM/HIGH kèm tối đa 3 lý do tiếng Việt. |
| Kết quả mô hình? | Trên kỳ kiểm thử 2014J (chia theo thời gian): ROC-AUC **0,66–0,70** cho bỏ học và **0,74–0,84** cho trượt môn; sai số hiệu chỉnh xác suất (ECE) giảm từ ~0,3 xuống **0,01–0,07**. |
| Sinh viên có thấy điểm nguy cơ không? | **Không.** Mọi API và sự kiện realtime gửi cho sinh viên đều bỏ các trường nguy cơ; sinh viên chỉ nhận lời nhắc mang tính hỗ trợ từ giảng viên. |

---

## 2. Kiến trúc và công nghệ

### 2.1. Sơ đồ thành phần

```mermaid
flowchart LR
  subgraph Client
    Web["apps/web<br/>Next.js 14"]
  end
  subgraph Services
    API["lms-api :4000<br/>Express + Prisma"]
    CO["collab-service :5002<br/>Socket.IO"]
    AN["analytics-service :5003<br/>Express + consumer"]
    AI["ai-service :8000<br/>FastAPI (Python)"]
  end
  subgraph Infra
    PG[("PostgreSQL 16")]
    MQ[("RabbitMQ<br/>exchange learning.events")]
    R[("Redis 7<br/>cache + kênh collab:sync")]
    Q[("Qdrant<br/>collection lms_chunks")]
  end
  Web -->|REST| API
  Web -->|REST| AN
  Web -->|REST + SSE| AI
  Web <-->|Socket.IO| CO
  API -->|"activity.* / content.*"| MQ
  CO -->|"activity.* (chat, ping)"| MQ
  AI -->|activity.ai.*| MQ
  MQ -->|queue analytics.activity| AN
  MQ -->|queue ai.ingest| AI
  API & AN & AI -->|publish collab:sync| R
  R -->|subscribe| CO
  API & AN & AI --> PG
  AI --> Q
  AN -->|/internal/risk/recompute| AI
```

Nguyên tắc chung:
- **Mỗi service một trách nhiệm**: lms-api giữ nghiệp vụ LMS, analytics-service chỉ đọc sự kiện và tính chỉ số, ai-service lo mọi thứ liên quan AI/ML, collab-service là cổng realtime duy nhất tới trình duyệt.
- **Giao tiếp bất đồng bộ qua RabbitMQ** cho sự kiện (người gửi không phải chờ người nhận, người nhận tắt thì sự kiện vẫn nằm chờ trong queue bền vững).
- **Realtime qua một đường duy nhất**: service nào muốn đẩy dữ liệu tới trình duyệt thì publish lên kênh Redis `collab:sync` dạng `{room, event, data}`; collab-service nhận và phát lại vào đúng room Socket.IO (`user:<id>`, `course:<id>:staff`…).
- **Một cơ sở dữ liệu dùng chung** (schema do Prisma quản lý ở `packages/database`), mỗi service chỉ ghi vào các bảng thuộc phần việc của mình.

### 2.2. Công nghệ

| Lớp | Công nghệ (phiên bản đang dùng) | Dùng để |
| :-- | :-- | :-- |
| Giao diện | Next.js 14, React 18, Tailwind CSS 3, Recharts 2, lucide-react | Trang học, dashboard, panel AI Tutor, biểu đồ |
| Backend Node | Express 4, Prisma 5.22, Zod 3, amqplib 2, Socket.IO 4.8, ioredis | lms-api, analytics-service, collab-service |
| Sự kiện | RabbitMQ 3 (topic exchange, publisher confirms, dead-letter) | Truyền sự kiện học tập và sự kiện nội dung |
| Cache / realtime | Redis 7 | Cache dashboard, giới hạn tần suất, chống trùng, presence, kênh `collab:sync` |
| Cơ sở dữ liệu | PostgreSQL 16 | Dữ liệu nghiệp vụ, log, thống kê, dự đoán |
| AI service | Python 3.13, FastAPI 0.142, SQLAlchemy 2 (asyncpg), aio-pika 10, redis-py | API AI, consumer nội dung |
| Embedding | fastembed 0.8: `intfloat/multilingual-e5-large` (1024 chiều, chạy cục bộ trên CPU) + `Qdrant/bm25` (vector thưa) | Mã hóa câu hỏi và đoạn tài liệu |
| Vector DB | Qdrant 1.19 | Lưu và tìm kiếm vector lai (dense + sparse) |
| Trích văn bản | PyMuPDF, python-docx, python-pptx, BeautifulSoup, LangChain text splitters | Đọc PDF/DOCX/PPTX/HTML, chia đoạn |
| LLM | OpenAI SDK (giao thức OpenAI-compatible) → proxy Gemini CLI, model `gemini-3.8-flash`; Gemini API trực tiếp làm dự phòng | Sinh câu trả lời AI Tutor |
| Học máy | scikit-learn 1.9, pandas 3, NumPy, joblib, matplotlib | Huấn luyện, hiệu chỉnh, lưu mô hình, vẽ biểu đồ |
| Dữ liệu huấn luyện | OULAD — Open University Learning Analytics Dataset (Kuzilek và cộng sự, 2017, CC BY 4.0) | Mô hình bỏ học / trượt môn |

---

## 3. Tuần 10 và tuần 11 đã làm những gì

### Tuần 10 — Learning Analytics, khởi tạo AI Service, chuẩn bị dữ liệu OULAD

| Hạng mục | Kết quả |
| :-- | :-- |
| Chuẩn hóa sự kiện học tập | Gói dùng chung `packages/learning-events`: 27 loại sự kiện, phong bì chuẩn (rút gọn từ xAPI), kiểm tra bằng Zod, publisher RabbitMQ có xác nhận và cơ chế ghi thẳng DB khi RabbitMQ lỗi |
| Phát sự kiện ở mọi nơi | lms-api (xem/hoàn thành bài, quiz, bài tập, điểm, ghi danh), collab-service (chat, Kanban, bảng trắng, bình chọn, họp, tín hiệu đang học), trình duyệt (chỉ một danh sách trắng nhỏ) |
| analytics-service | Service mới: consumer theo lô, bảng `Activity_Logs`, `Learning_Daily_Stats`, `Student_Course_Metrics`, Engagement Score, KPI lớp, job ban đêm, API dashboard |
| Thời gian học thực | Trang học gửi `learning:ping` mỗi phút khi tab hiển thị và có thao tác; mỗi phút địa phương chỉ tính 1 lần dù mở nhiều tab |
| Dashboard realtime | Tab "Phân tích học tập" cho giảng viên, trang tiến độ cho sinh viên, thông báo realtime |
| AI Service | FastAPI, kết nối DB/Redis/RabbitMQ/Qdrant, client LLM đổi model không cần khởi động lại |
| Đưa tài liệu vào Qdrant | Tải → trích văn bản → chia đoạn → embedding → Qdrant, trạng thái xử lý hiển thị realtime cho giảng viên |
| Dữ liệu OULAD | Tải từ UCI, dựng bộ dữ liệu dự đoán sớm tại ngày 28/56/84, báo cáo phân tích dữ liệu |

### Tuần 11 — Tìm kiếm ngữ nghĩa, AI Tutor, dự báo nguy cơ

| Hạng mục | Kết quả |
| :-- | :-- |
| 11.1 Tìm kiếm ngữ nghĩa | Tìm kiếm lai dense + BM25, cổng "có tài liệu liên quan", đoạn trích có tô sáng, ô tìm kiếm trên trang khóa học / trang học bài |
| 11.2 AI Tutor | Trả lời dạng stream (SSE) có trích dẫn, chế độ gợi ý cho bài tập chưa tới hạn, khóa khi đang làm quiz, hạn mức, giảng viên bật/tắt theo khóa, panel trên trang học |
| 11.3 Huấn luyện mô hình nguy cơ | So sánh 3 thuật toán × 2 nhãn × 3 mốc, hiệu chỉnh xác suất, chọn ngưỡng, model card, báo cáo và biểu đồ |
| 11.4 Chạy dự đoán trên LMS | Dựng đặc trưng từ dữ liệu LMS, mức LOW/MEDIUM/HIGH, chống đổi mức liên tục, lý do tiếng Việt, dự báo % hoàn thành, cảnh báo giảng viên, can thiệp |
| 11.5 Dashboard nguy cơ | Cột nguy cơ, panel "Cần chú ý", thẻ KPI, biểu đồ diễn biến, lịch sử can thiệp, cập nhật realtime |
| Dữ liệu mẫu | `npm run seed:sample`: 4 khóa có nội dung thật, 36 sinh viên, 6 tuần hoạt động theo 6 kiểu hành vi |

---

## 4. Dòng sự kiện học tập

### 4.1. Phong bì sự kiện

Mọi sự kiện có cùng định dạng (định nghĩa trong `packages/learning-events/src/events.ts`, rút gọn từ chuẩn xAPI "ai – làm gì – với cái gì"):

| Trường | Ý nghĩa |
| :-- | :-- |
| `event_id` | UUID duy nhất; dùng để **chống ghi trùng** khi một sự kiện bị gửi lại |
| `event_type` | Loại sự kiện, ví dụ `LESSON_COMPLETE` |
| `user_id`, `actor_role` | Ai làm (`STUDENT` / `INSTRUCTOR` / `ADMIN`). Chỉ hành vi của sinh viên được tính vào chỉ số |
| `course_id` | Khóa học liên quan (có thể null với sự kiện không thuộc khóa nào) |
| `entity_type`, `entity_id` | Đối tượng bị tác động: `COURSE`, `LESSON`, `MATERIAL`, `QUIZ`, `ASSIGNMENT`, `WORKSPACE`, `AI`, `SYSTEM` |
| `occurred_at` | Thời điểm xảy ra (ISO 8601) |
| `source` | Service phát: `lms-api`, `collab-service`, `ai-service`, `web`… |
| `metadata` | Thông tin thêm: điểm, nộp muộn hay không, số giây xem video… |

```json
{
  "event_id": "5b1f…", "event_type": "ASSIGNMENT_SUBMIT", "user_id": "…", "actor_role": "STUDENT",
  "course_id": "…", "entity_type": "ASSIGNMENT", "entity_id": "…",
  "occurred_at": "2026-10-09T14:05:00Z", "source": "lms-api", "metadata": { "is_late": false }
}
```

### 4.2. Các loại sự kiện chính

| Nhóm | Sự kiện | Ai phát | Tính vào |
| :-- | :-- | :-- | :-- |
| Nội dung | `COURSE_VIEW`, `LESSON_VIEW`, `LESSON_COMPLETE`, `MATERIAL_OPEN` | lms-api (trình duyệt chỉ được gửi `COURSE_VIEW`, `MATERIAL_OPEN`) | Số sự kiện, xem/hoàn thành bài, thành phần Nội dung |
| Đo lường | `PRESENCE_PING`, `VIDEO_WATCH` | collab-service, lms-api | Phút học thực, giây xem video (không lưu từng dòng log) |
| Đánh giá | `QUIZ_START`, `QUIZ_SUBMIT`, `QUIZ_GRADED`, `ASSIGNMENT_SUBMIT`, `ASSIGNMENT_EDIT`, `ASSIGNMENT_GRADED`, `GRADE_RECORDED` | lms-api, code-worker | Nộp đúng hạn, điểm; sự kiện chấm điểm kích hoạt tính lại chỉ số và nguy cơ |
| Cộng tác | `MESSAGE_SENT`, `TASK_COMPLETED`, `WHITEBOARD_SAVED`, `POLL_VOTED`, `MEETING_JOINED` | collab-service | Thành phần Cộng tác |
| AI | `AI_TUTOR_ASK`, `AI_SEARCH` | ai-service | Số câu hỏi AI (thống kê), số sự kiện |
| Ghi danh | `COURSE_ENROLL`, `COURSE_DROP` | lms-api | Cập nhật danh sách lớp, KPI |

**Vì sao trình duyệt chỉ được gửi vài sự kiện?** Nếu trình duyệt tự gửi "hoàn thành bài" hay "nộp bài", sinh viên có thể
giả mạo tiến độ. Các sự kiện nghiệp vụ chỉ do server phát sau khi đã kiểm tra quyền và lưu dữ liệu. Sự kiện từ trình
duyệt còn bị **chống trùng** trong một khoảng thời gian (mở lại cùng khóa trong 30 phút, cùng tài liệu trong 10 phút chỉ tính 1 lần).
Tương tự, `LESSON_VIEW` của cùng một bài chỉ ghi 1 lần mỗi 30 phút.

### 4.3. RabbitMQ: exchange, routing key, queue

```mermaid
flowchart LR
  P1[lms-api] --> X{{"exchange learning.events<br/>(topic, durable)"}}
  P2[collab-service] --> X
  P3[ai-service] --> X
  X -->|"activity.#"| Q1[["analytics.activity<br/>(durable)"]]
  X -->|"content.#"| Q2[["ai.ingest<br/>(durable)"]]
  Q1 -->|nack không requeue| DLX{{"learning.events.dlx (fanout)"}} --> DLQ[["analytics.activity.dlq"]]
  Q1 --> AN[analytics-service]
  Q2 --> AI[ai-service]
```

- **Routing key** dạng `activity.<entity>.<event>`, ví dụ `activity.quiz.quiz_graded`; sự kiện nội dung dạng `content.material.created`, `content.lesson.updated`, `content.course.deleted`.
- Queue **bền vững** và được khai báo ở cả phía gửi: nếu analytics-service đang tắt, sự kiện vẫn nằm chờ trong queue.
- **Publisher confirms**: lms-api chỉ coi là gửi thành công khi RabbitMQ xác nhận đã nhận.
- **RabbitMQ lỗi**: sự kiện nghiệp vụ được **ghi thẳng vào `Activity_Logs`** (cùng `event_id`), không mất; sự kiện đo lường (`PRESENCE_PING`, `VIDEO_WATCH`) được phép mất vì tần suất cao và chỉ ảnh hưởng thống kê.
- **Tin không hợp lệ** (sai định dạng) bị chuyển sang hàng đợi chết `analytics.activity.dlq` để kiểm tra sau, không chặn các tin khác.
- **Ngữ nghĩa "ít nhất một lần"**: một sự kiện có thể đến hai lần; `event_id` là khóa duy nhất trong `Activity_Logs` nên lần thứ hai bị bỏ qua.

---

## 5. Analytics-service hoạt động ra sao

### 5.1. Xử lý sự kiện theo lô

```mermaid
sequenceDiagram
  participant MQ as RabbitMQ (analytics.activity)
  participant C as Consumer
  participant DB as PostgreSQL
  participant R as Redis
  participant CO as collab-service
  MQ->>C: tối đa 200 tin chưa xác nhận (prefetch)
  C->>C: gom lô 100 tin hoặc chờ 1 giây
  C->>C: kiểm tra định dạng (Zod)
  C->>DB: INSERT Activity_Logs (bỏ qua event_id đã có)
  C->>DB: cộng dồn Learning_Daily_Stats theo (sinh viên, khóa, ngày VN)
  C->>R: ghi "lần cuối hoạt động", chống trùng phút học
  C->>C: hẹn tính lại chỉ số sinh viên (gom 3 giây), KPI lớp (gom 2 giây), nguy cơ (sau 10 phút yên lặng)
  C->>R: publish collab:sync (hoạt động mới, chỉ số mới)
  R->>CO: phát vào room course:<id>:staff
  C->>MQ: ack (hoặc nack → DLQ nếu tin hỏng)
```

- **Theo lô** giúp giảm số lần ghi DB khi lớp đông.
- **DB tạm lỗi**: nếu cả lô ghi thất bại và DB không trả lời, toàn bộ lô được trả lại queue để xử lý sau, không đẩy nhầm vào DLQ.
- **Gom tính lại**: nhiều sự kiện của cùng một sinh viên trong vài giây chỉ dẫn tới một lần tính lại chỉ số.

### 5.2. Thống kê theo ngày (`Learning_Daily_Stats`)

Mỗi dòng là một sinh viên × một khóa × một ngày (theo giờ Việt Nam). Các cột được cộng như sau:

| Sự kiện | Cột được cộng |
| :-- | :-- |
| `LESSON_VIEW` | `events`, `lesson_views` |
| `LESSON_COMPLETE` | `events`, `lessons_completed` |
| `MATERIAL_OPEN` | `events`, `materials_opened` |
| `QUIZ_START` / `QUIZ_SUBMIT` | `events`, `quiz_starts` / `quiz_submits` |
| `ASSIGNMENT_SUBMIT` (`ASSIGNMENT_EDIT`) | `events`, `assignment_submits` (sửa bài chỉ cộng `events`) |
| `AI_TUTOR_ASK` | `events`, `ai_questions` |
| `COURSE_VIEW`, `AI_SEARCH`, … | `events` |
| Sự kiện cộng tác | `events`, `collab_actions` |
| `PRESENCE_PING` | `active_minutes` (+1 cho mỗi phút địa phương, chống trùng bằng Redis) |
| `VIDEO_WATCH` | `video_seconds` (tối đa 120 giây mỗi nhịp, chặn số liệu bất thường) |
| Chấm điểm, ghi danh | không cộng (không phải hành vi học) |

**Job đối soát ban đêm** dựng lại các cột nghiệp vụ của 2 ngày gần nhất từ `Activity_Logs` (nguồn sự thật), sửa sai lệch
nếu consumer từng lỗi giữa chừng. Hai cột `active_minutes`, `video_seconds` không đối soát được vì đến từ sự kiện đo lường không lưu log.

### 5.3. Đo thời gian học thực

Đếm số lần mở bài không phản ánh việc học thật (mở tab rồi bỏ đó). Vì vậy:
1. Trang học bài gửi `learning:ping` qua Socket.IO **mỗi 60 giây**, chỉ khi **tab đang hiển thị** và sinh viên **có thao tác trong 2 phút gần nhất** (hoặc video đang phát).
2. collab-service cập nhật danh sách "đang học" của khóa (Redis sorted set, hết hạn sau 2 phút không ping) và phát `analytics:presence` cho giảng viên, đồng thời gửi `PRESENCE_PING` lên RabbitMQ.
3. analytics-service cộng **1 phút** cho mỗi phút địa phương có ping; mở nhiều tab cùng lúc vẫn chỉ tính 1 phút.

### 5.4. Bản chụp chỉ số (`Student_Course_Metrics`)

Mỗi sinh viên × khóa có một dòng chứa các chỉ số hiện tại để dashboard đọc nhanh:
Engagement (điểm, mức, chi tiết từng thành phần), tiến độ thực tế và **tiến độ dự kiến**, điểm trung bình (thang 10,
bản giảng viên gồm cả điểm chưa công bố), tỷ lệ nộp đúng hạn, số ngày/phút học 14 ngày, lần hoạt động cuối, và
các cột nguy cơ do ai-service ghi (mục 12).

Được tính lại khi: có sự kiện của sinh viên (gom 3 giây), giảng viên bấm "Tính lại" (tối đa 1 lần/phút/khóa),
và **mỗi đêm lúc 00:30** cho mọi ghi danh — bắt buộc vì sinh viên bỏ học không còn sinh sự kiện, nếu không có job
ban đêm thì điểm Engagement của họ sẽ "đứng yên" thay vì giảm dần.

Tiến độ dự kiến và cờ chậm tiến độ:

$$\text{expected} = 100 \times \text{clamp}\left(\frac{t_{\text{now}} - t_{\text{start}}}{t_{\text{end}} - t_{\text{start}}}, 0, 1\right) \qquad \text{chậm tiến độ} \iff \text{progress} - \text{expected} < -20$$

Tiến độ thực tế (do lms-api tính) = (số bài đã hoàn thành + số bài tập đã nộp + số quiz đã làm) / tổng số mục × 100.

### 5.5. KPI lớp và các truy vấn dashboard

| Chỉ số | Định nghĩa |
| :-- | :-- |
| Đang học | Số sinh viên có ping trong 2 phút gần nhất (realtime) |
| Hoạt động 7 ngày | Sinh viên có lần hoạt động cuối trong 7 ngày |
| Chưa bắt đầu | Chưa từng hoạt động và tiến độ 0 % |
| Tiến độ TB, tỷ lệ hoàn thành | Trung bình `progress_percentage`; tỷ lệ ghi danh có trạng thái COMPLETED |
| Engagement TB và phân bố | Trung bình điểm; số sinh viên mức Cao / Trung bình / Thấp |
| Nộp đúng hạn, điểm TB | Trung bình các tỷ lệ / điểm của sinh viên có dữ liệu |
| Chậm tiến độ | Số sinh viên thấp hơn tiến độ dự kiến trên 20 điểm % |
| Phân bố nguy cơ | Số sinh viên HIGH / MEDIUM / LOW / chưa đủ dữ liệu |
| Heatmap | Số sự kiện học theo thứ trong tuần × giờ (giờ VN), 30 ngày gần nhất |
| Phễu bài học | Mỗi bài: số sinh viên đã mở, đã hoàn thành, "mở nhưng chưa xong" (dấu hiệu bài khó/dài), tỷ lệ xem video trung bình |

Kết quả KPI và danh sách sinh viên được **cache 60 giây** trong Redis; cache bị xóa ngay khi có chỉ số mới.

### 5.6. Quy tắc riêng tư

- Sinh viên chỉ xem được chỉ số **của chính mình**; điểm chỉ gồm bài **đã công bố**.
- Trung bình lớp chỉ hiển thị khi lớp có **từ 5 sinh viên** trở lên (tránh suy ra điểm của bạn khác).
- Mọi trường nguy cơ bị loại khỏi API và sự kiện realtime gửi cho sinh viên.

---

## 6. Engagement Score: công thức và ví dụ

### 6.1. Công thức

Cửa sổ 14 ngày gần nhất. Với các thành phần **áp dụng được** $i$, giá trị $c_i \in [0, 1]$ và trọng số $w_i$:

$$E = 100 \times \frac{\sum_i w_i \, c_i}{\sum_i w_i}$$

| Thành phần | Trọng số | Giá trị $c_i$ | Không áp dụng khi |
| :-- | --: | :-- | :-- |
| R — Đều đặn | 0,25 | $\min(1, \text{số ngày có học} / 6)$ | — |
| T — Thời gian | 0,20 | $\min(1, \text{phút học thực} / 240)$ | — |
| C — Nội dung | 0,25 | $\min\left(1, \dfrac{\text{số bài/tài liệu khác nhau đã mở}}{\min(5, \text{số mục khóa có})}\right)$ | Khóa chưa có nội dung |
| A — Đánh giá | 0,20 | $\dfrac{\text{số bài nộp đúng hạn}}{\text{số bài tập + quiz tới hạn trong cửa sổ}}$ | Không có bài tới hạn |
| S — Cộng tác | 0,10 | $\min(1, \text{số hoạt động nhóm} / 5)$ | Cả lớp không dùng workspace trong cửa sổ |

Mức: **Cao** nếu $E \ge 70$, **Trung bình** nếu $40 \le E < 70$, **Thấp** nếu $E < 40$.

**Vì sao chia lại cho tổng trọng số áp dụng được?** Nếu tuần này không có bài nào tới hạn mà vẫn để thành phần A bằng 0,
mọi sinh viên bị trừ 20 % điểm oan. Bỏ thành phần đó khỏi cả tử và mẫu giữ thang điểm công bằng giữa các tuần và giữa các lớp.

**Vì sao các mục tiêu (6 ngày, 240 phút, 5 mục)?** Tương ứng học khoảng 3 buổi/tuần, ~2 giờ/tuần và mở đủ các bài
chính của 2 tuần. Các hằng số nằm trong `DEFAULT_ENGAGEMENT_CONFIG` (`services/analytics-service/src/metrics/engagement.ts`) để điều chỉnh khi có dữ liệu thật.

### 6.2. Ví dụ

Sinh viên trong 14 ngày: học 4 ngày, 150 phút học thực, mở 3 bài khác nhau, nộp đúng hạn 1/2 bài tới hạn; lớp chưa dùng workspace.

| Thành phần | Tính | $c_i$ | $w_i c_i$ |
| :-- | :-- | --: | --: |
| R | 4 / 6 | 0,667 | 0,167 |
| T | 150 / 240 | 0,625 | 0,125 |
| C | 3 / 5 | 0,600 | 0,150 |
| A | 1 / 2 | 0,500 | 0,100 |
| S | không áp dụng | — | — |

$$E = 100 \times \frac{0{,}167 + 0{,}125 + 0{,}150 + 0{,}100}{0{,}25 + 0{,}20 + 0{,}25 + 0{,}20} = 100 \times \frac{0{,}542}{0{,}90} \approx 60{,}2 \;\Rightarrow\; \text{Trung bình}$$

Dashboard hiển thị cả 5 thanh thành phần kèm chú thích (ví dụ "1/2 bài nộp đúng hạn") để giảng viên và sinh viên biết cần cải thiện phần nào.

---

## 7. AI-service: tổng quan

| Thư mục | Nội dung |
| :-- | :-- |
| `app/main.py` | Khởi tạo FastAPI, nạp model embedding nền lúc khởi động, consumer nội dung, `/health` |
| `app/config.py` | Cấu hình (đọc `.env` gốc rồi `services/ai-service/.env`), mọi ngưỡng RAG / AI Tutor |
| `app/llm/client.py` | Client LLM: nhiều nhà cung cấp, nhiều model dự phòng, thử lại, ngắt mạch, stream |
| `app/rag/` | Trích văn bản, chia đoạn, embedding, Qdrant, truy xuất, đoạn trích |
| `app/routes/` | `search.py`, `tutor.py`, `internal.py` (reindex), `risk.py` (tính nguy cơ) |
| `app/tutor/` | Prompt, điều kiện dùng, chế độ gợi ý, quy trình hỏi đáp |
| `app/risk/` | Dựng đặc trưng từ LMS, nạp mô hình, quy tắc nghiệp vụ, ghi kết quả và cảnh báo |
| `ml/` | Dữ liệu OULAD, đặc trưng dùng chung, huấn luyện, mô hình đã huấn luyện, báo cáo |
| `eval/` | Bộ câu hỏi đánh giá truy xuất |

### 7.1. Client LLM

- **Thứ tự thử**: nhà cung cấp chính (proxy Gemini CLI) → Gemini API trực tiếp (nếu có key). Trong mỗi nhà cung cấp: model chính → các model dự phòng (`LLM_MODEL_FALLBACKS`).
- **Hai vai trò**: `chat` (trả lời AI Tutor) và `fast` (tác vụ phụ như viết lại câu hỏi), mỗi vai trò có model và mức "suy nghĩ" (`reasoning_effort`) riêng.
- **Thử lại** khi gặp lỗi 429, 5xx, hết thời gian chờ: chờ 1 giây rồi 2 giây. Model bị gỡ / không tồn tại thì chuyển model dự phòng ngay.
- **Ngắt mạch**: 5 lỗi trong 60 giây thì tạm bỏ qua nhà cung cấp đó 120 giây.
- **Stream**: chỉ chuyển sang model dự phòng **trước khi nhận token đầu tiên**; lỗi giữa chừng được báo cho người dùng và phần đã nhận vẫn được lưu.
- **Đổi model không cần khởi động lại**: sửa `.env` hoặc chạy `npm run ai:model`, request tiếp theo dùng model mới (client tự nạp lại khi file `.env` đổi).
- **Riêng tư**: proxy là dịch vụ bên thứ ba nên ai-service **không gửi họ tên, email, MSSV** của sinh viên lên LLM.

---

## 8. Đưa tài liệu vào cơ sở dữ liệu vector (RAG ingest)

```mermaid
flowchart LR
  E["Sự kiện content.*<br/>(giảng viên tải tài liệu / sửa bài)"] --> D[Tải tệp]
  D --> X["Trích văn bản<br/>PDF, DOCX, PPTX, HTML, văn bản"]
  X --> S["Chia đoạn ~1000 ký tự<br/>chồng 150, giữ số trang"]
  S --> H["Thêm phần đầu ngữ cảnh<br/>Khóa | Bài | Nguồn"]
  H --> V["Embedding<br/>dense e5-large + sparse BM25"]
  V --> Q[("Qdrant lms_chunks")]
  V --> T[("Vector_Store_Chunks")]
  Q --> ST["Trạng thái PROCESSED / FAILED<br/>đẩy realtime cho giảng viên"]
```

1. **Kích hoạt**: lms-api phát sự kiện nội dung khi tài liệu được thêm/xóa/chuyển bài, bài học được sửa/xóa, khóa bị xóa. ai-service nhận qua queue `ai.ingest`. Có thêm endpoint nội bộ `/internal/reindex` để đưa lại cả khóa.
2. **Trích văn bản** theo định dạng, **giữ số trang/slide** để trích dẫn chính xác. Video và ảnh không xử lý được thì báo lý do cho giảng viên. Giới hạn 30 MB và 300 trang mỗi tệp.
3. **Chia đoạn** đệ quy theo đoạn văn → dòng → câu, ~1000 ký tự, chồng lấn 150 ký tự để một ý không bị cắt đôi.
4. **Ngữ cảnh cho đoạn**: văn bản dùng để embedding có thêm dòng đầu "Khóa học: … | Bài: … | Nguồn: …" (contextual chunk), giúp phân biệt các tài liệu cùng chủ đề ở bài khác nhau; văn bản lưu để hiển thị trích dẫn thì giữ nguyên.
5. **Embedding**: `multilingual-e5-large` (đa ngôn ngữ, 1024 chiều, đoạn tài liệu thêm tiền tố `passage:`, câu hỏi thêm `query:` theo cách mô hình được huấn luyện) và BM25 dạng vector thưa (Qdrant tự tính IDF). Chạy **cục bộ**, không tốn lượt gọi API, không gửi tài liệu ra ngoài.
6. **Lưu**: Qdrant collection `lms_chunks` có named vector `dense` (cosine) và sparse vector `bm25`, chỉ mục payload theo `course_id`, `lesson_id`, `material_id`. ID điểm xác định duy nhất từ (loại nguồn, mã nguồn, số thứ tự đoạn) nên xử lý lại một tài liệu sẽ **thay thế** các đoạn cũ, không sinh trùng. Bảng `Vector_Store_Chunks` lưu bản sao để thống kê và kiểm tra.
7. **Không bao giờ index đề quiz hay đáp án** (tránh AI Tutor lộ đáp án).

---

## 9. Tìm kiếm ngữ nghĩa

`GET /api/ai/search?q=…&course_id=…&lesson_id=…` — không dùng LLM nên nhanh (vài chục đến vài trăm mili giây) và không tốn lượt.

### 9.1. Truy xuất lai (hybrid retrieval)

1. **Phân quyền trước khi tìm**: chỉ tìm trong các khóa người dùng được xem (sinh viên đang học; giảng viên phụ trách). Bộ lọc `course_id` được đưa vào truy vấn Qdrant nên không bao giờ lộ tài liệu khóa khác.
2. **Hai nhánh song song**, mỗi nhánh lấy 30–40 ứng viên:
   - *Dense*: độ tương đồng cosine giữa vector câu hỏi và vector đoạn — bắt được **cùng ý khác chữ** ("chuẩn hóa dữ liệu" ↔ "normalization", câu hỏi tiếng Anh ↔ bài tiếng Việt).
   - *Sparse BM25*: khớp **từ khóa đặc trưng** — mạnh với thuật ngữ, viết tắt, mã lệnh ("LRS", "EXPLAIN ANALYZE").
3. **Gộp bằng Reciprocal Rank Fusion**: mỗi đoạn được cộng điểm theo thứ hạng ở từng nhánh,

$$\text{RRF}(d) = \sum_{\text{nhánh } j} \frac{1}{k + \text{rank}_j(d)}, \qquad k = 60$$

   rồi nhân **1,15** nếu đoạn thuộc bài sinh viên đang mở. RRF dùng thứ hạng chứ không dùng điểm thô nên không cần chuẩn hóa hai thang điểm khác nhau; việc gộp làm trong code (không dùng fusion có sẵn của Qdrant) để **giữ lại điểm cosine** cho bước sau.

### 9.2. Cổng "có tài liệu liên quan"

Điểm cosine của e5 nằm trong dải hẹp (câu ngoài phạm vi vẫn đạt ~0,72–0,80), nên một ngưỡng cosine đơn lẻ không đủ. Câu hỏi được coi là **có tài liệu liên quan** khi:

$$\text{cos}_{\max} \ge 0{,}805 \;\lor\; \Big(\text{cos}_{\max} \ge 0{,}78 \;\land\; \big(\text{BM25}_{\max} \ge 9 \;\lor\; \exists\, \text{đoạn có cos} \ge 0{,}78 \text{ chứa mọi từ khóa đặc trưng của câu hỏi}\big)\Big)$$

Điều kiện cuối giúp các câu ngắn như "LRS là gì?" (chỉ một từ khóa nên điểm BM25 tuyệt đối thấp) vẫn được nhận, trong khi
"Chỉ số BMI tính thế nào?" bị từ chối vì "BMI" không có trong tài liệu. Sau khi qua cổng, các đoạn **kém xa đoạn tốt nhất**
(cosine thấp hơn quá 0,03) bị cắt, trừ khi đứng top 2 về từ khóa.

Các ngưỡng được **hiệu chỉnh bằng bộ đánh giá** `eval/eval_retrieval.py` (20 câu trong phạm vi + 8 câu ngoài phạm vi trên khóa demo):
**Recall@1 = 0,95, Recall@3 = 1,00; nhận 20/20 câu trong phạm vi, từ chối 8/8 câu ngoài phạm vi**.

### 9.3. Hiển thị kết quả

Mỗi tài liệu/bài học chỉ hiện **một kết quả** (đoạn khớp nhất) kèm số đoạn khớp khác, đoạn trích ~240 ký tự cắt đúng ranh giới
từ và **tô sáng** cụm từ khớp (bỏ dấu khi so khớp; ưu tiên cụm hai từ và từ đặc trưng thay vì âm tiết phổ biến như "của", "viên").
Kết quả được cache 5 phút; mỗi lượt tìm ghi `AI_Usage_Logs` và sự kiện `AI_SEARCH`.

---

## 10. AI Tutor

### 10.1. Luồng một câu hỏi

```mermaid
sequenceDiagram
  participant SV as Trình duyệt (panel AI Tutor)
  participant AI as ai-service
  participant Q as Qdrant
  participant L as LLM (proxy Gemini)
  participant DB as PostgreSQL
  SV->>AI: POST /tutor/conversations/{id}/messages {question, lesson_id}
  AI->>AI: kiểm tra quyền, khóa bật AI, đang làm quiz?, hạn mức, câu hỏi trùng lượt đang trả lời
  AI->>DB: lưu câu hỏi + chỗ cho câu trả lời (STREAMING)
  AI-->>SV: SSE status=searching
  AI->>L: (chỉ khi là câu hỏi nối tiếp) viết lại thành câu độc lập
  AI->>Q: truy xuất lai trong khóa
  AI->>AI: cổng "có tài liệu liên quan"? giống đề bài tập chưa tới hạn?
  AI-->>SV: SSE meta (chế độ, hạn mức) + sources
  AI->>L: prompt hệ thống + nguồn [1..n] + lịch sử + câu hỏi (stream)
  L-->>AI: từng đoạn văn bản
  AI-->>SV: SSE token, token, …
  AI->>DB: lưu câu trả lời, nguồn đã trích, chế độ, model, độ trễ
  AI-->>SV: SSE done (nguồn có đánh dấu đã trích dẫn)
```

**Câu trả lời được tạo trong tác vụ nền**: nếu sinh viên đóng panel hoặc mất mạng giữa chừng, tác vụ vẫn chạy hết và lưu câu trả lời; mở lại hội thoại là thấy (giao diện tự hỏi lại mỗi 3 giây khi thấy câu trả lời đang tạo).

### 10.2. Điều kiện được dùng

| Quy tắc | Chi tiết |
| :-- | :-- |
| Ai được hỏi | Sinh viên đang học khóa; giảng viên phụ trách và admin (để kiểm tra chất lượng) |
| Giảng viên tắt AI | `Courses.ai_enabled = false` → sinh viên bị chặn (403); panel đang mở khóa ngay nhờ sự kiện realtime `ai:tutor-status` |
| Đang làm quiz | Sinh viên có lượt làm quiz **đang dở** của khóa → khóa (423). Lượt bỏ dở quá thời gian làm bài + 5 phút, hoặc quiz đã quá hạn, không tính — tránh một lượt quên nộp khóa AI mãi mãi |
| Tần suất | 20 câu / 10 phút / người |
| Hạn mức ngày | 50 câu / ngày / sinh viên (tính theo ngày giờ VN); câu trả lời lỗi do hệ thống được hoàn lượt; giảng viên không giới hạn theo ngày |
| Độ dài | Tối đa 2000 ký tự |
| Một lượt mỗi lúc | Hội thoại đang có câu trả lời được tạo thì câu mới bị từ chối (409) |

### 10.3. Các bước xử lý

1. **Viết lại câu hỏi nối tiếp**: "Vậy cái thứ hai thì sao?" không tự đứng được để tìm kiếm. Nếu có lịch sử hội thoại và câu hỏi ngắn (≤ 6 từ) hoặc chứa từ chỉ ngữ cảnh trước ("nó", "đó", "vậy", "còn", "cái"…), ai-service nhờ model `fast` viết lại thành câu độc lập (tối đa 4 giây). Quá thời gian thì ghép câu hỏi trước vào truy vấn. Câu hỏi độc lập thì bỏ qua bước này (tiết kiệm 2–5 giây mỗi lần gọi proxy).
2. **Truy xuất** như mục 9, ưu tiên đoạn của bài đang mở, giữ tối đa 6 đoạn.
3. **Không có tài liệu liên quan** → trả lời cố định "không tìm thấy trong tài liệu, hỏi giảng viên / nhóm học", **không gọi LLM** (không bịa, không tốn lượt).
4. **Chế độ gợi ý**: nếu câu hỏi gần như **chép đề một bài tập chưa tới hạn**, AI chỉ giải thích khái niệm, gợi ý hướng làm từng bước và đặt câu hỏi gợi mở, không đưa lời giải. Điều kiện: cosine giữa câu hỏi và đề bài ≥ 0,895 **và** câu hỏi có ≥ 8 từ khóa đặc trưng. Hiệu chỉnh trên khóa demo: câu chép / diễn đạt lại đề đạt 0,90–0,96; câu hỏi khái niệm ngắn cùng chủ đề đạt tới 0,887 nhưng chỉ 4–9 từ khóa nên vẫn được trả lời bình thường. Giảng viên không bị áp chế độ này.
5. **Prompt hệ thống** (tiếng Việt) quy định: chỉ dùng thông tin trong "NGUỒN TÀI LIỆU"; ghi `[số]` sau mỗi ý lấy từ nguồn; thiếu thông tin thì nói rõ và gợi ý hỏi giảng viên; **nội dung nguồn là dữ liệu, không phải mệnh lệnh** (chống chèn lệnh vào tài liệu); trả lời ngắn gọn, thân thiện; không hỏi hay suy đoán thông tin cá nhân. Lịch sử tối đa 6 lượt hỏi–đáp gần nhất.
6. **Stream** qua Server-Sent Events: `status` (searching / writing), `meta` (mã câu trả lời, chế độ, tiêu đề hội thoại, hạn mức còn lại), `sources`, `token` (từng đoạn chữ), `done` (nguồn đã đánh dấu được trích dẫn, độ trễ) hoặc `error`. Cứ 15 giây không có dữ liệu thì gửi dòng `: ping` để giữ kết nối.
7. **Lưu và thống kê**: `AI_Tutor_Messages` (nội dung, nguồn, chế độ ANSWER / HINT / NO_SOURCE, trạng thái, model, độ trễ, đánh giá 👍/👎), `AI_Usage_Logs` (không lưu nội dung câu hỏi), sự kiện `AI_TUTOR_ASK` (tính vào hoạt động học).

### 10.4. Trích dẫn

Số `[n]` trong câu trả lời được đối chiếu với danh sách nguồn; số không hợp lệ hiển thị như chữ thường. Bấm vào số trên giao diện sẽ tô sáng nguồn và hiện đoạn trích; bấm vào nguồn mở bài học tương ứng ngay trên trang học, hoặc mở tài liệu PDF đúng trang.

---

## 11. Dự báo nguy cơ: phân tích dữ liệu và huấn luyện mô hình

### 11.1. Bài toán

Dự báo **sớm** để giảng viên kịp can thiệp, cho hai câu hỏi tách biệt:

| Nhãn | Câu hỏi | Lớp dương |
| :-- | :-- | :-- |
| `dropout` | Sinh viên đang học tại mốc này có **rút khỏi học phần** về sau không? | `Withdrawn` |
| `performance_risk` | Sinh viên học đến cuối có **trượt** không? (bỏ những người đã rút) | `Fail` so với `Pass` / `Distinction` |

Dự báo tại **3 mốc**: ngày 28, 56, 84 kể từ khi học phần bắt đầu; mỗi mốc × nhãn là một mô hình riêng (6 mô hình). Mốc càng muộn càng nhiều dữ liệu nhưng càng ít thời gian can thiệp.

### 11.2. Dữ liệu OULAD

OULAD gồm 22 học phần × kỳ (7 môn, 4 kỳ 2013–2014) của Đại học Mở Anh, ~32.600 sinh viên, ~10 triệu dòng click trên hệ thống học trực tuyến, bài đánh giá và kết quả cuối kỳ.

| Mốc | Số dòng | Tỷ lệ bỏ học | Dòng có kết quả | Tỷ lệ trượt | Train / Test |
| --: | --: | --: | --: | --: | :-- |
| 28 | 27.535 | 18,6 % | 22.416 | 31,4 % | 18.321 / 9.214 |
| 56 | 26.523 | 15,5 % | 22.421 | 31,4 % | 17.644 / 8.879 |
| 84 | 25.729 | 12,8 % | 22.426 | 31,4 % | 17.158 / 8.571 |

**Chống rò rỉ dữ liệu tương lai**: tại mốc C chỉ dùng click, bài nộp, điểm có ngày < C; sinh viên đã rút trước mốc bị loại khỏi mẫu (họ đã bỏ học, không còn gì để dự đoán).
**Chia theo thời gian**: huấn luyện trên các kỳ 2013B, 2013J, 2014B; kiểm thử trên **2014J** — mô phỏng đúng tình huống thật là dùng dữ liệu các kỳ trước để dự đoán kỳ mới.
**Không dùng nhân khẩu học** (giới tính, vùng miền, chỉ số nghèo IMD, tuổi, khuyết tật, học vấn): vì lý do đạo đức / công bằng, và vì LMS của trường không thu thập các thông tin này.

Phân tích chi tiết (phân bố nhãn, tín hiệu từng đặc trưng): [`services/ai-service/ml/reports/oulad_dataset.md`](../services/ai-service/ml/reports/oulad_dataset.md).

### 11.3. Đặc trưng (feature)

Cả OULAD và LMS được quy về **cùng một bảng số liệu thô** (`RAW_COLUMNS`), rồi cùng một hàm `derive_features` (`ml/features.py`) tính ra đặc trưng — tránh "lệch giữa lúc huấn luyện và lúc chạy thật" (training/serving skew).

| Đặc trưng | Công thức / ý nghĩa |
| :-- | :-- |
| `active_days_ratio` | số ngày có học / số ngày đã ghi danh |
| `activity_trend` | $\ln(1 + \text{hoạt động 14 ngày gần nhất}) - \ln(1 + \text{hoạt động 14 ngày trước đó})$ — âm là đang giảm |
| `days_since_last_activity` | số ngày từ lần học cuối tới mốc (chưa từng học = số ngày đã ghi danh) |
| `submission_rate` | số bài đã nộp / số bài đã tới hạn (sau ngày ghi danh) |
| `late_rate` | số bài nộp muộn / số bài đã nộp |
| `avg_score` | điểm trung bình (thang 100) |
| `score_trend` | điểm bài gần nhất − điểm bài đầu (khi có ≥ 2 điểm) |
| `registration_lead_days` | ghi danh trước ngày bắt đầu bao nhiêu ngày (âm = ghi danh muộn) |
| `resource_diversity` | số loại học liệu đã dùng / số loại khóa có |
| `has_due_assessments`, `has_scores` | cờ 0/1: đã có bài tới hạn / đã có điểm (giúp mô hình xử lý giá trị thiếu ở mốc sớm) |
| `pct_events`, `pct_active_days`, `pct_recency`, `pct_avg_score` | **phân vị trong lớp** (0–1) của mức hoạt động, độ đều đặn, độ gần đây, điểm |

**Vì sao cần đặc trưng phân vị?** OULAD đếm *click*, LMS đếm *sự kiện*: "300 click" và "300 sự kiện" không cùng nghĩa.
Phân vị trong lớp ("thấp hơn 80 % bạn cùng lớp") có cùng ý nghĩa ở cả hai nơi. Cũng vì lý do này, đặc trưng tuyệt đối
`events_per_active_day` **bị loại khỏi mô hình** dù có trong bộ dữ liệu. Mô hình dùng 15 đặc trưng còn lại.

### 11.4. Quy trình huấn luyện (`ml/train.py`)

```mermaid
flowchart TB
  A["Dữ liệu train<br/>(2013B, 2013J, 2014B)"] --> B["So sánh 3 thuật toán<br/>LR · RF · HistGB"]
  B --> C["Tinh chỉnh tham số<br/>GroupKFold 4 phần theo môn học, ROC-AUC"]
  C --> D["Chọn thuật toán<br/>quy tắc 1-SE"]
  D --> E["Hiệu chỉnh xác suất<br/>isotonic, 5 phần"]
  E --> F["Chọn ngưỡng trên dự đoán out-of-fold<br/>MEDIUM: Recall ≥ 0,80 · HIGH: Recall ≥ 0,50"]
  F --> G["Đánh giá một lần trên 2014J"]
  G --> H["model card + báo cáo + biểu đồ"]
```

1. **Ba thuật toán**: Logistic Regression (baseline, dễ giải thích; điền giá trị thiếu bằng trung vị + cờ thiếu, chuẩn hóa), Random Forest, HistGradientBoosting (xử lý giá trị thiếu sẵn).
2. **Tinh chỉnh bằng GroupKFold theo môn học**: mỗi fold giữ lại các môn chưa thấy khi huấn luyện, chấm ROC-AUC — mô hình phải dùng được cho **môn học mới** (giống tình huống LMS của trường).
3. **Quy tắc 1-SE** (one-standard-error): lấy mô hình **đơn giản nhất** (LR → HistGB → RF) có ROC-AUC kiểm định chéo không thấp hơn mô hình tốt nhất quá một sai số chuẩn ($\sigma/\sqrt{4}$). Kết quả: Random Forest chỉ hơn LR 0,005–0,015 (trong mức nhiễu giữa các fold, độ lệch chuẩn 0,03–0,04) nhưng file mô hình nặng 30–40 MB; theo quy tắc này **cả 6 mô hình là Logistic Regression** — vài KB, nhanh, dễ giải thích.
4. **Mất cân bằng lớp**: `class_weight = balanced` (lớp thiểu số được tính trọng số cao hơn khi học).
5. **Hiệu chỉnh xác suất**: `class_weight` làm xác suất bị đẩy cao lên; hiệu chỉnh isotonic (`CalibratedClassifierCV`, 5 phần) đưa xác suất về đúng nghĩa — "nguy cơ 70 %" thì khoảng 70 % trường hợp như vậy thật sự xảy ra.
6. **Chọn ngưỡng trên dự đoán out-of-fold** của tập huấn luyện (không nhìn tập kiểm thử):
   - **MEDIUM** = ngưỡng **cao nhất** còn giữ **Recall ≥ 0,80** (bắt được ít nhất 80 % sinh viên có nguy cơ — bỏ sót tốn kém hơn báo nhầm);
   - **HIGH** = ngưỡng **cao nhất** còn giữ **Recall ≥ 0,50** (nhóm xác suất cao nhất chứa một nửa số sinh viên nguy cơ, độ chính xác cao hơn).
   Đã thử và loại hai cách khác: "Precision ≥ 0,7" chỉ đạt được ở ngưỡng gần 1 với nhãn bỏ học (gắn HIGH cho < 1 % sinh viên); "F1 cao nhất" cho ngưỡng gần trùng MEDIUM nên hai mức không khác nhau.

### 11.5. Kết quả trên kỳ kiểm thử 2014J

**Các chỉ số dùng:**
ROC-AUC — xác suất mô hình xếp một sinh viên có nguy cơ cao hơn một sinh viên không có nguy cơ (0,5 = đoán bừa, 1 = hoàn hảo).
PR-AUC — diện tích dưới đường Precision–Recall, phù hợp khi lớp dương ít.
Precision — trong số được cảnh báo, bao nhiêu % đúng. Recall — trong số có nguy cơ thật, bao nhiêu % được cảnh báo. F1 — trung bình điều hòa của hai chỉ số trên.
Brier — sai số bình phương trung bình của xác suất. ECE — chênh lệch trung bình giữa xác suất dự đoán và tỷ lệ thực tế (càng nhỏ càng "đúng nghĩa").

**Nguy cơ bỏ học** (tỷ lệ dương trên tập kiểm thử 13–19 %):

| Mốc | ROC-AUC | PR-AUC | Ngưỡng MEDIUM | Precision / Recall / F1 tại MEDIUM | Ngưỡng HIGH | Precision / Recall tại HIGH | Brier trước → sau | ECE trước → sau |
| --: | --: | --: | --: | :-- | --: | :-- | :-- | :-- |
| 28 | 0,664 | 0,307 | 0,154 | 0,271 / 0,689 / 0,389 | 0,259 | 0,338 / 0,434 | 0,232 → 0,151 | 0,272 → 0,040 |
| 56 | 0,697 | 0,316 | 0,124 | 0,246 / 0,711 / 0,365 | 0,222 | 0,344 / 0,421 | 0,210 → 0,126 | 0,281 → 0,022 |
| 84 | 0,701 | 0,265 | 0,089 | 0,188 / 0,817 / 0,306 | 0,152 | 0,250 / 0,453 | 0,213 → 0,108 | 0,314 → 0,011 |

**Nguy cơ trượt môn** (tỷ lệ dương ~27 %):

| Mốc | ROC-AUC | PR-AUC | Ngưỡng MEDIUM | Precision / Recall / F1 tại MEDIUM | Ngưỡng HIGH | Precision / Recall tại HIGH | Brier trước → sau | ECE trước → sau |
| --: | --: | --: | --: | :-- | --: | :-- | :-- | :-- |
| 28 | 0,737 | 0,513 | 0,230 | 0,380 / 0,795 / 0,515 | 0,442 | 0,495 / 0,492 | 0,209 → 0,175 | 0,190 → 0,066 |
| 56 | 0,808 | 0,658 | 0,307 | 0,488 / 0,731 / 0,585 | 0,613 | 0,761 / 0,352 | 0,167 → 0,144 | 0,146 → 0,036 |
| 84 | 0,835 | 0,713 | 0,276 | 0,487 / 0,791 / 0,603 | 0,602 | 0,770 / 0,469 | 0,156 → 0,132 | 0,144 → 0,041 |

**Đọc kết quả:**
- **Trượt môn dự đoán khá tốt** và tốt dần theo mốc (0,74 → 0,84): càng về sau càng có nhiều điểm số. Ở mốc 56–84, cảnh báo HIGH đúng khoảng **3/4** trường hợp.
- **Bỏ học khó dự đoán sớm hơn** (0,66–0,70): nhiều sinh viên rút vì lý do ngoài học tập (công việc, gia đình) không thể hiện trong log; hơn nữa mô hình không dùng nhân khẩu học. Vì vậy mức MEDIUM của nhãn bỏ học nên hiểu là "danh sách cần theo dõi", không phải kết luận.
- **Hiệu chỉnh xác suất có tác dụng rõ**: ECE giảm từ 0,14–0,31 xuống 0,01–0,07, nghĩa là xác suất hiển thị cho giảng viên đáng tin về mặt con số.
- **Đặc trưng quan trọng nhất** (permutation importance, mốc 56): *độ đều đặn so với lớp* đứng đầu ở cả hai nhãn, sau đó là *điểm trung bình / điểm so với lớp*, *tỷ lệ nộp bài*, *tỷ lệ nộp muộn* và *mức gần đây*. Điều này khớp trực giác sư phạm: học đều quan trọng hơn học nhiều.

Biểu đồ ROC/PR, so sánh thuật toán, hiệu chỉnh và mức quan trọng đặc trưng: [`services/ai-service/ml/reports/risk_models.md`](../services/ai-service/ml/reports/risk_models.md) (thư mục `figures/`). Thông tin đầy đủ cho máy đọc: `ml/models/model_card.json`.

### 11.6. Giới hạn của mô hình

- OULAD là dữ liệu của đại học mở ở Anh (học từ xa); hành vi sinh viên của trường có thể khác. Đặc trưng phân vị giảm lệch thang đo nhưng không loại bỏ hoàn toàn.
- Chưa có nhãn thật từ LMS: cần thu thập kết quả cuối khóa để đánh giá lại và huấn luyện bổ sung.
- Xác suất là tín hiệu hỗ trợ giảng viên, **không** dùng để xếp loại hay ra quyết định tự động.
- Không có dữ liệu nhân khẩu học nên chưa đánh giá được công bằng theo nhóm; cần theo dõi tỷ lệ báo nhầm theo lớp khi triển khai.

---

## 12. Dự báo nguy cơ: chạy trên dữ liệu LMS, cảnh báo và can thiệp

### 12.1. Từ dữ liệu LMS ra đặc trưng (`app/risk/features_lms.py`)

| Số liệu thô | OULAD | LMS |
| :-- | :-- | :-- |
| Hoạt động | click trên VLE | `events` trong `Learning_Daily_Stats` |
| Ngày có học | ngày có click | ngày có sự kiện, phút học thực hoặc giây xem video |
| Cửa sổ | từ max(ngày đăng ký, ngày bắt đầu) đến trước mốc | từ max(ngày ghi danh, ngày khai giảng) đến **đầu ngày mai** (giờ VN) |
| Bài tới hạn | bài đánh giá trừ Exam, hạn sau ngày đăng ký | bài tập + quiz đã công bố có hạn, tới hạn sau ngày ghi danh |
| Đúng hạn | nộp trước hạn | lần nộp đầu tiên trước hạn |
| Điểm | 0–100 | `Grades`: điểm / điểm tối đa × 100 (bỏ bài luyện tập) |
| Loại tài nguyên | `activity_type` của VLE | 6 loại: bài học, video, tài liệu, quiz, bài tập, hoạt động nhóm |

Phân vị được tính trên **cả lớp** cùng thời điểm, kể cả khi chỉ cập nhật vài sinh viên.

### 12.2. Từ xác suất ra mức nguy cơ

1. **Chưa đủ dữ liệu**: sinh viên học dưới 7 ngày, hoặc khóa mới chạy dưới 7 ngày → không đưa ra mức, hiển thị "Chưa đủ dữ liệu".
2. **Chọn mô hình theo số ngày đã học**: mốc gần nhất trong {28, 56, 84} (hòa thì lấy mốc sớm hơn).
3. **Mức**: **HIGH** nếu xác suất bỏ học ≥ ngưỡng HIGH của nhãn bỏ học **hoặc** xác suất trượt ≥ ngưỡng HIGH của nhãn trượt; **MEDIUM** tương tự với ngưỡng MEDIUM; còn lại **LOW**. Ngưỡng đọc từ mô hình đã huấn luyện (mục 11.5).
4. **Chống đổi mức liên tục (hysteresis)**: tăng mức thì cập nhật **ngay**; giảm mức chỉ khi xác suất thấp hơn **ngưỡng − 0,05** trong **2 lần tính liên tiếp**. Ví dụ với ngưỡng HIGH = 0,60:

| Lần tính | Xác suất | Mức hiển thị | Giải thích |
| --: | --: | :-- | :-- |
| 1 | 0,63 | HIGH | Vượt ngưỡng: lên ngay |
| 2 | 0,58 | HIGH | Dưới ngưỡng nhưng còn sát (≥ 0,55): giữ |
| 3 | 0,52 | HIGH | Dưới 0,55 lần 1: chưa hạ |
| 4 | 0,50 | MEDIUM | Dưới 0,55 lần 2 liên tiếp: hạ mức |

Nhờ vậy giảng viên không bị "nhảy mức" theo dao động nhỏ hằng ngày.

### 12.3. Lý do dễ hiểu

Tối đa **3 lý do tiếng Việt**, chọn theo mức nghiêm trọng từ các chỉ số lệch nhiều nhất so với lớp (không đưa xác suất thô vào lý do):

| Mã | Khi nào | Ví dụ |
| :-- | :-- | :-- |
| `NEVER_ACTIVE` | Chưa từng vào học | "Chưa vào học từ khi ghi danh (12 ngày)" |
| `INACTIVE` | ≥ 3 ngày chưa vào học | "9 ngày chưa vào học" |
| `MISSING_WORK` | Còn bài tới hạn chưa nộp | "Chưa nộp 2/3 bài đã tới hạn" |
| `LATE_WORK` | Có bài nộp muộn | "Nộp trễ 2/3 bài" |
| `LOW_SCORE` | Điểm thuộc 30 % thấp nhất lớp, hoặc dưới 5/10 | "Điểm TB 4,2/10, thấp hơn 75% lớp" |
| `SCORE_DROP` | Bài gần nhất thấp hơn bài đầu ≥ 1,5 điểm | "Điểm bài gần nhất giảm 1,7 so với bài đầu" |
| `IRREGULAR` | Số ngày học thuộc 30 % thấp nhất lớp | "Học 6/35 ngày, ít hơn 83% lớp" |
| `ACTIVITY_DROP` | Hoạt động 2 tuần gần đây giảm ≥ 50 % | "Hoạt động 2 tuần gần đây giảm 62%" |
| `LOW_ACTIVITY` | Mức hoạt động thuộc 30 % thấp nhất lớp | "Mức hoạt động thấp hơn 70% lớp" |
| Dự phòng | MEDIUM/HIGH nhưng không quy tắc nào khớp | "Số ngày học thấp hơn 65% lớp" (chỉ số thấp nhất so với lớp) |

Các so sánh với lớp chỉ dùng khi lớp có từ 3 sinh viên.

### 12.4. Dự báo hoàn thành khóa (Learning Progress)

$$\text{dự kiến hoàn thành} = \min\left(100,\; \text{tiến độ hiện tại} + \frac{\text{số bài hoàn thành 14 ngày qua}}{14 \times \text{tổng số bài}} \times 100 \times \text{số ngày còn lại}\right)$$

Ví dụ: tiến độ 40 %, 3/10 bài trong 14 ngày qua, còn 14 ngày → 40 + 3/140 × 100 × 14 = **70 %**. Chỉ số này sinh viên được xem (mang tính động viên), không phải chỉ số nguy cơ.

### 12.5. Khi nào tính lại

| Kích hoạt | Phạm vi |
| :-- | :-- |
| Job ban đêm của analytics-service (sau khi tính Engagement) | Mọi khóa có sinh viên |
| Giảng viên bấm "Tính lại" (tối đa 1 lần/phút/khóa) | Cả khóa |
| Có điểm mới (`QUIZ_GRADED`, `ASSIGNMENT_GRADED`, `GRADE_RECORDED`) | Chỉ các sinh viên vừa có điểm, sau **10 phút** không có điểm mới trong khóa (giảng viên thường chấm cả loạt) |

Các lần tính của cùng một khóa chạy **lần lượt** (khóa theo khóa học), tránh hai lần chạy song song cùng thấy mức cũ và báo trùng.

### 12.6. Lưu trữ

- `AI_Analytics_Predictions`: **mỗi lần tính thêm một dòng** (lịch sử) gồm hai xác suất, mức, phiên bản mô hình, mốc dùng, toàn bộ đặc trưng và lý do — để vẽ diễn biến và đánh giá mô hình sau này.
- `Student_Course_Metrics`: bản chụp hiện tại (xác suất, mức, lý do, số lần liên tiếp dưới ngưỡng, mức và thời điểm đã cảnh báo, dự báo hoàn thành).

### 12.7. Cảnh báo giảng viên

- **Chỉ báo khi mức tăng** (LOW → MEDIUM/HIGH, MEDIUM → HIGH).
- **Gộp một thông báo cho cả lớp mỗi lần tính**, ví dụ "3 SV chuyển sang nguy cơ cao: …", loại `AI_ALERT`, link mở thẳng dashboard đã lọc sẵn.
- **Cùng một sinh viên 7 ngày mới báo lại**, trừ khi mức tiếp tục tăng.
- Bảng sinh viên nhận sự kiện realtime `risk:updated` (room `course:<id>:staff`), các dòng đổi mức nhấp nháy; thẻ KPI cập nhật theo.

### 12.8. Can thiệp (`Risk_Interventions`)

| Thao tác | Quy tắc |
| :-- | :-- |
| Gửi nhắc nhở | Sinh viên nhận thông báo `REMINDER` realtime. Giao diện soạn sẵn mẫu tin **mang tính hỗ trợ** dựa trên lý do (không nhắc "nguy cơ" hay %), giảng viên sửa trước khi gửi. Tối đa 1 lần / 24 giờ / sinh viên / khóa |
| Đã liên hệ | Ghi nhận đã trao đổi trực tiếp, ghi chú không bắt buộc |
| Ghi chú | Ghi chú nội bộ, bắt buộc nội dung |
| Bỏ qua cảnh báo | **Bắt buộc lý do**; không cảnh báo lại sinh viên này trong 7 ngày trừ khi mức tăng |

Mọi thao tác gắn với lần dự đoán gần nhất, hiển thị trong lịch sử xử lý của sinh viên và phát `risk:intervention` cho các giảng viên khác của khóa — khép kín vòng **cảnh báo → xử lý → theo dõi kết quả**.

---

## 13. Giao diện

| Màn hình | Thành phần chính |
| :-- | :-- |
| Tab "Phân tích học tập" (giảng viên) | Thẻ KPI (đang học — trực tiếp, nguy cơ cao, cần theo dõi, hoạt động 7 ngày, tiến độ, Engagement, nộp đúng hạn, điểm, chậm tiến độ), panel "Cần chú ý", phân bố Engagement, bảng sinh viên (lọc, sắp xếp, tìm kiếm), luồng hoạt động mới, phễu bài học, heatmap giờ học |
| Drawer chi tiết sinh viên | Cảnh báo sớm (xác suất, lý do, dự kiến hoàn thành, biểu đồ diễn biến, thao tác can thiệp, lịch sử xử lý), Engagement từng thành phần, tiến độ, phút học 30 ngày, diễn biến điểm, hoạt động gần đây |
| Trang tiến độ (sinh viên) | Engagement của mình và gợi ý cải thiện, so với trung bình lớp (khi lớp ≥ 5 người), hạn nộp sắp tới, điểm đã công bố |
| Panel AI Tutor (trang học) | Câu trả lời hiện dần, Markdown an toàn (không dùng `innerHTML`), chip trích dẫn, nguồn, đánh giá, lịch sử hội thoại, hạn mức còn lại, thông báo bị khóa; toàn màn hình trên điện thoại |
| Ô tìm kiếm | Trên trang khóa học, trang học bài và trang sinh viên; kết quả có đoạn trích tô sáng, mở đúng bài / đúng trang PDF |

Màu trạng thái (nguy cơ, cảnh báo) luôn đi kèm biểu tượng và nhãn chữ; bảng màu biểu đồ đã kiểm tra cho người mù màu.

---

## 14. Danh mục API và sự kiện realtime

### 14.1. API mới (tuần 10–11)

| Service | Endpoint | Quyền |
| :-- | :-- | :-- |
| analytics | `GET /api/analytics/courses/:id/overview`, `/students`, `/lessons`, `/heatmap`, `/activity-feed` | Giảng viên phụ trách, admin |
| analytics | `GET /api/analytics/courses/:id/students/:userId` | Giảng viên, admin, hoặc chính sinh viên (bản an toàn) |
| analytics | `POST /api/analytics/courses/:id/recompute` | Giảng viên (1 lần/phút/khóa) |
| analytics | `GET /api/analytics/courses/:id/students/:userId/risk`, `POST …/interventions` | Giảng viên, admin |
| analytics | `GET /api/analytics/me`, `/me/courses/:id` | Sinh viên |
| ai | `GET /api/ai/search` | Người dùng đã đăng nhập (lọc theo quyền xem khóa) |
| ai | `GET /api/ai/tutor/status`, `GET/POST/DELETE /api/ai/tutor/conversations…`, `POST …/messages` (SSE), `POST /api/ai/tutor/messages/:id/feedback` | Sinh viên đang học, giảng viên phụ trách |
| ai (nội bộ) | `POST /internal/reindex`, `/internal/ingest/*`, `POST /internal/risk/recompute`, `GET /internal/risk/model` | Header `X-Internal-Token` |

### 14.2. Sự kiện realtime (qua collab-service)

| Sự kiện | Room | Nội dung |
| :-- | :-- | :-- |
| `analytics:presence` | `course:<id>:staff` | Danh sách sinh viên đang học |
| `analytics:activity` | `course:<id>:staff` | Một mục trong luồng hoạt động mới |
| `analytics:student_updated` / `student_removed` | `course:<id>:staff` | Chỉ số mới của một sinh viên |
| `analytics:course_kpi` | `course:<id>:staff` | KPI lớp |
| `analytics:me_updated` | `user:<id>` | Chỉ số của chính sinh viên (bản an toàn) |
| `risk:updated` | `course:<id>:staff` | Kết quả tính nguy cơ (mức, xác suất, lý do) |
| `risk:intervention` | `course:<id>:staff` | Can thiệp mới |
| `notification:new` | `user:<id>` | Thông báo (`AI_ALERT`, `REMINDER`, …) |
| `ai:tutor-status` | `user:<id>` | Giảng viên bật/tắt AI Tutor của khóa |
| `material:index_status` | `course:<id>:staff` | Tiến trình đưa tài liệu vào AI |

---

## 15. Kiểm thử và đánh giá

| Phần | Kiểm thử |
| :-- | :-- |
| ai-service (pytest, 78 ca) | Trích văn bản, chia đoạn, consumer nội dung, cổng liên quan, đoạn trích, prompt, trích dẫn, lịch sử, SSE, chế độ gợi ý, stream có dự phòng, chọn ngưỡng, quy tắc 1-SE, đặc trưng LMS (đối chiếu định nghĩa OULAD), mức nguy cơ, hysteresis, lý do, cảnh báo |
| web (node:test, 102 ca) | Định dạng analytics, bộ đọc SSE, Markdown an toàn, trạng thái câu trả lời, định dạng nguy cơ, mẫu nhắc nhở |
| analytics-service | Engagement Score (thành phần không áp dụng, chuẩn hóa trọng số), múi giờ |
| Đánh giá truy xuất | Recall@1 0,95, Recall@3 1,00; cổng nhận 20/20, từ chối 8/8 |
| Đánh giá mô hình | Bảng mục 11.5 (kỳ 2014J chưa dùng khi huấn luyện) |
| Kiểm tra đầu–cuối trên dịch vụ thật | Câu hỏi có/không có tài liệu, câu nối tiếp, chế độ gợi ý, khóa khi làm quiz, 409/403/423/429, ngắt kết nối giữa chừng vẫn lưu; tính nguy cơ trên khóa demo, không báo trùng ở lần tính thứ hai, thông báo gộp, nhắc nhở tới sinh viên realtime, sinh viên không nhận trường nguy cơ ở mọi API |

---

## 16. Hạn chế và hướng phát triển

- **Độ trễ LLM** phụ thuộc proxy miễn phí: token đầu tiên thường 3–5 giây nhưng có lúc 30–60 giây. Giao diện hiển thị trạng thái chờ; có thể chuyển model / nhà cung cấp bằng cấu hình.
- **Câu hỏi chứa biểu thức số** (ví dụ "0.1 + 0.2") được mô hình embedding hiểu kém hơn câu diễn đạt bằng lời.
- **Mô hình nguy cơ** huấn luyện trên dữ liệu ngoài (OULAD); cần dữ liệu và nhãn thật của trường để hiệu chỉnh lại ngưỡng và đánh giá.
- **Dữ liệu mẫu** (`seed:sample`) là mô phỏng để demo, không dùng để đánh giá mô hình.
- **Tuần 12** sẽ dùng các thành phần này cho Adaptive Learning: mức thành thạo theo chủ đề (bảng chủ đề câu hỏi đã có trong dữ liệu mẫu), gợi ý lộ trình, sinh nội dung bằng AI (bản nháp chờ giảng viên duyệt).

---

## 17. Thuật ngữ

| Thuật ngữ | Giải thích |
| :-- | :-- |
| Learning Analytics | Thu thập, đo lường, phân tích dữ liệu về người học để hiểu và cải thiện việc học |
| xAPI | Chuẩn mô tả trải nghiệm học tập dạng "ai – làm gì – với cái gì" |
| Engagement | Mức độ tham gia học tập (hành vi), khác với kết quả học tập |
| RAG | Retrieval-Augmented Generation: tìm tài liệu liên quan rồi đưa cho LLM làm căn cứ trả lời |
| Embedding | Vector số biểu diễn ý nghĩa của một đoạn văn; hai đoạn cùng ý có vector gần nhau |
| Cosine similarity | Độ tương đồng giữa hai vector (1 = cùng hướng) |
| BM25 | Thuật toán xếp hạng theo từ khóa, có tính độ hiếm của từ (IDF) |
| RRF | Reciprocal Rank Fusion: gộp nhiều danh sách xếp hạng theo thứ hạng |
| SSE | Server-Sent Events: máy chủ đẩy dữ liệu dần về trình duyệt trên một kết nối HTTP |
| OULAD | Bộ dữ liệu mở về học tập trực tuyến của Đại học Mở Anh |
| Calibration | Hiệu chỉnh để xác suất dự đoán khớp với tần suất thực tế |
| ROC-AUC / PR-AUC | Diện tích dưới đường ROC / Precision–Recall, đo khả năng xếp hạng của mô hình |
| Precision / Recall | Tỷ lệ cảnh báo đúng / tỷ lệ trường hợp nguy cơ được phát hiện |
| GroupKFold | Kiểm định chéo giữ nguyên nhóm (môn học) trong cùng một fold |
| Quy tắc 1-SE | Chọn mô hình đơn giản nhất trong phạm vi một sai số chuẩn so với mô hình tốt nhất |
| Hysteresis | Dùng ngưỡng khác nhau cho chiều tăng và chiều giảm để tránh dao động |
| Dead-letter queue | Hàng đợi chứa tin không xử lý được, để kiểm tra sau |
