# Hỏi đáp chuẩn bị báo cáo final

Đường dẫn tính từ thư mục gốc repo, `file:dòng` để mở nhanh trong editor.

---

### 1. Mỗi dịch vụ chạy ở cổng nào? Chỉ file cấu hình.

| Dịch vụ | Cổng | Biến | Chỗ đọc trong code |
| --- | --- | --- | --- |
| api-gateway | 8080 | `GATEWAY_PORT` / `PORT` | `services/api-gateway/src/config.ts:46` |
| lms-api | 4000 | `PORT` | `services/lms-api/src/index.ts:7` |
| collab-service (REST + Socket.IO) | 5002 | `COLLAB_PORT` / `PORT` | `services/collab-service/src/index.ts:56` |
| analytics-service | 5003 | `ANALYTICS_PORT` / `PORT` | `services/analytics-service/src/env.ts:9` |
| ai-service | 8000 | `AI_SERVICE_PORT` | `services/ai-service/app/config.py:59`, `scripts/run-ai-service.mjs:14` |
| web (Next.js) | 3000 | | `apps/web/package.json` (`next dev -p 3000`) |
| PostgreSQL / Redis / RabbitMQ / Qdrant | 5432 / 6379 / 5672 (UI 15672) / 6333 (gRPC 6334) | | `docker/docker-compose.yml` |

- Giá trị mẫu cho tất cả nằm ở `.env.example` (dòng 26–37, 72).
- Gateway tìm các service phía sau qua `*_SERVICE_URLS`, mặc định `127.0.0.1:<cổng trên>` (`config.ts:38-55`).
- Trên Railway mỗi service đọc `PORT` do nền tảng cấp.

### 2. Lược đồ Prisma đặt ở đâu? Thêm một cột thì làm thế nào?

Lược đồ nằm ở `packages/database/prisma/schema.prisma`. Migration SQL nằm ở `packages/database/prisma/migrations/`. Cả 4 service dùng chung một lược đồ.

Thêm một cột (quy trình trong `docs/db/MIGRATIONS.md`):
1. Thêm field vào model trong `schema.prisma`.
2. Sinh SQL thành thư mục migration mới:
   `npx prisma migrate diff --from-migrations packages/database/prisma/migrations --to-schema-datamodel packages/database/prisma/schema.prisma --shadow-database-url <shadow> --script > .../migrations/<timestamp>_<tên>/migration.sql`
   Nên viết `ADD COLUMN IF NOT EXISTS` để chạy lại không lỗi.
3. Áp dụng: `npm run db:migrate:deploy`. Sinh lại client: `npm run db:generate`.
4. Kiểm tra lược đồ khớp migration: `npm run db:drift` phải báo không lệch.

Không dùng `db push`. ai-service viết SQL tay qua SQLAlchemy, nên nếu nó cần cột mới thì sửa câu query bên Python.

### 3. Hạn của access token và refresh token là bao lâu?

- Access token: **1 giờ** (`JWT_EXPIRES_IN`).
- Refresh token: **7 ngày** (`JWT_REFRESH_EXPIRES_IN`).

Cả hai ở `services/lms-api/src/modules/auth/sessions.ts:17-18`. Hai token ký bằng 2 secret khác nhau, mỗi secret ≥ 32 ký tự, kiểm tra lúc khởi động (`config/auth-secrets.validation.ts`). Token thiết lập lần đầu có hạn 30 phút.

### 4. Thu hồi phiên đăng nhập bằng cách nào? Chỉ chỗ kiểm tra trong code.

Dùng **`token_version`**. Mỗi user có cột `token_version`, JWT mang trường `tv`. Muốn thu hồi thì tăng `token_version` lên 1, mọi token cũ lệch phiên bản nên bị từ chối ở cả 4 service.

- **Hàm thu hồi**: `revokeSessions()` ở `services/lms-api/src/modules/auth/sessions.ts:62`. Nó tăng `token_version`, xóa cache user, gửi `session_revoked` để collab ngắt socket (`collab-service/src/socket/index.ts:62`).
- **Khi nào gọi**: đổi mật khẩu, đặt lại mật khẩu, khóa tài khoản, xóa tài khoản, phát hiện refresh token bị dùng lại (`auth.routes.ts:686, 962, 1374, 1430, 1666, 1746`).
- **Chỗ kiểm tra `tv`**:
  - lms-api: `services/lms-api/src/middlewares/auth.middleware.ts:108`
  - collab REST: `services/collab-service/src/middlewares/auth.middleware.ts:100`
  - collab socket: `services/collab-service/src/socket/index.ts:104`
  - analytics: `services/analytics-service/src/middlewares/auth.ts:52`
  - ai-service: `services/ai-service/app/deps/auth.py:50`
- **Refresh token dùng một lần**: mỗi `jti` được đánh dấu `rt:used:<jti>` trên Redis (`sessions.ts`, `claimRefreshToken`). Dùng lại lần hai thì thu hồi mọi phiên (`auth.routes.ts:1429-1430`).

### 5. Bộ đếm giới hạn tần suất lưu ở đâu? Có mấy nhóm?

Lưu trên **Redis**, cửa sổ cố định (`INCR` + `EXPIRE`).

- **Gateway**: khóa `gw:rl:<nhóm>:<user hoặc ip>` (`services/api-gateway/src/rate-limit.ts:137-139`). Có **4 nhóm**, mặc định mỗi 60 giây:

  | Nhóm | Hạn mức |
  | --- | --- |
  | `general` | 600 |
  | `auth` | 60, luôn đếm theo IP |
  | `ai` | 120 |
  | `upload` | 40 |

  Health check và Socket.IO thuộc nhóm `none`, không đếm. Phân nhóm theo đường dẫn ở `router.ts`. Redis lỗi thì đếm tạm trong bộ nhớ (fail-open).
- **lms-api** có thêm bộ đếm riêng `rl:<tên>:<đối tượng>` cho đăng nhập sai và OTP, gồm 5 quy tắc (`services/lms-api/src/middlewares/rate-limit.ts:110`).
- **AI Tutor** có hạn mức riêng: 20 câu / 10 phút và 50 câu / ngày (khóa `tutor:rate:*`).

### 6. Cấu hình RabbitMQ gồm những gì?

Khai báo dùng chung trong `packages/learning-events/src/topology.ts` (tên exchange và queue ở `events.ts`, `content-events.ts`). Mọi bên publish và consume đều gọi hàm này, nên khai báo idempotent.

| Thành phần | Loại | Binding / ghi chú |
| --- | --- | --- |
| `learning.events` | exchange topic, durable | Khóa định tuyến `activity.<entity>.<event>` và `content.*` |
| `analytics.activity` | queue durable | Nhận `activity.#`, gắn dead-letter exchange `learning.events.dlx` |
| `learning.events.dlx` → `analytics.activity.dlq` | fanout + queue | Sự kiện sai schema |
| `ai.ingest` | queue | Nhận `content.#` (tài liệu, bài học thay đổi) |
| `ai.adaptive` | queue | Nhận `quiz_graded`, `lesson_complete`, `assignment_submit`, `course_enroll` |
| `ai.generate` | queue | Job sinh nội dung AI (gửi qua default exchange) |

- Publisher dùng **confirm channel** và message `persistent` (`publisher.ts`).
- analytics-service đặt `prefetch 200` và chỉ `ack` sau khi ghi DB xong.
- Hạ tầng: image `rabbitmq:3-management-alpine` trong `docker/docker-compose.yml`, kết nối qua `RABBITMQ_URL`.

### 7. Làm sao không đếm trùng sự kiện?

1. Mỗi sự kiện có `event_id` (UUID) sinh lúc phát.
2. Cột `Activity_Logs.event_id` là `@unique` (`schema.prisma`). analytics ghi bằng `INSERT … ON CONFLICT (event_id) DO NOTHING RETURNING event_id` (`services/analytics-service/src/store/activity.ts:16-20`).
3. Chỉ những `event_id` **vừa ghi mới** mới được cộng vào `Learning_Daily_Stats`. Message RabbitMQ giao lại, hoặc sự kiện lms-api đã ghi thẳng khi RabbitMQ lỗi, đều không cộng lần hai (`consumer.ts:70-83`).
4. Hai sự kiện chỉ để đo, không lưu nhật ký:
   - `VIDEO_WATCH`: khóa Redis `evt:seen:<event_id>`, giữ 2 ngày.
   - `PRESENCE_PING`: mỗi phút chỉ tính 1 phút học, dù mở nhiều tab (`activity.ts:64-70`).
5. Sự kiện từ trình duyệt có cửa sổ chống trùng: `COURSE_VIEW` 30 phút, `MATERIAL_OPEN` 10 phút (`packages/learning-events/src/client-events.ts`).

Kết hợp ack sau khi ghi (at-least-once) với ghi idempotent thì mỗi sự kiện được tính đúng một lần.

### 8. Socket.IO chạy nhiều bản thì đồng bộ thế nào?

- Dùng **`@socket.io/redis-adapter`** (`services/collab-service/src/socket/index.ts:45`). Một bản `emit` vào phòng thì adapter publish qua Redis, các bản khác phát tới socket của chúng. Redis lỗi thì tự về chế độ 1 bản.
- Service khác (lms-api, analytics, ai) không giữ socket. Chúng publish `{room, event, data}` lên kênh Redis **`collab:sync`**. Mọi bản collab đều nghe kênh này, nên mỗi bản chỉ phát cho socket của chính nó bằng `io.local.to(room)` (`socket/index.ts:54-59`). Nếu dùng `io.to(room)` thì lệnh đi qua adapter tới cả các bản khác, chạy N bản thì client nhận N lần.
- Trạng thái dùng chung đặt trên Redis:
  - Ai đang học: `presence:course:<id>` (sorted set).
  - Chống gửi push trùng: `push:sent:<id>`.

### 9. Mỗi đoạn tài liệu trong Qdrant lưu những gì?

Collection `lms_chunks`. Mỗi point gồm:

- **id**: `uuid5(source_type:source_id:chunk_index)`, xác định từ nguồn nên xử lý lại thì ghi đè đúng point cũ (`services/ai-service/app/rag/store.py:51`).
- **2 vector có tên**:
  - `dense`: embedding ngữ nghĩa, khoảng cách cosine, số chiều theo model.
  - `sparse`: BM25, có IDF.
- **payload** (`app/rag/ingest.py:109-119`): `course_id`, `lesson_id`, `material_id`, `source_type`, `source_title`, `lesson_title`, `file_url`, `page`, `chunk_index`, `text`.
- Có index keyword trên `course_id`, `lesson_id`, `material_id`, `source_type` để lọc theo quyền (`store.py:25`).
- Bản sao metadata nằm trong bảng Postgres `Vector_Store_Chunks`.
- Đoạn dài 1000 ký tự, chồng lấn 150. Không bao giờ đánh chỉ mục đề quiz hay đáp án.

### 10. Môi trường phát triển dùng e5-large, triển khai dùng MiniLM. Đổi mô hình thì cần làm gì?

1. Đổi `EMBEDDING_MODEL` (`services/ai-service/.env`, hoặc build arg trong `Dockerfile` để image tải sẵn model).
2. **Đổi `QDRANT_COLLECTION`** (ví dụ `lms_chunks_minilm`) hoặc xóa collection cũ. Lý do: e5-large ra 1024 chiều, MiniLM ra 384 chiều, và `ensure_collection` báo lỗi khi lệch số chiều (`app/rag/store.py:59-69`).
3. **Đánh chỉ mục lại**: `POST /internal/reindex` hoặc nút reindex trong `/admin`.
4. **Chỉnh lại ngưỡng cosine** vì mỗi model có thang điểm khác: `RAG_MIN_DENSE` / `RAG_STRONG_DENSE` từ 0,78 / 0,805 (e5) xuống 0,45 / 0,55 (MiniLM). Các ngưỡng `TUTOR_HINT_SIMILARITY`, `QUIZ_DEDUPE_SIMILARITY` cũng hiệu chỉnh trên e5, nên đo lại.
5. Tiền tố `query:` / `passage:` tự bật hay tắt theo tên model có chữ `e5` (`app/rag/embeddings.py:33`), không phải sửa code.

### 11. Đổi nhà cung cấp LLM thì sửa ở đâu?

- Client gọi theo **chuẩn OpenAI-compatible** (`services/ai-service/app/llm/client.py:128-133`). Nhà cung cấp nào có API kiểu OpenAI thì **chỉ cần đổi cấu hình**, không sửa code:
  - `LLM_BASE_URL` + `PROXY_API_KEY` (nhà cung cấp chính).
  - `GEMINI_BASE_URL` + `GEMINI_API_KEY` (dự phòng).
  - `LLM_MODEL_CHAT`, `LLM_MODEL_FAST`, `LLM_MODEL_FALLBACKS`.
  - Các biến này nằm trong `services/ai-service/.env`, định nghĩa ở `app/config.py:72-85`.
- Hoặc Admin đổi trên `/admin` (tab AI): lưu vào bảng `system_settings`, nạp nóng không cần khởi động lại (`app/system_settings.py`, `PUT /api/ai/admin/llm`).
- Kiểm tra sau khi đổi: `npm run ai:check`.
- Nhà cung cấp không theo chuẩn OpenAI thì phải thêm một `Provider` mới trong `client.py`.

### 12. Mô hình dự báo được nạp vào dịch vụ AI thế nào? Huấn luyện lại thì thay mô hình ra sao?

- **Nạp**: `services/ai-service/app/risk/model.py`.
  - Đọc `ml/models/dropout_v1.joblib`, `ml/models/performance_v1.joblib` (mỗi file chứa mô hình đã hiệu chỉnh và ngưỡng cho từng mốc 28/56/84) và `model_card.json`.
  - Nạp lười ở lần dùng đầu và cache lại.
  - **Tự nạp lại khi file đổi**: so `mtime` của file, không cần khởi động lại service.
  - Dự đoán dùng cùng hàm feature với lúc huấn luyện (`ml/features.py`).
- **Huấn luyện lại**:
  1. `python -m ml.build_dataset`
  2. `python -m ml.train`: ghi đè 2 file `.joblib`, `model_card.json`, báo cáo.
  3. Local tự nhận ngay. Bản deploy thì commit `ml/models/` rồi deploy lại, vì `Dockerfile` copy thư mục `ml/` vào image.
  4. Nếu đổi `MODEL_VERSION` (ví dụ sang `v2`, `ml/train.py:75`) thì sửa tên file trong `FILES` ở `model.py`.

### 13. CI gồm mấy job?

**3 job** trong `.github/workflows/ci.yml`, chạy khi push và khi mở pull request. Commit mới trên cùng nhánh sẽ hủy lượt đang chạy.

1. **`node`**: unit test và typecheck cho 3 package (`learning-events`, `quiz-domain`, `ui-semantics`), 4 service Node, web và mobile.
2. **`integration`**: dựng PostgreSQL service, `db:migrate:deploy`, `db:seed`, chạy test route của lms-api.
3. **`python`**: `pip install` rồi `pytest` cho ai-service.

### 14. Thống kê theo ngày dùng múi giờ nào? Cấu hình ở đâu?

- **`Asia/Ho_Chi_Minh` (UTC+7)**, biến `ANALYTICS_TIMEZONE` trong `.env.example:37`, đọc ở `services/analytics-service/src/time.ts:5`.
- Học lúc 23h30 thứ Hai vẫn tính cho thứ Hai. Khóa chống trùng phút học (`localMinuteKey`) và giờ chạy job ban đêm (`ANALYTICS_NIGHTLY_AT`, mặc định `00:30`) cũng theo múi giờ này.
- DB vẫn lưu thời điểm UTC. Cột `Learning_Daily_Stats.date` là ngày theo giờ Việt Nam.
- ai-service cố định UTC+7 (`VN_TZ`) cho hạn mức Tutor theo ngày và giờ nhắc ôn flashcard.

### 15. Chấm bài lập trình chạy mã ở đâu? Giới hạn thời gian và bộ nhớ cấu hình chỗ nào?

- **Chạy ở đâu**: trong **container Docker dùng một lần**, do tiến trình worker riêng (`npm run dev:code-worker`, `services/lms-api/src/workers/code-grading.worker.ts`) tạo ra. lms-api không tự chạy mã.
  - Hàng đợi job nằm trong DB, worker chạy tối đa 2 job cùng lúc (`worker.ts:11`).
  - Sandbox (`sandboxArgs`, `code-runner.service.ts:51-61`): `--network=none`, `--read-only`, `--cap-drop=ALL`, `no-new-privileges`, `--cpus=1`, giới hạn số tiến trình, RAM = swap.
- **Giới hạn theo từng câu hỏi** (giảng viên đặt khi soạn đề), schema ở `packages/quiz-domain/src/index.ts:29-30`:
  - `cpuLimitSeconds`: mặc định 3, tối đa 5.
  - `memoryLimitKb`: mặc định và tối đa 1048576 (1GB).
  - Tối đa 20 test, mã nguồn 64KB, output mỗi test 256KB.
- **Giới hạn cố định** trong `services/lms-api/src/modules/quiz/code-runner.service.ts`:
  - Biên dịch: 90 giây, 2048MB (dòng 9, 134).
  - Chạy mỗi test: `min(10 giây, cpuLimitSeconds × 2)`, RAM theo `memoryLimitKb` (dòng 10, 141).

### 16. Mô tả luồng từ lúc nộp bài kiểm tra đến lúc cập nhật điểm gắn kết.

1. **Nộp bài**: client gọi `POST /api/quizzes/attempts/:id/submit`, Gateway chuyển tới lms-api (`quiz-attempt.routes.ts:222`).
2. **Chấm và ghi điểm**: lms-api chấm tự động, lưu lượt làm và ghi điểm vào cột sổ điểm liên kết với quiz (`attempt.service.ts:149-155`). Câu Code thì chờ worker chấm, câu tự luận chờ giảng viên chấm.
3. **Phát sự kiện**: `QUIZ_SUBMIT` (`quiz-events.ts:35`), và `QUIZ_GRADED` khi đã có điểm cuối (`quiz-events.ts:74-90`). Cả hai lên exchange `learning.events` với khóa `activity.quiz.*`.
4. **analytics nhận** từ queue `analytics.activity` (`consumer.ts`):
   - Ghi `Activity_Logs` (bỏ trùng).
   - Cộng `quiz_submits` vào `Learning_Daily_Stats`.
   - Hẹn tính lại cho cặp sinh viên × khóa, gom 3 giây.
5. **Tính lại** (`metrics/recompute.ts`):
   - Đọc thống kê 14 ngày và các bài tới hạn để có thành phần A (nộp đúng hạn), cùng R, T, C, S.
   - Tính **Engagement Score** (`metrics/engagement.ts`) và điểm TB.
   - Upsert `Student_Course_Metrics`.
6. **Đẩy realtime** qua Redis `collab:sync`, collab chuyển tới client:
   - `analytics:student_updated` và `analytics:course_kpi` cho phòng giảng viên.
   - `analytics:me_updated` cho sinh viên.
7. **Phần song song**:
   - `QUIZ_GRADED` hẹn tính lại nguy cơ: 10 phút sau điểm cuối cùng thì gọi ai-service.
   - Queue `ai.adaptive` cập nhật mức thành thạo và gợi ý lộ trình.

Lưu ý: Engagement chỉ dùng việc **nộp đúng hạn**, không dùng điểm số. Điểm đi vào `avg_score` và mô hình nguy cơ.

### 17. Tách dữ liệu theo kỳ 2014J và GroupKFold theo học phần nhằm tránh lỗi gì? Chỉ code.

Cả hai tránh **rò rỉ dữ liệu (data leakage)**, tức là đánh giá lạc quan hơn thực tế.

- **Test trên kỳ 2014J** (kỳ mới nhất), huấn luyện trên 2013B, 2013J, 2014B: chia theo thời gian, mô phỏng đúng cách dùng thật là học từ quá khứ để dự đoán kỳ mới. Nếu chia ngẫu nhiên, sinh viên cùng kỳ (cùng đề, cùng lịch) nằm ở cả train và test, mô hình "thấy trước" kỳ cần dự đoán.
  - Code: `services/ai-service/ml/build_dataset.py:32-33` (`TRAIN_PRESENTATIONS`, `TEST_PRESENTATIONS`), `ml/train.py:195-202` (`load_split`).
- **GroupKFold theo `code_module`** khi tune và chọn mô hình: fold kiểm định chỉ chứa học phần **chưa có** trong fold huấn luyện. Nhờ vậy mô hình không học thuộc đặc điểm riêng của từng học phần (số bài, lịch nộp, mức click), và điểm CV phản ánh khả năng dùng cho môn mới của LMS.
  - Code: `ml/train.py:79` (`CV_GROUP = "code_module"`), `ml/train.py:207-220` (`GroupKFold`, `GridSearchCV(..., groups=groups)`, `cross_val_predict` out-of-fold).
- Chống rò rỉ thêm:
  - Ngưỡng MEDIUM / HIGH chọn trên dự đoán out-of-fold, không nhìn tập test (`train.py:135`, `236`).
  - Feature chỉ dùng dữ liệu trước mốc dự đoán (`ml/oulad.py:64, 83, 98`).

### 18. Hiệu chỉnh isotonic có làm thay đổi ROC-AUC không?

**Gần như không.** ROC-AUC chỉ phụ thuộc thứ tự xếp hạng, mà isotonic là hàm **đơn điệu không giảm** nên giữ thứ tự. Nó vẫn có thể lệch rất nhẹ vì 2 lý do:

- Isotonic là hàm bậc thang, gộp nhiều điểm khác nhau thành cùng một giá trị. Thứ tự bị hòa nên AUC có thể giảm chút ít.
- `CalibratedClassifierCV(cv=5)` (`ml/train.py:235`) huấn luyện 5 mô hình gốc trên 5 phần dữ liệu rồi lấy trung bình, nên thứ tự cũng hơi khác mô hình gốc.

Số đo thật trên tập test 2014J (`ml/models/model_card.json`): AUC chênh tối đa **0,0006**. Trong khi đó độ tin cậy của xác suất cải thiện rõ, ví dụ bỏ học mốc 28 ngày:
- Brier: 0,232 → 0,151.
- ECE: 0,272 → 0,040.

Hiệu chỉnh dùng để "xác suất 30% thì đúng là khoảng 30%", phục vụ chọn ngưỡng và hiển thị. Nó không nhằm tăng khả năng phân biệt.
