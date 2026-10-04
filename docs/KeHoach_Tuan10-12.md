# KẾ HOẠCH CHI TIẾT TUẦN 10 – 11 – 12

**Đề tài:** AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace
**Phạm vi:** Tuần 10 (05/10 – 11/10/2026), Tuần 11 (12/10 – 18/10/2026), Tuần 12 (19/10 – 25/10/2026)
**Trạng thái:** Bản nháp để review, chưa code.

> Mức ưu tiên: **P0** là bắt buộc phải xong trong tuần, **P1** nên có, **P2** làm nếu còn thời gian.
> Khi bị trễ thì cắt P2 rồi tới P1, không cắt P0 (đúng với dòng 1 của bảng dự phòng: ưu tiên AI Tutor và dự đoán nguy cơ).

---

## 0. Tóm tắt

| Tuần | Kết quả chính khi kết thúc tuần |
| :-- | :-- |
| **10** | Mọi hành vi học tập đi qua **RabbitMQ** tới **analytics-service** mới. Dashboard của giảng viên **cập nhật realtime** (số SV đang học, tiến độ, Engagement Score, hoạt động mới nhất). Có dashboard cá nhân cho sinh viên. **ai-service** (FastAPI) chạy được, tự đưa tài liệu khóa học vào **Qdrant** khi giảng viên tải lên, trạng thái xử lý hiện realtime. Bộ OULAD đã có feature theo các mốc thời gian. |
| **11** | **AI Tutor (RAG)** trả lời theo kiểu streaming, kèm trích dẫn nguồn; không có trong tài liệu thì trả lời là không biết; bị khóa khi SV đang làm quiz. Có **Semantic Search** trên tài liệu. Có 2 mô hình **Dropout Risk** và **Performance Risk** huấn luyện trên OULAD, có model card và chạy trên dữ liệu LMS. Giảng viên nhận **cảnh báo realtime** và có quy trình can thiệp (nhắc nhở, đánh dấu đã liên hệ). |
| **12** | **Adaptive Engine** tính mức thành thạo theo chủ đề và đưa ra lộ trình gợi ý, cập nhật realtime sau mỗi lần chấm điểm. **Tóm tắt bài học** do AI tạo và phải được giảng viên duyệt. **Sinh câu hỏi quiz** bám theo ma trận đề (lưu dạng nháp). **Flashcard** ôn theo SM-2. Có **giao diện Trợ lý học tập AI** và thống kê sử dụng AI cho Admin. |

**Nguyên tắc xuyên suốt 3 tuần:**
1. **AI không tự công bố nội dung.** Tóm tắt, câu hỏi và flashcard do AI tạo đều ở trạng thái **nháp** cho tới khi giảng viên duyệt. Riêng bài luyện tập AI tạo cho sinh viên thì ghi rõ là không tính điểm.
2. **Không làm hỏng luồng LMS.** Khi RabbitMQ, ai-service hoặc proxy LLM bị lỗi thì học bài, làm quiz và nộp bài vẫn chạy bình thường. Luồng analytics và AI được phép xuống cấp nhưng phải báo rõ trạng thái cho người dùng.
3. **Realtime đi qua một đường duy nhất.** Mọi service publish vào kênh Redis `collab:sync` (đã có sẵn), sau đó collab-service phát tới room Socket.IO. Payload luôn mang **trạng thái mới đầy đủ** kèm `updated_at`. Khi client kết nối lại thì gọi API lấy lại dữ liệu.
4. **Bảo vệ dữ liệu sinh viên.** Không gửi họ tên, email hay MSSV lên LLM (proxy là dịch vụ công cộng của bên thứ ba). Sinh viên chỉ thấy dữ liệu của chính mình và số trung bình của lớp, và chỉ khi lớp có từ 5 SV trở lên.
5. **Giữ liêm chính học thuật** (nối tiếp tuần 9): AI Tutor bị khóa trong lúc SV đang làm quiz của khóa đó. Câu hỏi giống đề bài tập chưa tới hạn thì AI chỉ gợi ý hướng làm, không giải hộ.

---

## 1. Hiện trạng code (đã khảo sát)

| # | Hiện trạng | Ảnh hưởng tới tuần 10–12 |
| :-: | :-- | :-- |
| 1 | `Activity_Logs` được ghi trực tiếp ở 5 chỗ trong lms-api: `LESSON_VIEW`, `LESSON_COMPLETE`, `COURSE_ENROLL`, `ASSIGNMENT_SUBMIT/EDIT` và `QUIZ_SUBMIT` (ở route cũ `POST /quizzes/:id/submit`). | **Luồng quiz đang dùng (`/quizzes/attempts/:id/submit`, `attempts/start`) không ghi log.** Log ghi cả cho giảng viên. `LESSON_VIEW` ghi lại mỗi lần F5. `course_id` chỉ nằm trong JSON `metadata` nên truy vấn theo khóa rất chậm. |
| 2 | collab-service đã publish `activity.workspace` (MESSAGE_SENT, WHITEBOARD_SAVED...) vào exchange `learning.events` nhưng **chưa có service nào consume**. | Payload thiếu `course_id`, đang để `persistent: false`. Sẽ chuẩn hóa lại. |
| 3 | Thông báo do **lms-api** tạo **không realtime**: chỉ ghi vào DB, còn `NotificationBell` hỏi lại server mỗi 15 giây. Chỉ thông báo của collab-service là được push qua socket. | Sửa trong ngày đầu tuần 10 bằng bridge `collab:sync` (lms-api đã có sẵn trong `collab-provision.service.ts`). |
| 4 | Schema **đã có sẵn** các bảng AI: `AI_Analytics_Predictions`, `Adaptive_Learning_Paths`, `Flashcards` (đủ trường SM-2), `AI_Tutor_Conversations/Messages`, `Vector_Store_Chunks`, cùng các trường `Course_Materials.parsed_status`, `Lessons.summary`, `is_ai_generated` và `NotificationType.AI_ALERT`. | **Mở rộng** các bảng này, không tạo bảng trùng. |
| 5 | Tuần 8 đã có `Course_Question_Topics`, `Course_Learning_Outcomes`, `bloom_level`, `difficulty` cho câu hỏi, ma trận đề `Quiz_Blueprints` và schema `questionContractSchema` trong `packages/quiz-domain`. | Đây là nền để tính **mức thành thạo theo chủ đề** (tuần 12) và **sinh câu hỏi theo ma trận** (tuần 12). Câu hỏi AI sinh ra phải qua `questionContractSchema`. |
| 6 | Trình phát video gửi heartbeat 8 giây/lần tới `/lessons/:id/video-progress`. | Không lưu từng heartbeat vào `Activity_Logs` vì quá nhiều dòng. Chỉ cộng dồn số giây xem vào thống kê theo ngày. |
| 7 | Web chưa có thư viện biểu đồ và chưa có bộ render Markdown. | Thêm `recharts` (tuần 10), `react-markdown` và `remark-gfm` (tuần 11). |
| 8 | docker-compose đã có Postgres, Redis, RabbitMQ và Qdrant. Chưa có thư mục `analytics-service` và `ai-service`. | Tạo mới 2 service này. |
| 9 | Máy dev mặc định dùng Python 3.14. | Nên tạo venv bằng `py -3.13` hoặc build Docker `python:3.12-slim`, vì một số wheel (onnxruntime, scikit-learn) có thể chưa có bản cho 3.14. |
| 10 | Proxy `https://gcli.ggchan.dev` là reverse proxy của Gemini CLI. `/v1/models` trả lỗi kiểu OpenAI, `/v1beta/models` trả lỗi kiểu Gemini, nên **proxy hỗ trợ cả hai chuẩn**. | Dùng client **OpenAI-compatible** (`base_url=https://gcli.ggchan.dev/v1`). Proxy kiểu Gemini CLI thường **không hỗ trợ embeddings**, nên embedding chạy local (xem mục 9). |

---

## 2. Kiến trúc mục tiêu sau tuần 12

```
                         ┌──────────────── Web (Next.js :3000) ────────────────┐
                         │ REST            Socket.IO              SSE (stream) │
                         └──┬──────────────────┬───────────────────────┬───────┘
                            │                  │                       │
        ┌───────────────────▼──┐   ┌───────────▼──────────┐   ┌────────▼─────────────┐
        │ lms-api :4000        │   │ collab-service :5002 │   │ ai-service :8000     │
        │ (nghiệp vụ LMS)      │   │ (gateway realtime)   │   │ FastAPI: RAG, Search,│
        │ trackEvent() ────────┼─┐ │ rooms: user:<id>,    │   │ Risk, Adaptive, Gen  │
        └──────────┬───────────┘ │ │ course:<id>:staff    │   └──┬─────┬─────┬───────┘
                   │             │ └──▲───────────▲───────┘      │     │     │
                   │             │    │ Redis     │ trackEvent   │     │     │ LLM (proxy → Gemini)
                   │             ▼    │ collab:sync              │     │     ▼
                   │      ┌───────────┴──────┐  RabbitMQ exchange "learning.events" (topic)
                   │      │ analytics-service│◄── queue analytics.activity  (activity.#)
                   │      │ :5003            │    queue ai.ingest           (content.#)  ──► ai-service
                   │      │ consumer + cron  │    queue ai.adaptive         (activity.quiz.graded, ...) ──► ai-service
                   │      └───────┬──────────┘
                   ▼              ▼                                   ▼
              PostgreSQL (dùng chung, Prisma là nơi định nghĩa schema)       Qdrant (vector)
```

| Service | Trách nhiệm | Ghi chú |
| :-- | :-- | :-- |
| lms-api | Nghiệp vụ LMS. Phát sự kiện học tập. Có endpoint nhận câu hỏi do AI sinh và kiểm tra chúng bằng `quiz-domain`. | Thêm `amqplib`. |
| collab-service | Gateway realtime: room mới `course:<id>:staff`, nhận `learning:ping` để biết ai đang học, cấp quyền vào room. | Đã có Redis adapter và bridge. |
| **analytics-service** (mới, TS) | Consume sự kiện, ghi `Activity_Logs` theo lô (idempotent), cộng thống kê theo ngày, tính Engagement, API cho dashboard, cron chạy ban đêm. | Dùng chung Prisma client như collab-service. |
| **ai-service** (mới, Python) | Đưa tài liệu vào Qdrant, AI Tutor, Semantic Search, mô hình nguy cơ, Adaptive Engine, sinh nội dung bằng AI. | Đọc/ghi Postgres bằng SQL thuần (SQLAlchemy Core), không dùng Prisma. |

**Lưu ý khi ai-service ghi DB:** `@default(uuid())` và `@updatedAt` của Prisma được sinh **ở phía client Prisma**, Postgres không tự làm. Vì vậy Python phải tự sinh `id = uuid4()` và tự gán `updated_at`. Schema vẫn chỉ đổi qua `schema.prisma` + `npm run db:push`.

**Xác thực:** ai-service và analytics-service kiểm tra cùng JWT HS256 với `JWT_SECRET` (dùng PyJWT ở Python), sau đó truy vấn DB để kiểm tra tài khoản bị khóa, quyền ghi danh và quyền giảng viên. Lời gọi giữa các service dùng header `X-Internal-Token`.

---

## 3. Quy tắc nghiệp vụ và realtime dùng chung

### 3.1. Phong bì sự kiện (event envelope, rút gọn từ xAPI)
```ts
interface LearningEvent {
  event_id: string;          // uuid v4, khóa chống trùng (idempotency)
  event_type: LearningEventType;
  user_id: string;
  actor_role: 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';
  course_id: string | null;
  entity_type: 'COURSE' | 'LESSON' | 'MATERIAL' | 'QUIZ' | 'ASSIGNMENT' | 'WORKSPACE' | 'AI' | 'SYSTEM';
  entity_id?: string;
  occurred_at: string;       // giờ server, ISO
  source: 'lms-api' | 'collab-service' | 'code-worker' | 'ai-service' | 'web';
  metadata?: Record<string, unknown>;
}
```
- Routing key có dạng `activity.<entity>.<verb>`, ví dụ `activity.quiz.submit`. Sự kiện nội dung có dạng `content.material.created`.
- Gói dùng chung mới là **`packages/learning-events`**, chứa type, zod schema, danh sách `event_type` và hàm `publishLearningEvent()`. lms-api, collab-service và analytics-service cùng dùng gói này.
- **Publish bền vững:** dùng confirm channel và `persistent: true`. Nếu RabbitMQ lỗi thì **ghi thẳng vào `Activity_Logs` với cùng `event_id`**, vì consumer insert kiểu `skipDuplicates` nên sẽ không bị đếm 2 lần.
- **Sự kiện nghiệp vụ** (nộp bài, hoàn thành, chấm điểm) bắt buộc bền vững. **Sự kiện đo lường** (`VIDEO_WATCH`, `PRESENCE_PING`) chỉ cố gắng gửi, mất vài cái cũng chấp nhận được.
- **Chỉ hành vi của STUDENT** được tính vào chỉ số học tập. Hành vi của giảng viên và admin vẫn ghi log nhưng bị lọc ra khi tính.

### 3.2. Sự kiện do client gửi
`POST /api/activity-logs` hiện nhận **bất kỳ** `event_type` nào, nên sinh viên có thể tự gửi `LESSON_COMPLETE` giả. Sẽ sửa thành:
- Danh sách cho phép từ client chỉ gồm `COURSE_VIEW`, `MATERIAL_OPEN` và `RECOMMENDATION_CLICKED/SKIPPED` (thêm ở tuần 12). Mọi sự kiện nghiệp vụ **chỉ do server phát**.
- Kiểm tra entity có thuộc `course_id` không và SV có đang ghi danh ACTIVE không. Giới hạn 120 sự kiện/phút/người.
- Chống trùng: `COURSE_VIEW` và `LESSON_VIEW` cách nhau 30 phút, `MATERIAL_OPEN` cách nhau 10 phút (dùng Redis `SET NX EX`), để F5 không làm phồng số liệu.

### 3.3. Quy tắc realtime
- Room: `user:<id>` (đã có) và `course:<id>:staff` (mới). Muốn join room staff thì phải là giảng viên của khóa hoặc admin, collab-service kiểm tra khi nhận `join_course_analytics`.
- **Gộp sự kiện:** mỗi room nhận tối đa 1 lần cập nhật KPI trong 5 giây. Tính lại số liệu của một SV trong một khóa thì debounce 30 giây (Redis key có TTL).
- Payload là **trạng thái đầy đủ** kèm `updated_at`. Client bỏ qua bản cũ hơn bản đang có. Khi `connect` lại thì gọi REST lấy lại toàn bộ.
- Chỉ service nội bộ được publish vào `collab:sync`, vì khi deploy Redis không mở ra ngoài.

---

## 4. TUẦN 10 (05/10 – 11/10): Learning Analytics, khởi tạo AI Service, OULAD

### 4.1. Phân công đề xuất
- **Track A (Node/Web/Realtime):** hạng mục 10.1, 10.2, 10.3, 10.4 và 10.5.
- **Track B (Python/AI):** hạng mục 10.6, 10.7 và 10.8.

### 4.2. Các hạng mục

#### 10.1 [P0] Thông báo của lms-api thành realtime (khoảng nửa ngày, làm đầu tiên)
- Tách `publishCollabSync` trong `collab-provision.service.ts` ra thành `services/lms-api/src/services/realtime-bridge.service.ts`.
- `notification.service.ts → createNotification()`: tạo xong thì publish `{room: 'user:<id>', event: 'notification:new', data}`.
- `NotificationBell`: khi socket đang kết nối thì **bỏ việc hỏi lại server mỗi 15 giây**, chỉ hỏi lại khi `connect`/`focus`. Khi không có socket thì giữ cách cũ làm phương án dự phòng.
- **Kết quả kiểm tra:** SV nộp bài thì chuông của giảng viên báo trong khoảng 1 giây.

#### 10.2 [P0] Chuẩn hóa thu thập sự kiện học tập
- Tạo `packages/learning-events` (types, zod, publisher, fallback) như mục 3.1.
- Schema (`Activity_Logs`): thêm `event_id @unique`, `course_id String?`, `actor_role`, `source`, cùng index `[course_id, created_at]` và `[user_id, course_id, created_at]`.
- Gắn sự kiện vào các luồng **còn thiếu hoặc đang sai**:

| Chỗ sửa | Sự kiện |
| :-- | :-- |
| `auth.routes.ts` (đăng nhập thành công) | `LOGIN` |
| `quiz-attempt.routes.ts` (`attempts/start`, chỉ khi tạo attempt mới, không tính resume) | `QUIZ_START` |
| `quiz-attempt.routes.ts` (`attempts/:id/submit`) | `QUIZ_SUBMIT` (thời gian làm, `tab_switch_count`, trạng thái) |
| `attempt.service.ts`, `code-grading.worker.service.ts`, chấm tay, chấm lại khi sửa đáp án | `QUIZ_GRADED` (điểm cuối, `released` hay chưa) |
| `assignment.routes.ts` (chấm bài), `grade.routes.ts` (nhập/sửa điểm) | `ASSIGNMENT_GRADED`, `GRADE_RECORDED` |
| `lesson.routes.ts` (`video-progress`) | `VIDEO_WATCH` (`delta_seconds`, chỉ đo lường) |
| `enrollment.routes.ts` (xóa SV khỏi khóa) | `COURSE_DROP` |
| `lesson.routes.ts`, `enrollment.routes.ts`, `assignment.routes.ts`, `quiz.routes.ts` | Thay `prisma.activity_Logs.create` bằng `trackEvent()` |
| collab-service `rabbitmq.ts` | Dùng gói chung, thêm `course_id` (cache ánh xạ workspace → course), `persistent: true`. Bổ sung `TASK_DONE`, `POLL_VOTED`, `MEETING_JOINED`. |
| Web (`MaterialRow`, trang khóa học) | `MATERIAL_OPEN`, `COURSE_VIEW` gửi qua endpoint có whitelist |

- **Theo dõi ai đang học:** trang `/courses/[id]/learn` gửi `socket.emit('learning:ping', {courseId, lessonId})` mỗi 60 giây, **chỉ khi tab đang hiển thị và có thao tác chuột/phím trong 2 phút gần nhất**. collab-service xử lý như sau:
  1. Kiểm tra SV có ghi danh khóa đó không (cache 5 phút).
  2. `ZADD presence:course:<id>` với score là thời điểm ping.
  3. Phát `PRESENCE_PING` lên RabbitMQ để cộng "phút học thực".
  4. Khi `disconnect` thì xóa SV khỏi tập này.
  5. Phát `analytics:presence` tới `course:<id>:staff` mỗi 15 giây, chỉ khi số liệu thay đổi.
- Cập nhật bảng sự kiện ở `docs/SRS.md` mục 4 (xem mục 8 của tài liệu này).

#### 10.3 [P0] analytics-service: consumer, thống kê theo ngày, Engagement
Cấu trúc `services/analytics-service/`:
```
src/index.ts              Express :5003, chạy consumer và cron
src/consumer.ts           queue analytics.activity (bind activity.#), prefetch 100, DLQ analytics.activity.dlq
src/store/activity.ts     createMany({ skipDuplicates }) theo lô (mỗi 1 giây hoặc mỗi 100 sự kiện), ack sau khi commit
src/store/daily-stats.ts  upsert cộng dồn vào Learning_Daily_Stats
src/metrics/engagement.ts hàm thuần + engagement.test.ts
src/metrics/recompute.ts  tính lại Student_Course_Metrics cho 1 SV × 1 khóa (debounce 30 giây)
src/realtime.ts           publish collab:sync, gộp sự kiện mỗi 5 giây
src/jobs/nightly.ts       node-cron 00:30: tính lại mọi ghi danh ACTIVE (để điểm giảm dần khi SV không học) và đối soát daily stats 2 ngày gần nhất từ Activity_Logs
src/routes/*.ts           API cho dashboard (mục 10.4)
```
**Bảng mới:**
- `Learning_Daily_Stats` (user, course, `date @db.Date`) gồm: `active_minutes`, `events`, `lesson_views`, `lessons_completed`, `video_seconds`, `materials_opened`, `quiz_starts`, `quiz_submits`, `assignment_submits`, `collab_actions`, `ai_questions`. Có `@@unique([user_id, course_id, date])`.
  - Phút học thực: dùng key `ping:<u>:<c>:<yyyyMMddHHmm>` với `SET NX EX 7200`. Mỗi phút chỉ được cộng 1 lần, kể cả khi SV mở nhiều tab.
- `Student_Course_Metrics` (bản chụp hiện tại, `@@unique([user_id, course_id])`) gồm: `engagement_score`, `engagement_breakdown Json`, `progress_percentage`, `expected_progress`, `avg_quiz_score`, `current_grade`, `on_time_rate`, `active_days_14d`, `active_minutes_14d`, `last_active_at`, `updated_at`. Tuần 11 bổ sung thêm `dropout_risk`, `performance_risk`, `risk_level`, `risk_factors` và `risk_updated_at`.

**Công thức Engagement Score** (cửa sổ 14 ngày gần nhất, thang 0–100, có thể giải thích từng thành phần khi bảo vệ):

| Thành phần | Trọng số | Công thức | Mức đạt tối đa (mặc định) |
| :-- | :-: | :-- | :-- |
| R – Đều đặn | 0.25 | `min(1, số_ngày_có_học / 6)` | 3 ngày/tuần |
| T – Thời gian | 0.20 | `min(1, phút_học_thực / 240)` | khoảng 2 giờ/tuần |
| C – Nội dung | 0.25 | `min(1, số_bài_học/tài_liệu_khác_nhau_đã_tương_tác / min(5, số_mục_hiện_có))` | 5 mục |
| A – Đánh giá | 0.20 | `số_bài_nộp_đúng_hạn / số_bài_tập_và_quiz_có_hạn_trong_cửa_sổ` | 100% |
| S – Cộng tác | 0.10 | `min(1, số_hoạt_động_cộng_tác / 5)` | 5 hoạt động |

- Thành phần nào **không áp dụng** (trong 14 ngày không có bài tới hạn, hoặc cả lớp không dùng workspace) thì **bỏ trọng số của nó và chuẩn hóa lại** các trọng số còn lại. Nhờ vậy sinh viên không bị trừ điểm oan.
- Phân mức: từ 70 trở lên là **Cao**, 40–69 là **Trung bình**, dưới 40 là **Thấp**. Các ngưỡng để trong file config.
- **Tiến độ dự kiến** = `(now − start_date)/(end_date − start_date) × 100`. Độ lệch = `progress − expected`. Lệch dưới −20 điểm % thì gắn nhãn "Chậm tiến độ". Khóa không có ngày bắt đầu/kết thúc thì không hiển thị chỉ số này.
- **Tôn trọng quyền xem điểm (tuần 8):** điểm quiz chưa công bố (`grades_released_at`, `result_visibility`) **không** đưa vào số liệu sinh viên nhìn thấy. Giảng viên thì vẫn thấy.

#### 10.4 [P0] API Dashboard (analytics-service)
| Endpoint | Ai gọi được | Nội dung |
| :-- | :-- | :-- |
| `GET /api/analytics/courses/:id/overview` | GV của khóa, Admin | KPI: số SV ghi danh, số SV hoạt động 7 ngày, tiến độ TB, tỷ lệ hoàn thành, tỷ lệ nộp đúng hạn, điểm TB, phân bố Engagement, số SV nguy cơ (tuần 11) |
| `GET /api/analytics/courses/:id/students` | GV, Admin | Bảng chỉ số từng SV, lọc và sắp xếp được |
| `GET /api/analytics/courses/:id/students/:uid` | GV, Admin, chính SV đó | Chi tiết: chuỗi số liệu 30 ngày, giải thích Engagement, dòng thời gian sự kiện |
| `GET /api/analytics/courses/:id/lessons` | GV, Admin | Phễu theo bài: đã xem → đã hoàn thành, tỷ lệ xem video, bài có nhiều SV bỏ dở |
| `GET /api/analytics/courses/:id/heatmap` | GV, Admin | Mức hoạt động theo ngày trong tuần × giờ |
| `GET /api/analytics/courses/:id/activity-feed` | GV, Admin | 30 sự kiện gần nhất |
| `GET /api/analytics/me` và `/me/courses/:id` | SV | Số liệu của bản thân và **trung bình lớp (chỉ khi lớp có từ 5 SV)** |
| `GET /api/analytics/instructor/overview`, `/admin/overview` | GV, Admin | Tổng hợp nhiều khóa / toàn hệ thống |

Cache Redis 60 giây cho các API overview, xóa cache khi có cập nhật được push.

#### 10.5 [P0] Giao diện Dashboard (Web)
- Thêm `recharts`. Thư mục `apps/web/components/analytics/`.
- **Giảng viên:** trang `courses/[id]` thêm tab **"Phân tích"** (`TabKey 'analytics'`), gồm:
  - Thẻ KPI, ô **"Đang học: N"** cập nhật realtime, biểu đồ phân bố Engagement, heatmap, phễu theo bài.
  - Bảng SV có giá trị nhấp nháy khi vừa được cập nhật. Bấm vào SV thì mở drawer chi tiết.
  - Ô **"Hoạt động mới"** cập nhật realtime, ví dụ "Nguyễn A vừa nộp Bài tập 2".
- **Sinh viên:** thêm mục "Phân tích học tập" ở `/student`, mỗi khóa một thẻ gồm:
  - Tiến độ so với tiến độ dự kiến và trung bình lớp.
  - Engagement có phần giải thích, ví dụ: "Bạn học 2/6 ngày, nên học đều hơn".
  - Biểu đồ phút học 14 ngày, hạn nộp sắp tới, xu hướng điểm.
  - **Cập nhật realtime** khi SV vừa hoàn thành bài (`analytics:me_updated`).
- `lib/analytics-api.ts` và hook `useCourseAnalyticsRealtime(courseId)`: join/leave room, gộp các cập nhật, gọi lại REST khi kết nối lại.
- [P1] Dữ liệu demo: `scripts/seed-analytics-demo.mjs` tạo khoảng 30 SV giả theo 4 kiểu (chăm chỉ, nước rút, giảm dần, bỏ học), gắn `metadata.is_demo = true`. **Không dùng dữ liệu này để đánh giá mô hình.**

#### 10.6 [P0] Khởi tạo ai-service (FastAPI)
```
services/ai-service/
  requirements.txt     fastapi, uvicorn, pydantic-settings, sqlalchemy, psycopg[binary], pyjwt, redis,
                       aio-pika, qdrant-client, fastembed, openai, langchain-core, langchain-openai,
                       langchain-text-splitters, pymupdf, python-docx, python-pptx, beautifulsoup4,
                       pandas, scikit-learn, joblib, pytest
  Dockerfile           python:3.12-slim, tải sẵn model embedding khi build
  app/main.py          lifespan: kết nối Qdrant, nạp model, khởi động consumer
  app/config.py        đọc .env ở thư mục gốc
  app/deps/auth.py     JWT + kiểm tra DB (khóa tài khoản, ghi danh)
  app/llm/client.py    OpenAI-compatible, provider [proxy → gemini trực tiếp], retry 429/5xx (1s/2s/4s),
                       timeout 60s, circuit breaker (lỗi 5 lần/phút thì bỏ qua provider đó 2 phút)
  app/realtime.py      redis publish collab:sync
  app/rag/{extract,chunking,embeddings,store,ingest}.py
  app/consumers/content_consumer.py
  tests/
```
- Ngày đầu: **gọi thử `GET /v1/models` qua proxy bằng key thật** để lấy đúng tên model, rồi đưa vào `.env` (`LLM_MODEL_CHAT`, `LLM_MODEL_FAST`). **Không hardcode tên model.**
- `GET /health` trả về trạng thái Qdrant, DB, provider LLM và model embedding.
- Thêm `ai-service` và `analytics-service` vào `.claude/launch.json` và `RUN_GUIDE.md`.

#### 10.7 [P0] Đưa tài liệu vào Qdrant (ingestion)
- **Kích hoạt bằng sự kiện:** lms-api publish các sự kiện sau khi giảng viên thao tác với tài liệu hoặc bài học. ai-service consume ở queue `ai.ingest`.
  - `content.material.created`
  - `content.material.deleted`
  - `content.material.lesson_changed` (khi đổi `lesson_id`, chỉ cập nhật payload, không embed lại)
  - `content.lesson.updated` (nội dung HTML của bài)
  - `content.lesson.deleted`
- **Pipeline:**
  1. Đặt trạng thái `PROCESSING` và push `material:index_status`.
  2. Tải file từ Cloudinary (giới hạn 30MB / 300 trang).
  3. Trích văn bản: PDF dùng PyMuPDF (giữ số trang), DOCX, PPTX (theo slide), TXT/MD, HTML bài học dùng BeautifulSoup.
  4. Chia đoạn: tách theo cấu trúc (heading, trang), sau đó dùng `RecursiveCharacterTextSplitter` khoảng 1000 ký tự, overlap 150.
  5. Thêm phần đầu ngữ cảnh "Khóa: … | Bài: … | Tài liệu: …" vào mỗi đoạn trước khi embed.
  6. Embed, upsert vào Qdrant và ghi `Vector_Store_Chunks`.
  7. Đặt trạng thái `PROCESSED` kèm `chunk_count`, rồi push realtime.
- **Qdrant:** 1 collection `lms_chunks` với named vector `dense` và **sparse `bm25`** (dùng cho hybrid search ở tuần 11).
  - Payload index cho `course_id`, `lesson_id`, `material_id`, `source_type`.
  - Point id = `uuid5(source_id:chunk_index)`. Khi xử lý lại thì xóa theo `material_id`/`lesson_id` rồi insert lại, nên chạy lại bao nhiêu lần cũng cho cùng kết quả.
- **Nghiệp vụ:**
  - **Không index đề quiz và đáp án**, chỉ index tài liệu và nội dung bài học.
  - PDF dạng ảnh scan không trích được chữ thì đặt `FAILED` kèm lý do "Tài liệu dạng ảnh, chưa hỗ trợ OCR". Video chưa được index.
  - Có nút "Xử lý lại" cho giảng viên, và endpoint admin `POST /internal/reindex` (dùng khi đổi model embedding).
  - Script `backfill` để đưa các tài liệu đang có vào Qdrant.
- **Schema:**
  - `ParsedStatus` thêm `PROCESSING`.
  - `Course_Materials` thêm `chunk_count`, `parse_error`, `indexed_at`.
  - `Vector_Store_Chunks`: `material_id` đổi thành **optional**, thêm `lesson_id`, `course_id`, `source_type ('MATERIAL'|'LESSON_CONTENT')`, `page`, `embedding_model`.
- **Giao diện giảng viên:** mỗi tài liệu có badge "Đang xử lý / Sẵn sàng cho AI (42 đoạn) / Lỗi: …" **cập nhật realtime**.

#### 10.8 [P0] Xử lý OULAD (chuẩn bị huấn luyện)
- Tải OULAD gồm 7 file CSV vào `services/ai-service/ml/data/raw/` (thư mục này để trong gitignore, ghi rõ nguồn tải trong README).
- `ml/features.py` là **module feature dùng chung** cho cả OULAD và LMS, để feature lúc huấn luyện và lúc chạy thật giống nhau.
- Tạo bộ dữ liệu theo **mốc dự đoán sớm** ở ngày 28, 56 và 84 của học phần. Mỗi mốc chỉ dùng dữ liệu tới mốc đó, để không bị rò rỉ dữ liệu tương lai (leakage).

| Feature | OULAD | Tương ứng trong LMS |
| :-- | :-- | :-- |
| `active_days_ratio` | số ngày có click / số ngày tới mốc | số ngày có học / số ngày từ khi ghi danh |
| `events_per_active_day` | `sum_click` / số ngày có click | `events` / số ngày có học |
| `activity_trend` | số click 14 ngày gần / 14 ngày trước đó | tương tự với `events` |
| `days_since_last_activity` | mốc − ngày click cuối | `now − last_active_at` |
| `submission_rate`, `late_rate` | `studentAssessment` so với `assessments.date` | bài tập + quiz có hạn |
| `avg_score_so_far`, `score_trend` | `score` | điểm đã chấm (thang 100) |
| `registration_lead_days` | `date_registration` | `enrolled_at − start_date` |
| `resource_diversity` | số `activity_type` khác nhau | số loại entity khác nhau |
| `*_pct_in_course` | phân vị trong cùng học phần/kỳ | phân vị trong cùng khóa |

- **Không dùng** giới tính, vùng miền, `imd_band`, độ tuổi, khuyết tật, học vấn. Lý do: (1) vấn đề đạo đức và công bằng, (2) LMS không thu thập các thông tin này nên feature hai bên sẽ không khớp.
- **Nhãn:**
  - `dropout = final_result == 'Withdrawn'`, bỏ các SV đã rút **trước** mốc dự đoán.
  - `performance_risk = 'Fail'` so với `'Pass'/'Distinction'` (không tính SV Withdrawn).
- Kết quả: `ml/data/processed/oulad_d{28,56,84}.parquet` và notebook EDA có phân bố nhãn, tương quan và ghi chú class imbalance.

### 4.3. Thứ tự làm trong tuần 10
| Ngày | Track A | Track B |
| :-- | :-- | :-- |
| T2 05/10 | 10.1 thông báo realtime; tạo `packages/learning-events`; đổi schema và `db:push` | Khung ai-service, gọi thử proxy, kết nối Qdrant, chọn model embedding |
| T3 06/10 | 10.2 gắn sự kiện (lms-api, worker, collab), endpoint whitelist, ping theo dõi ai đang học | 10.7 trích văn bản, chia đoạn, embed, upsert |
| T4 07/10 | 10.3 consumer, daily stats, DLQ | 10.7 consumer `ai.ingest`, xóa/xử lý lại, trạng thái realtime, backfill |
| T5 08/10 | 10.3 Engagement + tính lại + cron, 10.4 API | 10.8 tải OULAD, EDA |
| T6 09/10 | 10.5 dashboard giảng viên + realtime | 10.8 feature theo mốc, sinh file parquet |
| T7 10/10 | 10.5 dashboard sinh viên, seed dữ liệu demo | Hỗ trợ tích hợp, viết pytest cho chunking/extract |
| CN 11/10 | **Tích hợp, chạy kịch bản demo, cập nhật tài liệu** | |

### 4.4. Hoàn thành tuần 10 khi (kịch bản demo)
1. Tab 1 là SV A đang học bài. Tab 2 là giảng viên ở tab Phân tích, thấy **"Đang học: 1"**. A hoàn thành bài thì **ô hoạt động mới, tiến độ và Engagement của A đổi ngay mà không cần F5**.
2. A nộp bài tập, chuông của giảng viên báo ngay chứ không đợi 15 giây.
3. Giảng viên tải PDF lên, badge chuyển **Đang xử lý → Sẵn sàng cho AI (n đoạn)** realtime. Mở Qdrant dashboard thấy các point có đúng `course_id`.
4. Tắt RabbitMQ rồi hoàn thành bài: LMS vẫn chạy, sự kiện được ghi trực tiếp vào DB. Bật lại RabbitMQ thì không bị đếm trùng.
5. Có file OULAD parquet ở 3 mốc, kèm thống kê số dòng và tỷ lệ nhãn.
6. Unit test: `engagement.test.ts` (có trường hợp thành phần không áp dụng), test whitelist sự kiện, pytest chunking.

---

## 5. TUẦN 11 (12/10 – 18/10): AI Tutor, Semantic Search, dự đoán nguy cơ

### 5.1. Các hạng mục

#### 11.1 [P0] Semantic Search (làm trước AI Tutor vì dùng chung phần truy xuất)
- `app/rag/retrieve.py`: **hybrid search** gồm dense và BM25 sparse, gộp kết quả bằng RRF trong Qdrant. Bắt buộc lọc `course_id`. Có thể lọc hoặc ưu tiên `lesson_id`.
  - Model e5 cần thêm tiền tố `query:` cho câu hỏi và `passage:` cho đoạn tài liệu.
- `GET /api/ai/search?q=&course_id=&lesson_id=&limit=10`:
  - Không truyền `course_id` thì tìm trong **mọi khóa SV đang ghi danh**.
  - Kết quả nhóm theo tài liệu, gồm đoạn trích có tô sáng, số trang, tên bài và điểm số.
- Không gọi LLM nên nhanh (mục tiêu dưới 500ms) và không tốn lượt LLM. Cache Redis 5 phút.
- Ghi sự kiện `AI_SEARCH`. Giảng viên xem được **từ khóa SV hay tìm** (chỉ số tổng hợp, không gắn tên SV) để biết tài liệu còn thiếu gì.
- Web: ô tìm kiếm trên trang khóa học và trang học bài. Bấm kết quả thì mở tài liệu ở đúng trang, hoặc nhảy tới bài học tương ứng.

#### 11.2 [P0] AI Tutor (RAG)
**API (ai-service):**
| Endpoint | Mô tả |
| :-- | :-- |
| `POST /api/ai/tutor/conversations` `{course_id, lesson_id?}` | Tạo hội thoại |
| `GET /api/ai/tutor/conversations?course_id=` | Danh sách hội thoại của chính SV |
| `GET /api/ai/tutor/conversations/:id/messages` | Lịch sử tin nhắn |
| `POST /api/ai/tutor/conversations/:id/messages` | **SSE stream**, gồm các event `sources`, `token`, `done`, `error` |
| `POST /api/ai/tutor/messages/:id/feedback` `{value: 1 \| -1, comment?}` | Đánh giá câu trả lời |
| `DELETE /api/ai/tutor/conversations/:id` | Xóa hội thoại |

**Luồng xử lý một câu hỏi:**
1. **Kiểm tra quyền và giới hạn:**
   - SV phải đang ghi danh ACTIVE (giảng viên của khóa cũng được dùng để thử).
   - Khóa phải bật `ai_enabled`.
   - **SV không có attempt IN_PROGRESS nào trong khóa.** Nếu có thì trả 423 kèm thông báo "AI Tutor tạm khóa trong lúc bạn làm bài kiểm tra".
   - Giới hạn tốc độ 20 tin/10 phút và tối đa 50 tin/ngày/SV (cấu hình được). Câu hỏi tối đa 2000 ký tự.
2. Viết lại câu hỏi thành câu hỏi độc lập dựa trên 6 lượt chat gần nhất (dùng model nhanh). Bỏ qua bước này ở tin đầu tiên.
3. Truy xuất top 8 đoạn (hybrid), ưu tiên bài đang học. **Nếu điểm cao nhất thấp hơn ngưỡng thì không gọi LLM**, trả lời: "Mình không tìm thấy nội dung này trong tài liệu môn học. Bạn có thể hỏi giảng viên hoặc nhóm học." (đúng với dòng 5 của bảng dự phòng).
4. **Chế độ gợi ý:** nếu câu hỏi giống mô tả một bài tập **chưa tới hạn** của khóa (cosine ≥ 0.80) thì chỉ hướng dẫn cách làm, không đưa lời giải hoàn chỉnh.
5. Prompt hệ thống yêu cầu:
   - Trả lời bằng tiếng Việt, kiểu sư phạm.
   - **Chỉ dùng các nguồn được đánh số và trích dẫn theo dạng [1][2].**
   - Coi nội dung tài liệu là dữ liệu, không làm theo chỉ dẫn nằm trong tài liệu (chống prompt injection).
   - Không đưa thông tin cá nhân của SV vào prompt.
6. Stream câu trả lời. Lưu `AI_Tutor_Messages` cho cả tin của người dùng và của AI, kèm `retrieved_sources` (material_id, file_name, page, lesson_id, đoạn trích, điểm). Tiêu đề hội thoại lấy 60 ký tự đầu của câu hỏi đầu tiên (không cần gọi LLM).
7. Ghi `AI_Usage_Logs` (model, token, độ trễ, trạng thái) và sự kiện `AI_TUTOR_ASK`.

**Schema:**
- `AI_Tutor_Conversations` thêm `lesson_id?` và `updated_at`.
- `AI_Tutor_Messages` thêm `feedback Int?`, `feedback_comment`, `latency_ms`, `model`, `status`.
- Bảng mới `AI_Usage_Logs`.
- `Courses` thêm `ai_enabled Boolean @default(true)`. Giảng viên có thể tắt AI cho khóa của mình, ví dụ trong tuần thi.

**Web (giao diện cơ bản tuần này, hoàn thiện ở tuần 12):**
- Panel chat ở trang học bài, đọc stream bằng `fetch` + `ReadableStream` (vì `EventSource` không gửi được header Authorization).
- Trích dẫn [n] bấm được, mở nguồn tương ứng. Có nút 👍/👎. Render Markdown an toàn bằng `react-markdown` + `remark-gfm`, không cho chạy raw HTML.
- Trang `/quiz/.../take` không hiển thị panel AI.

**Bộ đánh giá (chuẩn bị cho tuần 14):** mỗi khóa demo soạn 20–30 cặp câu hỏi/đáp án kèm nguồn đúng, lưu ở `ai-service/eval/`. Dùng để đo Recall@k của phần truy xuất, tỷ lệ trích dẫn đúng, và tỷ lệ từ chối đúng khi câu hỏi nằm ngoài tài liệu.

#### 11.3 [P0] Huấn luyện mô hình nguy cơ
- `ml/train.py`: huấn luyện riêng cho từng mốc (d28/d56/d84) và từng nhãn (dropout/performance). So sánh 3 mô hình:
  - **Logistic Regression** làm baseline, dễ giải thích.
  - **Random Forest**.
  - **HistGradientBoosting**.
- **Cách chia dữ liệu:** theo thời gian, **train trên 2013B, 2013J, 2014B và test trên 2014J**, để mô phỏng việc dự đoán cho học kỳ mới. Dùng GroupKFold theo học phần khi tune tham số. Xử lý mất cân bằng bằng `class_weight`.
- **Chỉ số:** Accuracy, Precision, Recall, F1, ROC-AUC, PR-AUC và confusion matrix.
- **Chọn ngưỡng ưu tiên Recall** (bỏ sót SV có nguy cơ thì tốn kém hơn báo nhầm): lấy ngưỡng thỏa Recall ≥ 0.80 rồi tối đa Precision. Calibrate xác suất bằng `CalibratedClassifierCV` để "nguy cơ 70%" có ý nghĩa thật.
- Lưu ra `models/{dropout,performance}_v1.joblib` và **`model_card.json`** gồm feature, chỉ số, ngưỡng, ngày huấn luyện và giới hạn của mô hình. Kèm biểu đồ ROC, PR và feature importance để đưa vào báo cáo.

#### 11.4 [P0] Chạy dự đoán trên dữ liệu LMS và cảnh báo
- `app/risk/features_lms.py` dựng **cùng bộ feature** từ `Learning_Daily_Stats`, các bài nộp, điểm và quiz, rồi tính phân vị trong khóa. Chọn mô hình theo **số ngày đã học** của SV (gần mốc nào thì dùng mô hình của mốc đó).
- Endpoint `POST /internal/risk/recompute {course_id?, user_id?}` được gọi khi:
  - Cron ban đêm lúc 01:00 (analytics-service gọi sang).
  - Có `QUIZ_GRADED` hoặc `ASSIGNMENT_GRADED` (debounce 10 phút).
  - Giảng viên bấm "Tính lại" (tối đa 1 lần/5 phút/khóa).
- **Quy tắc nghiệp vụ:**
  - **Chưa đủ dữ liệu:** SV ghi danh dưới 7 ngày, hoặc khóa có dưới 7 ngày dữ liệu, thì `risk_level = null` và hiển thị "Chưa đủ dữ liệu", không đưa ra điểm.
  - **Mức nguy cơ:** HIGH nếu `dropout ≥ t_high` hoặc `performance ≥ t_high`, MEDIUM nếu vượt `t_medium`. Ngưỡng lấy từ model card.
  - **Chống đổi mức liên tục:** tăng mức thì cập nhật ngay. Giảm mức chỉ khi xác suất thấp hơn ngưỡng − 0.05 trong **2 lần tính liên tiếp**.
  - **Lý do dễ hiểu (top 3, tiếng Việt)**, sinh từ feature lệch nhiều nhất so với lớp, ví dụ: "9 ngày chưa truy cập", "Nộp trễ 2/3 bài", "Điểm TB quiz 4.2 thấp hơn 75% lớp".
  - **Dự báo tiến độ:** lấy tốc độ học 14 ngày gần nhất suy ra mức hoàn thành khi khóa kết thúc, ví dụ "Dự kiến hoàn thành 72%". Đây là phần "Learning Progress" trong mục tiêu đề tài.
- **Lưu trữ:**
  - Mỗi lần tính thêm 1 dòng vào `AI_Analytics_Predictions` (lịch sử), bảng này thêm `performance_risk_score`, `model_version`, `features Json`, `top_factors Json`, index `[course_id, computed_at]`.
  - Cập nhật bản chụp trong `Student_Course_Metrics`.
- **Cảnh báo realtime cho giảng viên:**
  - **Chỉ báo khi mức tăng lên** (từ LOW lên MEDIUM/HIGH, hoặc từ MEDIUM lên HIGH).
  - **Gộp theo khóa trong mỗi lần chạy**, ví dụ "3 sinh viên chuyển sang nguy cơ cao trong lớp X", với `type = AI_ALERT`, link tới dashboard đã lọc sẵn.
  - Cùng một SV thì 7 ngày mới báo lại, trừ khi mức tiếp tục tăng.
  - Bảng SV nhận `risk:updated` qua room `course:<id>:staff`.
- **Quy trình can thiệp** (bảng mới `Risk_Interventions`: course, student, instructor, prediction_id, action, note, created_at), giảng viên có 3 thao tác:
  - **Gửi nhắc nhở:** chọn mẫu tin, SV nhận `REMINDER` realtime. Có thể gửi thêm tin nhắn riêng qua collab-service.
  - **Đã liên hệ.**
  - **Bỏ qua cảnh báo:** bắt buộc nhập lý do.
  - Drawer của SV hiển thị lịch sử can thiệp, giúp chứng minh hệ thống khép kín vòng từ cảnh báo tới xử lý.
- **Sinh viên không thấy điểm nguy cơ thô** (dễ làm mất động lực và nhạy cảm về đạo đức). SV chỉ nhận nhắc nhở mang tính hỗ trợ và lộ trình gợi ý ở tuần 12.

#### 11.5 [P1] Dashboard giảng viên: phần nguy cơ
- Thêm cột "Nguy cơ" (badge + tooltip lý do), panel **"Cần chú ý"** sắp xếp theo nguy cơ, bộ lọc HIGH/MEDIUM, và biểu đồ diễn biến nguy cơ trong drawer.
- Thẻ KPI "SV nguy cơ cao" cập nhật realtime.

### 5.2. Thứ tự làm trong tuần 11
| Ngày | Track A | Track B |
| :-- | :-- | :-- |
| T2 12/10 | Giao diện tìm kiếm (trang khóa học, trang học bài) | 11.1 hybrid retrieval + API search |
| T3 13/10 | Panel AI Tutor: stream, trích dẫn, feedback | 11.2 kiểm tra quyền, lưu dữ liệu, SSE, chế độ gợi ý |
| T4 14/10 | Schema `Risk_Interventions`, `ai_enabled`, `AI_Usage_Logs`; API can thiệp | 11.3 huấn luyện, đánh giá, calibrate, model card |
| T5 15/10 | 11.5 cột nguy cơ, panel Cần chú ý, thao tác can thiệp | 11.4 feature LMS, recompute, chống đổi mức, lý do |
| T6 16/10 | Cảnh báo realtime (gộp thông báo, thời gian chờ), cron gọi recompute | Bộ đánh giá RAG, tinh chỉnh prompt và ngưỡng từ chối |
| T7 17/10 | Tích hợp và test end-to-end | pytest: retrieval filter, risk features (so khớp OULAD và LMS) |
| CN 18/10 | **Buffer, demo, cập nhật tài liệu** | |

### 5.3. Hoàn thành tuần 11 khi
1. SV hỏi một câu có trong tài liệu: câu trả lời **chạy dần từng chữ**, có [1][2], bấm vào mở đúng tài liệu và trang. Hỏi một câu ngoài tài liệu thì AI từ chối lịch sự.
2. SV bấm vào làm quiz trong khóa: AI Tutor báo **đang bị khóa**. Nộp quiz xong thì dùng lại được.
3. Tìm "chuẩn hóa dữ liệu" vẫn ra đoạn tài liệu viết về "normalization".
4. Có `model_card.json` với ROC-AUC, F1, Recall cho cả 2 mô hình ở 3 mốc, kèm biểu đồ.
5. Cho SV demo kiểu "bỏ học" 10 ngày không vào, rồi bấm Tính lại: giảng viên nhận **AI_ALERT realtime**, bảng nổi badge HIGH kèm lý do. Giảng viên bấm "Gửi nhắc nhở" thì SV nhận thông báo ngay.
6. Tắt proxy LLM: AI Tutor trả lỗi rõ ràng (hoặc tự chuyển sang Gemini trực tiếp), còn Search và các chức năng LMS khác vẫn chạy.

---

## 6. TUẦN 12 (19/10 – 25/10): Adaptive Learning, sinh nội dung bằng AI, giao diện trợ lý

### 6.1. Các hạng mục

#### 12.1 [P0] Mức thành thạo và Adaptive Engine
- **Đơn vị kiến thức:** dùng `Course_Question_Topics` (đã có từ tuần 8).
  - Bảng mới `Lesson_Topics (lesson_id, topic_id)`. Giảng viên gắn chủ đề cho bài trong `LessonModal`.
  - [P1] Nút "Gợi ý chủ đề": so độ tương đồng embedding giữa nội dung bài và tên chủ đề, giảng viên xác nhận.
  - **Phương án dự phòng khi khóa chưa có chủ đề:** dùng **bài học** làm đơn vị, dựa vào `Quizzes.lesson_id`.
- **Mức thành thạo** (bảng `Student_Topic_Mastery`: user, course, topic, mastery, evidence_count, updated_at):
  - Cập nhật khi có `QUIZ_GRADED`. ai-service consume ở queue `ai.adaptive`.
  - Mỗi câu trả lời là một bằng chứng `final_score/points`, có trọng số giảm dần theo thời gian (half-life 14 ngày).
  - Làm mượt Bayes: `(đúng + 1) / (tổng + 2)`, để làm 1 câu không bị nhảy ngay lên 0% hay 100%.
  - **Chỉ dùng câu đã được chấm xong.** Câu tự luận đang chờ chấm thì chưa tính.
- **Điểm xếp hạng gợi ý** (ghép nhiều yếu tố, mỗi gợi ý đều giải thích được):
  `score = 0.35·urgency + 0.30·need + 0.20·sequence + 0.15·peer_success`
  - `urgency`: bài tập/quiz hết hạn trong 72 giờ mà chưa làm, tính bằng `1 − giờ_còn_lại/72`.
  - `need`: `1 − mastery` của chủ đề hoặc bài liên quan.
  - `sequence`: bài kế tiếp chưa học theo thứ tự `order_index`.
  - [P2] `peer_success`: tỷ lệ SV điểm ≥ 7 đã dùng nội dung đó. Không đủ dữ liệu thì bỏ yếu tố này và chuẩn hóa lại trọng số.
- **Loại gợi ý và lý do theo mẫu cố định** (không gọi LLM, không tốn lượt, kết quả ổn định):
  - `DEADLINE`: "Bài tập X hết hạn sau 20 giờ, bạn chưa nộp."
  - `REMEDIATE`: "Bạn đúng 40% câu chủ đề 'Chuẩn hóa', nên xem lại Bài 3 và tài liệu Y (trang 12)." Tài liệu lấy bằng semantic search theo tên chủ đề.
  - `PRACTICE`: "Luyện 5 câu chủ đề 'Index'." **Ưu tiên câu trong ngân hàng đề đã được duyệt**, chỉ khi không có mới dùng câu AI sinh.
  - `NEXT`: "Bài tiếp theo: Bài 5."
  - `REVIEW_FLASHCARDS`: "12 thẻ ghi nhớ đến hạn ôn hôm nay."
- **Vòng đời gợi ý** (mở rộng `Adaptive_Learning_Paths`):
  - Thêm `item_type`, `item_id`, `reason_code`, `priority`, `expires_at`, `completed_at`. `recommended_lesson_id` đổi thành optional.
  - Trạng thái thêm `DONE` và `EXPIRED`.
  - Các bước: `PENDING` → `ACCEPTED` (SV bấm vào) → `DONE` (tự chuyển khi có sự kiện hoàn thành tương ứng).
  - `SKIPPED`: không gợi ý lại mục đó trong 3 ngày. `EXPIRED`: khi đã quá hạn.
- **Realtime:** sau `QUIZ_GRADED`, `LESSON_COMPLETE` hoặc `ASSIGNMENT_SUBMIT` thì tính lại (debounce 30 giây) và push `recommendations:updated` tới `user:<id>`.
- Ghi sự kiện `RECOMMENDATION_SHOWN/CLICKED/SKIPPED` để tuần 14 tính **NDCG@5** và CTR. Đánh giá offline thêm trên chuỗi `studentVle` của OULAD, so với baseline "phổ biến nhất".

#### 12.2 [P0] Khung chạy tác vụ sinh nội dung AI (dùng chung cho 12.3–12.5)
- Bảng `AI_Generated_Contents`:
  - Trường: `id`, `course_id`, `lesson_id?`, `kind (SUMMARY|NOTES|QUIZ_DRAFT|FLASHCARD_SET)`, `status (QUEUED|RUNNING|READY|FAILED|APPROVED|REJECTED)`, `source_hash`, `params Json`, `content Json`, `requested_by`, `approved_by`, `error`, `created_at`, `updated_at`.
- Tác vụ chạy bất đồng bộ qua queue `ai.generate`. Tiến độ được push qua `ai:job_updated` tới `user:<id>`.
- Kết quả **cache theo `source_hash`** (hash nội dung bài + tham số). Nội dung bài không đổi thì dùng lại kết quả cũ, không gọi LLM lại.
- LLM xuất **JSON mode**, kiểm tra bằng pydantic. Sai định dạng thì cho sửa 1 lần, vẫn sai thì đặt `FAILED`.

#### 12.3 [P0] Tự động tóm tắt bài học (và Learning Notes)
- Giảng viên bấm **"Tạo tóm tắt bằng AI"** trong `LessonModal`.
  - Dùng map-reduce: tóm tắt từng đoạn của nội dung bài và tài liệu đính kèm, rồi gộp lại.
  - Kết quả là bản nháp, giảng viên **sửa rồi Duyệt** thì mới ghi vào `Lessons.summary`.
  - Thêm `summary_source (AI|MANUAL)` và `summary_updated_at`.
- Nội dung bài thay đổi sau khi tóm tắt (`source_hash` khác) thì hiện nhắc "Tóm tắt có thể đã cũ".
- [P1] **Ghi chú học tập** cho SV: khái niệm chính, định nghĩa, ví dụ.
  - Sinh khi có SV yêu cầu, cache dùng chung cho cả khóa. Gắn nhãn "AI tạo".
  - [P2] Nút "Chia sẻ vào nhóm học", tạo một `Shared_Notes` trong workspace của khóa.

#### 12.4 [P0] Tự động tạo câu hỏi quiz
- Giảng viên mở QuizBuilder hoặc ngân hàng câu hỏi và bấm **"Tạo câu hỏi bằng AI"**, sau đó chọn:
  - Bài hoặc chủ đề nguồn.
  - Số câu.
  - Loại câu: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `SHORT_ANSWER`, `FILL_BLANK`.
  - Phân bố độ khó và Bloom. **[P1] Lấy luôn từ ma trận đề `Quiz_Blueprints` của quiz**, nối với chức năng tuần 8.
- ai-service truy xuất các đoạn tài liệu liên quan rồi sinh câu hỏi. Mỗi câu gồm nội dung, lựa chọn, đáp án, **giải thích**, độ khó, Bloom và **đoạn nguồn**.
- **Kiểm tra trước khi lưu:**
  - Phía ai-service: câu một lựa chọn phải đúng 1 đáp án; các lựa chọn không trùng nhau; đáp án phải nằm trong các lựa chọn; không có "Tất cả các đáp án trên".
  - Bỏ câu trùng với ngân hàng đề (cosine > 0.9).
- Gửi sang lms-api **`POST /api/quizzes/:quizId/ai-drafts`** (dùng internal token và ID của giảng viên):
  - Kiểm tra lại bằng **`questionContractSchema`** để mọi quy tắc nghiệp vụ của câu hỏi chỉ nằm ở một chỗ.
  - Tạo `Questions` với `is_ai_generated = true`, **quiz phải đang ở DRAFT**.
  - Hoặc lưu vào `Question_Bank_Items` với tag `ai_generated`.
- QuizBuilder hiển thị badge "AI" và nguồn trích. **Giảng viên duyệt và tự bấm công bố. AI không bao giờ tự công bố.**
- **Bài luyện tập cho SV** (đi từ gợi ý `PRACTICE`):
  - Tạo quiz `PRACTICE` riêng cho SV đó, **không vào sổ điểm, không tính tiến độ khóa**.
  - Ghi rõ "Câu hỏi do AI tạo để luyện tập", có nút "Báo câu sai".

#### 12.5 [P0] Flashcard ôn tập (SM-2)
- Bộ thẻ cho mỗi bài được sinh **1 lần và dùng chung** (`FLASHCARD_SET`). Giảng viên có thể xem, sửa hoặc ẩn bộ thẻ.
- SV bấm "Thêm vào bộ ôn" thì thẻ được copy vào `Flashcards` của SV với `next_review_at = now`.
- `Flashcards` thêm `repetitions`, `last_reviewed_at`, `source_content_id`, index `[user_id, next_review_at]`.
- **SM-2 tính ở server** (`POST /api/ai/flashcards/:id/review {grade}`):
  - Nút Again/Hard/Good/Easy tương ứng q = 1/3/4/5.
  - Nếu q < 3: `rep = 0`, `interval = 1`.
  - Nếu q ≥ 3: interval lần lượt là 1, rồi 6, rồi `round(interval × EF)`.
  - `EF = max(1.3, EF + 0.1 − (5−q)(0.08 + (5−q)·0.02))`.
  - Có unit test.
- **Nhắc ôn:** job chạy lúc 19:00 mỗi ngày, gửi **1 thông báo realtime/ngày** nếu SV có thẻ đến hạn và hôm đó chưa ôn.

#### 12.6 [P0] Giao diện Trợ lý học tập AI (Web)
- `components/ai/AIAssistantPanel.tsx` là drawer bên phải trang `/courses/[id]/learn`, gồm các tab: **Hỏi đáp | Tìm kiếm | Lộ trình | Ôn tập (flashcard) | Luyện tập | Ghi chú**.
- Tự lấy ngữ cảnh bài đang học. Có các thao tác nhanh: "Giải thích đoạn đang chọn", "Tóm tắt bài này", "Tạo flashcard", "Kiểm tra nhanh 5 câu".
- Trang **`/assistant`**: danh sách hội thoại theo khóa, khung chat ở giữa, các nguồn ở cột phải.
- Widget **"Lộ trình của bạn"** ở `/student` và trang học bài, **cập nhật realtime**.
- Hiển thị số lượt hỏi còn lại trong ngày. Không đè lên `FloatingChatBubble`. Ẩn hoàn toàn khi `QuizIntegrityGuard` đang hoạt động. Dùng được trên điện thoại.
- **Admin** (mục mới trong `/admin`): thống kê AI gồm số lượt/ngày theo chức năng, token, tỷ lệ lỗi, độ trễ TB và tỷ lệ 👍/👎 (lấy từ `AI_Usage_Logs`). Có thể chỉnh hạn mức/ngày và bật/tắt AI theo khóa.

### 6.2. Thứ tự làm trong tuần 12
| Ngày | Track A | Track B |
| :-- | :-- | :-- |
| T2 19/10 | Schema `Lesson_Topics`, giao diện gắn chủ đề cho bài | 12.1 mức thành thạo + consumer `ai.adaptive` |
| T3 20/10 | Widget Lộ trình, chấp nhận/bỏ qua, realtime | 12.1 xếp hạng, vòng đời, push realtime |
| T4 21/10 | Giao diện duyệt tóm tắt trong LessonModal | 12.2 khung tác vụ + 12.3 tóm tắt/ghi chú |
| T5 22/10 | lms-api `ai-drafts` + hộp thoại AI trong QuizBuilder | 12.4 sinh câu hỏi (theo ma trận) + kiểm tra |
| T6 23/10 | Giao diện ôn flashcard + bài luyện tập | 12.5 sinh thẻ, SM-2, job nhắc ôn |
| T7 24/10 | 12.6 Panel trợ lý, trang `/assistant`, thống kê AI cho Admin | Tích hợp, unit test (SM-2, mastery, validator) |
| CN 25/10 | **Demo tổng 3 tuần, cập nhật KeHoach/SRS/ARCHITECTURE** | |

### 6.3. Hoàn thành tuần 12 khi
1. SV làm sai nhiều câu chủ đề X. Chấm xong thì widget Lộ trình **tự đổi** sang gợi ý ôn Bài 3, tài liệu Y (trang 12) và 5 câu luyện tập.
2. SV bấm vào gợi ý rồi hoàn thành bài: gợi ý tự chuyển sang `DONE`.
3. Giảng viên tạo tóm tắt AI, thấy tiến độ realtime, sửa rồi Duyệt. SV thấy tóm tắt trong trang học bài.
4. Giảng viên sinh 10 câu theo ma trận: các câu vào quiz nháp có badge AI và nguồn. Câu không hợp lệ bị loại kèm lý do. Giảng viên công bố thủ công.
5. SV tạo flashcard, ôn với 4 mức đánh giá, `next_review_at` thay đổi đúng theo SM-2.
6. Admin xem được số lượt AI, tỷ lệ lỗi và đánh giá 👍/👎.

---

## 7. Tổng hợp thay đổi schema (Prisma, dùng `db:push`)

| Tuần | Bảng / Enum | Thay đổi |
| :-: | :-- | :-- |
| 10 | `Activity_Logs` | + `event_id @unique`, `course_id`, `actor_role`, `source`; 2 index mới |
| 10 | `Learning_Daily_Stats` | **Mới** |
| 10 | `Student_Course_Metrics` | **Mới** |
| 10 | `ParsedStatus` | + `PROCESSING` |
| 10 | `Course_Materials` | + `chunk_count`, `parse_error`, `indexed_at` |
| 10 | `Vector_Store_Chunks` | `material_id` thành optional; + `lesson_id`, `course_id`, `source_type`, `page`, `embedding_model` |
| 11 | `Student_Course_Metrics` | + `dropout_risk`, `performance_risk`, `risk_level`, `risk_factors`, `risk_updated_at`, `projected_completion` |
| 11 | `AI_Analytics_Predictions` | + `performance_risk_score`, `model_version`, `features`, `top_factors`; index |
| 11 | `Risk_Interventions` | **Mới** |
| 11 | `AI_Tutor_Conversations` / `AI_Tutor_Messages` | + `lesson_id`, `updated_at` / + `feedback`, `feedback_comment`, `latency_ms`, `model`, `status` |
| 11 | `AI_Usage_Logs` | **Mới** |
| 11 | `Courses` | + `ai_enabled` |
| 12 | `Lesson_Topics`, `Student_Topic_Mastery`, `AI_Generated_Contents` | **Mới** |
| 12 | `Adaptive_Learning_Paths` | + `item_type`, `item_id`, `reason_code`, `priority`, `expires_at`, `completed_at`; `recommended_lesson_id` thành optional; `RecommendationStatus` + `DONE`, `EXPIRED` |
| 12 | `Flashcards` | + `repetitions`, `last_reviewed_at`, `source_content_id`; index |
| 12 | `Lessons` | + `summary_source`, `summary_updated_at` |

---

## 8. Danh mục sự kiện

### 8.1. Sự kiện học tập (RabbitMQ `learning.events`)
| event_type | Nguồn | Khi nào | Lưu `Activity_Logs` |
| :-- | :-- | :-- | :-: |
| `LOGIN` | lms-api | Đăng nhập thành công | ✔ |
| `COURSE_VIEW` | web (whitelist) | Mở trang khóa học, chống trùng 30 phút | ✔ |
| `COURSE_ENROLL` / `COURSE_DROP` | lms-api | Ghi danh / bị xóa khỏi khóa | ✔ |
| `LESSON_VIEW` | lms-api | SV mở bài, chống trùng 30 phút | ✔ |
| `LESSON_COMPLETE` | lms-api | Hoàn thành bài | ✔ |
| `VIDEO_WATCH` | lms-api | Heartbeat có thêm số giây xem mới | ✖ (chỉ cộng daily stats) |
| `MATERIAL_OPEN` | web (whitelist) | Mở tài liệu, chống trùng 10 phút | ✔ |
| `PRESENCE_PING` | collab-service | Mỗi 60 giây khi SV đang học thật | ✖ (dùng tính phút học thực) |
| `QUIZ_START` / `QUIZ_SUBMIT` / `QUIZ_GRADED` | lms-api, code-worker | Bắt đầu / nộp / có điểm cuối | ✔ |
| `ASSIGNMENT_SUBMIT` / `ASSIGNMENT_EDIT` / `ASSIGNMENT_GRADED` | lms-api | Nộp / sửa bài / chấm | ✔ |
| `GRADE_RECORDED` | lms-api | Nhập hoặc sửa điểm trong sổ điểm | ✔ |
| `MESSAGE_SENT`, `TASK_DONE`, `WHITEBOARD_SAVED`, `POLL_VOTED`, `MEETING_JOINED` | collab-service | Hoạt động cộng tác | ✔ |
| `AI_TUTOR_ASK`, `AI_SEARCH` | ai-service | Tuần 11 | ✔ |
| `FLASHCARD_REVIEW`, `RECOMMENDATION_SHOWN/CLICKED/SKIPPED` | ai-service, web | Tuần 12 | ✔ |
| `content.material.*`, `content.lesson.*` | lms-api | Thay đổi nội dung (dùng cho ingestion) | ✖ |

### 8.2. Sự kiện realtime (Socket.IO, qua `collab:sync`)
| Event | Room | Phát từ | Tuần |
| :-- | :-- | :-- | :-: |
| `notification:new` | `user:<id>` | lms-api, collab, ai-service | 10 |
| `analytics:presence` | `course:<id>:staff` | collab-service (15 giây, khi có thay đổi) | 10 |
| `analytics:student_updated` / `analytics:course_kpi` / `analytics:activity` | `course:<id>:staff` | analytics-service (gộp 5 giây) | 10 |
| `analytics:me_updated` | `user:<id>` | analytics-service | 10 |
| `material:index_status` | `course:<id>:staff` | ai-service | 10 |
| `risk:updated` | `course:<id>:staff` | ai-service | 11 |
| SSE `sources` / `token` / `done` / `error` | HTTP stream | ai-service | 11 |
| `recommendations:updated` / `ai:job_updated` | `user:<id>` | ai-service | 12 |

---

## 9. Cấu hình môi trường và AI proxy

Thêm vào `.env` ở thư mục gốc và `.env.example` (**chỉ điền key trong `.env`. File này đã nằm trong gitignore. Không dán key vào chat hay commit**):
```env
# Analytics & AI services
ANALYTICS_PORT=5003
NEXT_PUBLIC_ANALYTICS_URL=http://localhost:5003/api
AI_SERVICE_PORT=8000
NEXT_PUBLIC_AI_URL=http://localhost:8000/api/ai
INTERNAL_SERVICE_TOKEN=            # chuỗi ngẫu nhiên dài, dùng giữa các service

# LLM – provider chính: proxy Gemini CLI (OpenAI-compatible)
LLM_BASE_URL=https://gcli.ggchan.dev/v1
PROXY_API_KEY=
# LLM – dự phòng: gọi Gemini trực tiếp qua endpoint OpenAI-compatible của Google
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
GEMINI_API_KEY=
LLM_MODEL_CHAT=                    # lấy từ GET /v1/models, ví dụ một model "flash"
LLM_MODEL_FAST=                    # model nhỏ, dùng viết lại câu hỏi và các tác vụ nhẹ
LLM_TIMEOUT_SECONDS=60

# Embedding chạy local (không phụ thuộc proxy, không tốn lượt)
EMBEDDING_PROVIDER=local
EMBEDDING_MODEL=intfloat/multilingual-e5-large   # máy yếu thì dùng sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
QDRANT_COLLECTION=lms_chunks

# Hạn mức
AI_TUTOR_DAILY_LIMIT=50
AI_TUTOR_RATE_PER_10MIN=20
```
- **Vì sao embedding chạy local:**
  - Proxy Gemini CLI thường không có endpoint embeddings.
  - Chạy local thì kết quả ổn định, không bị giới hạn lượt và hỗ trợ tiếng Việt tốt (multilingual-e5).
  - Ngày đầu tuần 10 vẫn gọi thử `POST /v1/embeddings` qua proxy. Nếu proxy có hỗ trợ thì giữ làm lựa chọn phụ.
  - Đổi model embedding thì **phải index lại** toàn bộ, vì kích thước vector thay đổi. Tên model được lưu trong `Vector_Store_Chunks.embedding_model`.
- **Proxy là dịch vụ miễn phí công cộng** (không cam kết hạn mức hay độ ổn định, dữ liệu đi qua bên thứ ba), nên:
  1. Không gửi thông tin cá nhân của SV.
  2. Luôn có provider dự phòng là `GEMINI_API_KEY` trực tiếp.
  3. Có hạn mức và cache.
  4. Hôm bảo vệ phải có video demo dự phòng (dòng 7 của bảng dự phòng).

---

## 10. Rủi ro và phương án

| Rủi ro | Phương án |
| :-- | :-- |
| Proxy bị giới hạn lượt hoặc ngừng hoạt động | Retry + circuit breaker, chuyển sang Gemini trực tiếp. Search, dashboard và risk không phụ thuộc LLM nên vẫn chạy. |
| Model embedding nặng hoặc tải lâu trên Windows | Dùng MiniLM (384 chiều, khoảng 120MB). Tải sẵn khi build Docker. |
| Python 3.14 thiếu wheel | Dùng venv `py -3.13` hoặc Docker `python:3.12-slim`. |
| Ít dữ liệu thật để demo | Dùng script seed dữ liệu demo theo các kiểu SV (gắn cờ `is_demo`). Đánh giá mô hình chỉ dùng OULAD. |
| Mô hình huấn luyện trên OULAD chạy không tốt với LMS | Dùng feature dạng phân vị trong khóa. Có cơ chế "chưa đủ dữ liệu", ngưỡng lấy từ model card. Lý do cảnh báo dựa trên luật để giảng viên luôn hiểu vì sao. |
| Bị trễ tiến độ | Cắt P2 rồi tới P1. Thứ tự giữ: AI Tutor, Risk, Dashboard, sau đó tới Recommendation và Generation. |
| Thay đổi schema làm hỏng chức năng cũ | Chỉ thêm trường hoặc đổi sang optional. Chạy `npm test` của lms-api và web trước khi merge mỗi nhánh. |

---

## 11. Các quyết định cần bạn xác nhận trước khi code

1. **analytics-service tách thành service riêng (cổng 5003)** như sơ đồ kiến trúc (**khuyến nghị**). Phương án thay thế là chạy như một worker trong lms-api (giống `worker:code`): nhanh hơn nhưng không đúng sơ đồ microservice.
2. **Embedding chạy local (multilingual-e5)** (**khuyến nghị**), hay dùng Gemini embedding (cần `GEMINI_API_KEY` trực tiếp, vì proxy có thể không hỗ trợ).
3. **Sinh viên không thấy điểm nguy cơ của chính mình**, chỉ nhận nhắc nhở và lộ trình gợi ý (**khuyến nghị**).
4. **Phân công:** Tuấn và Tiếp ai nhận Track A (Node/Web/Realtime), ai nhận Track B (Python/AI)?
5. Tên model cụ thể trên proxy: cần chạy `GET /v1/models` bằng key của bạn vào ngày đầu tuần 10.

**Quy ước nhánh Git:** `feat/w10-learning-events`, `feat/w10-analytics-dashboard`, `feat/w10-ai-ingestion`, `feat/w11-ai-tutor`, `feat/w11-risk-model`, `feat/w12-adaptive`, `feat/w12-ai-generation`. Mỗi hạng mục P0 là 1 PR có test.
