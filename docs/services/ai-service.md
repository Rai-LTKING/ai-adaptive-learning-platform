# AI Service (`services/ai-service`)

Service AI của hệ thống, viết bằng Python. Nó gồm các phần:

- Nạp tài liệu khóa học vào vector DB (RAG) và tìm kiếm ngữ nghĩa.
- AI Tutor trả lời có trích nguồn.
- Mô hình dự đoán nguy cơ bỏ học / trượt môn (huấn luyện trên OULAD).
- Adaptive Learning: mức thành thạo theo chủ đề, gợi ý lộ trình.
- Sinh nội dung bằng LLM: tóm tắt, ghi chú, câu hỏi quiz, ma trận đề, flashcard, bộ luyện tập.
- Ôn tập flashcard theo SM-2, luyện tập cá nhân.
- Trang quản trị AI cho Admin.

Hướng dẫn cài đặt từng bước (venv, khóa API, chọn model LLM, xử lý sự cố) nằm trong [`services/ai-service/README.md`](../../services/ai-service/README.md). Tài liệu này mô tả chức năng và cách hoạt động.

| Mục | Giá trị |
| --- | --- |
| Công nghệ | Python 3.12/3.13, FastAPI + Uvicorn, Pydantic Settings, SQLAlchemy async + `asyncpg`, `aio-pika`, `redis`, `qdrant-client`, `fastembed` (ONNX), LangChain text splitters, OpenAI SDK (API tương thích OpenAI), PyMuPDF / python-docx / python-pptx / BeautifulSoup, scikit-learn + XGBoost + joblib |
| Cổng mặc định | `8000` (`AI_SERVICE_PORT`). Trong Docker tự nhận `$PORT` (Railway) hoặc `7860` (Hugging Face Spaces) |
| Phụ thuộc hạ tầng | PostgreSQL (dùng chung schema Prisma), Qdrant (vector), RabbitMQ (sự kiện), Redis (hạn mức, cache, realtime qua `collab:sync`), LLM (proxy Gemini hoặc Gemini API trực tiếp) |
| Model embedding | Dense `intfloat/multilingual-e5-large` (khoảng 4GB) + sparse `Qdrant/bm25`. Máy yếu có thể dùng `paraphrase-multilingual-MiniLM-L12-v2` |

## 1. Cấu trúc thư mục

| Thư mục / file | Vai trò |
| --- | --- |
| `app/main.py` | Tạo FastAPI app, CORS, header bảo mật, nén GZip (trừ SSE), gắn router. Khi khởi động: nạp cấu hình LLM từ DB, tải sẵn model embedding, tạo collection Qdrant, chạy 3 consumer RabbitMQ và vòng nhắc ôn flashcard |
| `app/config.py`, `app/envfile.py` | Cấu hình: `.env` gốc → `services/ai-service/.env` (đè lên) → biến môi trường. Đổi `.env` có hiệu lực ở request kế tiếp |
| `app/system_settings.py` | Hạn mức AI và cấu hình LLM do Admin chỉnh, lưu bảng `system_settings`, nạp nóng |
| `app/deps/` | Xác thực JWT, quyền truy cập khóa học (cùng quy tắc với lms-api) |
| `app/rag/` | Trích văn bản, chia đoạn, embed, lưu Qdrant, truy xuất hybrid, đánh chỉ mục lại |
| `app/tutor/` | AI Tutor: hội thoại, prompt, điều kiện dùng, chế độ gợi ý |
| `app/risk/` | Dựng feature từ dữ liệu LMS, nạp mô hình, quy tắc mức nguy cơ, tính và lưu nguy cơ |
| `app/adaptive/` | Mức thành thạo, xếp hạng gợi ý |
| `app/generation/` | Khung sinh nội dung (registry, job, nguồn, kiểm tra cấu trúc) và 6 loại nội dung trong `kinds/` |
| `app/flashcards/`, `app/practice/` | Flashcard SM-2, luyện tập cá nhân |
| `app/llm/client.py` | Gọi LLM: model chính / phụ / dự phòng, mức suy luận, timeout, stream |
| `app/consumers/` | Consumer `ai.ingest`, `ai.adaptive`, `ai.generate` |
| `app/events.py`, `app/realtime.py`, `app/usage.py` | Phát sự kiện học tập, đẩy realtime, ghi `AI_Usage_Logs` |
| `app/routes/` | REST API (mục 7) |
| `ml/` | Tải và xử lý OULAD, bộ feature dùng chung, huấn luyện. Mô hình đã huấn luyện nằm trong `ml/models/`, báo cáo trong `ml/reports/` |
| `eval/eval_retrieval.py` | Đánh giá chất lượng truy xuất |
| `scripts/use_model.py`, `scripts/check_llm.py` | Chọn và kiểm tra model LLM (`npm run ai:model`, `npm run ai:check`) |
| `tests/` | Pytest cho RAG, tutor, risk, adaptive, flashcard, sinh câu hỏi, bảo mật, ML |

## 2. RAG: nạp tài liệu và tìm kiếm

### Nạp tài liệu (ingest)
1. lms-api phát `content.material.created` / `content.lesson.updated` / `content.material.reindex`… vào exchange `learning.events`. Queue `ai.ingest` (khóa `content.#`) nhận các sự kiện này.
2. Tài liệu chuyển `PROCESSING`. Service tải tệp (tối đa 30MB, 300 trang), trích văn bản từ PDF, DOCX, PPTX, HTML bài học, rồi chia đoạn 1000 ký tự, chồng lấn 150.
3. Mỗi đoạn được embed 2 kiểu: dense (e5) và sparse (BM25). Toàn bộ point cũ của tài liệu trong Qdrant (collection `lms_chunks`) được thay mới, metadata lưu vào bảng `Vector_Store_Chunks`.
4. Kết thúc với trạng thái `PROCESSED` hoặc `FAILED`. Mỗi lần đổi trạng thái được đẩy realtime tới giảng viên (`course:<id>:staff`).
5. Xóa tài liệu, bài học, khóa học thì xóa point tương ứng.

Chỉ đánh chỉ mục tài liệu và nội dung bài học, **không bao giờ** đánh chỉ mục đề quiz hay đáp án.

### Truy xuất (hybrid search)
- Chạy song song dense (ngữ nghĩa) và BM25 (từ khóa), gộp bằng Reciprocal Rank Fusion (`k = 60`) trong code để giữ điểm cosine của nhánh dense.
- Luôn lọc theo các khóa người dùng được phép xem. Đoạn thuộc bài đang học được ưu tiên ×1,15.
- Ngưỡng liên quan: không có đoạn nào đạt cosine `RAG_MIN_DENSE` (0,78) thì coi như tài liệu không có câu trả lời. Đoạn có điểm thấp hơn đoạn tốt nhất quá `RAG_TAIL_GAP` (0,03) bị cắt, trừ khi đứng top 2 của BM25.
- Semantic Search (`GET /api/ai/search`) dùng cùng cơ chế, trả về đoạn trích kèm bài học / tài liệu nguồn.

## 3. AI Tutor

- Hội thoại theo khóa (có thể gắn bài đang học). Mỗi câu hỏi chạy trong tác vụ nền và trả về dạng **SSE** (`status` → `token`… → kết thúc). Sinh viên đóng panel giữa chừng thì câu trả lời vẫn được lưu.
- Quy trình: viết lại câu hỏi theo ngữ cảnh 6 lượt gần nhất (model phụ) → truy xuất tối đa 6 đoạn → model chính trả lời, chỉ dựa trên tài liệu, kèm trích dẫn nguồn.
- Ba chế độ trả lời:
  - **Bình thường**: trả lời có dẫn nguồn.
  - **Không có nguồn**: tài liệu không có nội dung liên quan thì trả lời cố định "không tìm thấy trong tài liệu", không bịa.
  - **Gợi ý**: câu hỏi gần như chép đề một bài tập chưa tới hạn (cosine ≥ 0,895 và đủ 8 từ khóa đặc trưng) thì chỉ gợi ý hướng làm, không giải hộ. Giảng viên luôn được trả lời đầy đủ.
- Điều kiện dùng: khóa bật AI, sinh viên không đang làm quiz của khóa, câu hỏi tối đa 2000 ký tự, tối đa 20 câu / 10 phút và 50 câu / ngày (giờ Việt Nam, Admin chỉnh được). Giảng viên và Admin không giới hạn theo ngày.
- Sinh viên chấm câu trả lời hữu ích / không hữu ích (`/messages/:id/feedback`). Mỗi câu hỏi phát sự kiện `AI_TUTOR_ASK`.
- Không gửi họ tên, email, MSSV của sinh viên lên LLM.

## 4. Mô hình dự đoán nguy cơ

### Dữ liệu và huấn luyện (`ml/`)
- Dữ liệu: **OULAD** (Open University Learning Analytics Dataset, Kuzilek et al., 2017, CC BY 4.0). Học kỳ huấn luyện 2013B, 2013J, 2014B; học kỳ kiểm thử 2014J.
- Hai nhãn:
  - `dropout` (bỏ học): sinh viên rút khỏi học phần sau mốc.
  - `performance_risk` (trượt môn): `Fail` so với `Pass` / `Distinction`, bỏ sinh viên đã rút.
- Dự đoán tại 3 mốc: ngày 28, 56, 84 kể từ khi học. Mỗi mốc chỉ dùng dữ liệu trước mốc.
- 15 feature hành vi, không dùng thông tin nhân khẩu học: tỉ lệ ngày học, xu hướng hoạt động, số ngày chưa học, tỉ lệ nộp bài, tỉ lệ nộp trễ, điểm TB, xu hướng điểm, số ngày đăng ký trước, độ đa dạng tài nguyên, có bài tới hạn / có điểm, và 4 feature xếp hạng so với lớp (số sự kiện, ngày học, độ gần đây, điểm TB). Cùng một hàm `ml/features.py` dùng cho cả huấn luyện và dự đoán.
- So sánh Logistic Regression, Random Forest, HistGradientBoosting, XGBoost. Tune bằng GroupKFold theo học phần, chọn theo quy tắc 1-SE, hiệu chỉnh xác suất bằng isotonic. Kết quả: cả 6 mô hình đều chọn **Logistic Regression**.
- Ngưỡng: `MEDIUM` là ngưỡng cao nhất còn giữ Recall ≥ 0,80, `HIGH` là ngưỡng cao nhất còn giữ Recall ≥ 0,50 (trên dự đoán out-of-fold).

Kết quả trên tập kiểm thử 2014J (`ml/models/model_card.json`):

| Nhãn | Mốc | ROC-AUC | PR-AUC | Precision | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- |
| Bỏ học | 28 | 0,664 | 0,307 | 0,271 | 0,689 | 0,389 |
| Bỏ học | 56 | 0,697 | 0,316 | 0,246 | 0,711 | 0,365 |
| Bỏ học | 84 | 0,701 | 0,265 | 0,188 | 0,817 | 0,306 |
| Trượt môn | 28 | 0,737 | 0,513 | 0,380 | 0,795 | 0,515 |
| Trượt môn | 56 | 0,808 | 0,658 | 0,488 | 0,731 | 0,585 |
| Trượt môn | 84 | 0,835 | 0,713 | 0,487 | 0,791 | 0,603 |

Precision / Recall / F1 tính tại ngưỡng `MEDIUM`. Báo cáo đầy đủ: `services/ai-service/ml/reports/risk_models.md` và `oulad_dataset.md`.

### Áp dụng cho LMS (`app/risk/`)
- `features_lms.py` dựng số liệu của khóa LMS theo đúng định nghĩa OULAD. Click VLE ứng với sự kiện trong `Learning_Daily_Stats`, bài đánh giá ứng với bài tập + quiz có hạn, điểm ứng với `Grades`, 6 loại tài nguyên (bài học, video, tài liệu, quiz, bài tập, hoạt động nhóm).
- Chọn mô hình của mốc gần nhất với số ngày sinh viên đã học.
- **Chưa đủ dữ liệu** (sinh viên học dưới 7 ngày hoặc khóa mới chạy dưới 7 ngày) thì không đưa ra mức (`INSUFFICIENT`).
- Mức `HIGH` nếu một trong hai xác suất vượt ngưỡng high, `MEDIUM` nếu vượt ngưỡng medium. Có thêm mức sàn theo quy tắc nghiệp vụ.
- Chống đổi mức liên tục: tăng mức thì cập nhật ngay, giảm mức chỉ khi xác suất thấp hơn ngưỡng 0,05 trong 2 lần tính liên tiếp.
- Cảnh báo giảng viên (`AI_ALERT`) chỉ khi mức tăng, gộp một thông báo cho cả lớp. Cùng một sinh viên 7 ngày mới báo lại, trừ khi mức tiếp tục tăng.
- Kèm tối đa 3 lý do tiếng Việt từ các chỉ số lệch nhiều nhất so với lớp (ví dụ "9 ngày chưa vào học", "Nộp trễ 2/3 bài") và dự báo % hoàn thành. Không đưa xác suất thô.
- Kết quả ghi vào `Student_Course_Metrics` (cột risk) kèm lịch sử. Dashboard nhận sự kiện `risk:updated` realtime. **Sinh viên không bao giờ thấy mức hay xác suất nguy cơ của mình.**
- Được gọi bởi analytics-service qua `POST /internal/risk/recompute`: job ban đêm, nút "Tính lại", và 10 phút sau đợt chấm điểm cuối.

## 5. Adaptive Learning

### Mức thành thạo theo chủ đề
Bằng chứng là mỗi câu trả lời đã chấm xong của quiz mà sinh viên đã được xem điểm:

```
r = điểm đạt / điểm tối đa của câu          (chấm một phần tính một phần)
w = 0,5 ^ (số ngày đã qua / 14)             (bán rã 14 ngày; bài luyện tập cá nhân nhân thêm 0,5)
mastery = (Σ w·r + 1) / (Σ w + 2)           (làm mượt Bayes: chưa có bằng chứng = 0,5)
```

Đơn vị kiến thức là chủ đề gắn với câu hỏi. Câu chưa gắn chủ đề thì dùng bài học của quiz.

### Gợi ý lộ trình
```
score = 0,35·urgency + 0,30·need + 0,20·sequence + 0,15·peer_success
```

| Yếu tố | Cách tính |
| --- | --- |
| `urgency` | `1 − giờ còn lại / 72` cho bài tập / quiz sắp hết hạn mà chưa nộp |
| `need` | `1 − mastery` của chủ đề / bài liên quan |
| `sequence` | 1 nếu là bài kế tiếp chưa học hoặc bài trước cần ôn lại |
| `peer_success` | Tỉ lệ bạn cùng khóa đạt điểm TB ≥ 7 trong số người đã học bài đó. Dưới 5 người thì bỏ yếu tố này và chia lại trọng số |

- Lý do hiển thị theo mẫu cố định, không gọi LLM: `DEADLINE`, `REMEDIATE`, `PRACTICE`, `NEXT`, `REVIEW_FLASHCARDS`.
- Vòng đời gợi ý (`adaptive_learning_paths`): `PENDING` → `ACCEPTED` (sinh viên bấm) → `DONE` (tự chuyển khi nộp bài, hoàn thành bài hoặc chủ đề đã vững). `SKIPPED` thì 3 ngày không gợi ý lại. Quá hạn hoặc không còn phù hợp thì `EXPIRED`.
- Queue `ai.adaptive` nhận `quiz_graded`, `lesson_complete`, `assignment_submit`, `course_enroll` rồi tính lại, gom 30 giây cho cùng sinh viên × khóa. Hiển thị gợi ý phát `RECOMMENDATION_SHOWN`. Bấm hoặc bỏ qua thì web gửi `RECOMMENDATION_CLICKED` / `RECOMMENDATION_SKIPPED` qua lms-api.

## 6. Sinh nội dung bằng AI

| Loại | Ai xem kết quả | Mô tả |
| --- | --- | --- |
| `SUMMARY` | Giảng viên duyệt rồi mới công bố | Tóm tắt bài học (map-reduce trên nội dung bài và tài liệu đính kèm). Duyệt xong mới ghi vào `Lessons.summary` kèm hash nguồn để biết khi nào tóm tắt đã cũ |
| `NOTES` | Cả khóa | Ghi chú ôn tập của bài |
| `QUIZ_DRAFT` | Giảng viên | Câu hỏi quiz nháp. Câu giống câu đã có (cosine ≥ 0,92) bị loại. Giảng viên chọn câu nào thì lms-api thêm vào quiz |
| `QUIZ_BLUEPRINT` | Giảng viên | Ma trận đề kèm câu hỏi theo chủ đề và mức độ |
| `FLASHCARD_SET` | Cả khóa | Bộ thẻ ôn tập, sinh viên thêm vào bộ thẻ của mình |
| `PRACTICE_SET` | Giảng viên | Bộ câu luyện tập |

- API chỉ tạo job `QUEUED` rồi gửi `{job_id}` vào queue bền vững `ai.generate`, nên job không mất khi service khởi động lại. Tối đa 2 job chạy cùng lúc. RabbitMQ lỗi thì chạy trực tiếp.
- Kết quả cache theo hash văn bản nguồn và phiên bản prompt (đổi prompt thì đổi version). Nội dung LLM trả về được kiểm tra cấu trúc bằng Pydantic. Bản giảng viên sửa cũng được kiểm tra trước khi duyệt.
- Hạn mức: 20 lượt tạo / sinh viên / ngày (Admin chỉnh được). Mọi lượt gọi LLM ghi vào `AI_Usage_Logs`.

## 7. Flashcard và luyện tập

- **SM-2** (tính ở server): nút Again / Hard / Good / Easy tương ứng q = 1 / 3 / 4 / 5.
  - q < 3: lặp lại từ đầu, khoảng cách 1 ngày, tăng số lần quên.
  - q ≥ 3: khoảng cách 1 ngày → 6 ngày → `round(khoảng cũ × EF)`.
  - `EF' = max(1,3; EF + 0,1 − (5 − q)·(0,08 + (5 − q)·0,02))`, EF khởi đầu 2,5.
- Mỗi ngày lúc 19:00 (giờ Việt Nam) nhắc sinh viên có thẻ đến hạn ôn, mỗi người 1 lần / ngày. Ôn thẻ phát `FLASHCARD_REVIEW`.
- **Luyện tập cá nhân** (mở từ gợi ý `PRACTICE`): chấm ngay, không vào sổ điểm, không tính tiến độ khóa. Câu hỏi lấy từ ngân hàng đề của khóa (bỏ câu đang nằm trong quiz còn mở để không lộ đề), thiếu thì lấy từ bộ `PRACTICE_SET` do AI soạn, ưu tiên câu sinh viên chưa gặp gần đây. Sinh viên báo được câu sai. Kết quả tính vào mastery với trọng số 0,5.

## 8. REST API

Client gọi qua Gateway, nhóm rate limit `ai`. `/internal/*` chỉ dành cho service khác, yêu cầu header `X-Internal-Token` bằng `INTERNAL_SERVICE_TOKEN`.

| Method | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/health`, `/api/ai/health` | công khai | Trạng thái DB, Qdrant, model embedding (`loading` / `ready` / `error`), LLM đã cấu hình chưa |
| GET | `/api/ai/search` | đăng nhập | Semantic Search trong các khóa được phép xem |
| GET | `/api/ai/tutor/status` | đăng nhập | Có dùng được Tutor không, hạn mức còn lại |
| GET / POST | `/api/ai/tutor/conversations` | đăng nhập | Danh sách / tạo hội thoại |
| GET / DELETE | `/api/ai/tutor/conversations/{id}` | chủ hội thoại | Xem / xóa hội thoại |
| POST | `/api/ai/tutor/conversations/{id}/messages` | chủ hội thoại | Gửi câu hỏi, nhận câu trả lời dạng SSE |
| POST | `/api/ai/tutor/messages/{id}/feedback` | chủ hội thoại | Đánh giá câu trả lời |
| GET | `/api/ai/mastery` | đăng nhập | Mức thành thạo theo chủ đề |
| GET | `/api/ai/recommendations` | đăng nhập | Gợi ý lộ trình |
| POST | `/api/ai/recommendations/{id}/accept`, `/skip` | đăng nhập | Nhận / bỏ qua gợi ý |
| POST | `/api/ai/lessons/{id}/suggest-topics` | GV | Gợi ý chủ đề kiến thức cho bài học |
| POST | `/api/ai/generate` | theo loại | Tạo job sinh nội dung |
| GET | `/api/ai/jobs/{id}` | theo loại | Trạng thái và kết quả job |
| GET | `/api/ai/contents` | theo loại | Nội dung AI của bài học / khóa |
| POST | `/api/ai/jobs/{id}/approve`, `/reject` | GV | Duyệt (có thể sửa trước) / từ chối bản nháp |
| GET | `/api/ai/lessons/{id}/summary-status` | đăng nhập | Bài học đã có tóm tắt được duyệt chưa |
| GET / POST | `/api/ai/flashcards` | đăng nhập | Thẻ của mình / thêm thẻ |
| POST | `/api/ai/flashcards/from-set` | đăng nhập | Thêm cả bộ thẻ AI vào bộ của mình |
| POST | `/api/ai/flashcards/{id}/review` | đăng nhập | Chấm một lần ôn (SM-2) |
| DELETE | `/api/ai/flashcards/{id}` | đăng nhập | Xóa thẻ |
| GET / POST | `/api/ai/practice` | đăng nhập | Phiên luyện tập của mình / tạo phiên mới |
| GET | `/api/ai/practice/{id}` | đăng nhập | Chi tiết phiên |
| POST | `/api/ai/practice/{id}/submit`, `/report` | đăng nhập | Nộp bài / báo câu hỏi sai |
| GET | `/api/ai/admin/stats?days=14` | Admin | Thống kê sử dụng AI (1–90 ngày) |
| GET / PUT | `/api/ai/admin/settings` | Admin | Hạn mức AI |
| GET / PUT | `/api/ai/admin/llm` | Admin | Cấu hình LLM (base URL, key, model, mức suy luận, timeout), nạp nóng |
| POST | `/api/ai/admin/llm/reset`, `/llm/models`, `/llm/test` | Admin | Về mặc định, liệt kê model của proxy, gửi thử |
| POST / DELETE | `/api/ai/admin/llm/presets[/{id}]`, `/llm/presets/{id}/activate` | Admin | Preset cấu hình LLM dự phòng |
| GET / POST | `/api/ai/admin/reindex` | Admin | Trạng thái / chạy đánh chỉ mục lại toàn bộ |
| POST | `/internal/ingest/materials/{id}`, `/internal/ingest/lessons/{id}` | nội bộ | Nạp một tài liệu / bài học |
| POST | `/internal/reindex` | nội bộ | Đánh chỉ mục lại (dữ liệu có từ trước khi cài ai-service) |
| POST | `/internal/flashcards/remind` | nội bộ | Chạy nhắc ôn flashcard ngay |
| POST | `/internal/risk/recompute` | nội bộ | Tính lại nguy cơ (`course_id`, `user_ids` tùy chọn) |
| GET | `/internal/risk/model` | nội bộ | Thông tin mô hình đang dùng |

## 9. Giao tiếp với service khác

| Kênh | Hướng | Nội dung |
| --- | --- | --- |
| RabbitMQ queue `ai.ingest` (khóa `content.#`) | lms-api → ai | Tài liệu / bài học / khóa học thay đổi |
| RabbitMQ queue `ai.adaptive` | lms-api → ai | Điểm quiz, hoàn thành bài, nộp bài tập, ghi danh |
| RabbitMQ queue `ai.generate` | ai → ai | Job sinh nội dung |
| RabbitMQ exchange `learning.events` | ai → analytics | `AI_TUTOR_ASK`, `AI_SEARCH`, `FLASHCARD_REVIEW`, `RECOMMENDATION_SHOWN` |
| HTTP `/internal/risk/recompute` | analytics → ai | Tính nguy cơ |
| Redis `collab:sync` | ai → collab → client | Trạng thái xử lý tài liệu, `risk:updated`, thông báo |
| PostgreSQL dùng chung | ai ↔ lms-api | ai-service ghi `AI_Generated_Contents`, lms-api đọc khi giảng viên thêm câu AI vào quiz |

## 10. Biến môi trường chính

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `DATABASE_URL`, `JWT_SECRET` | bắt buộc | Dùng chung với các service Node |
| `INTERNAL_SERVICE_TOKEN` | rỗng | Token cho `/internal/*` |
| `AI_SERVICE_PORT` | `8000` | Cổng khi chạy local |
| `RABBITMQ_URL` | `amqp://guest:guest@localhost:5672` | |
| `COLLAB_SYNC_REDIS_URL` | `redis://localhost:6379` | Hạn mức Tutor, cache, realtime |
| `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION` | `http://localhost:6333`, rỗng, `lms_chunks` | Đổi model embedding thì phải đổi collection hoặc xóa collection cũ rồi reindex |
| `LLM_BASE_URL`, `PROXY_API_KEY` | `https://gcli.ggchan.dev/v1` | Proxy Gemini (API tương thích OpenAI) |
| `GEMINI_BASE_URL`, `GEMINI_API_KEY` | API Gemini của Google | Dự phòng khi proxy lỗi |
| `LLM_MODEL_CHAT`, `LLM_MODEL_FAST`, `LLM_MODEL_FALLBACKS` | | Model chính, phụ, dự phòng (`npm run ai:model`) |
| `LLM_REASONING_CHAT`, `LLM_REASONING_FAST`, `LLM_TIMEOUT_SECONDS` | `60` giây | Mức suy luận, timeout |
| `EMBEDDING_MODEL`, `SPARSE_MODEL`, `EMBEDDING_CACHE_DIR`, `EMBEDDING_BATCH_SIZE` | e5-large, `Qdrant/bm25`, thư mục tạm, `16` | Model embedding |
| `RAG_MIN_DENSE`, `RAG_STRONG_DENSE`, `RAG_TAIL_GAP` | `0.78`, `0.805`, `0.03` | Ngưỡng liên quan |
| `TUTOR_DAILY_LIMIT`, `TUTOR_RATE_PER_10MIN`, `TUTOR_MAX_QUESTION_CHARS`, `TUTOR_HISTORY_TURNS`, `TUTOR_CONTEXT_CHUNKS` | `50`, `20`, `2000`, `6`, `6` | AI Tutor |
| `TUTOR_HINT_SIMILARITY`, `TUTOR_HINT_MIN_TERMS` | `0.895`, `8` | Chế độ gợi ý |
| `ADAPTIVE_DEBOUNCE_SECONDS` | `30` | Gom sự kiện Adaptive |
| `GENERATE_CONCURRENCY`, `GENERATE_DAILY_LIMIT`, `QUIZ_DEDUPE_SIMILARITY` | `2`, `20`, `0.92` | Sinh nội dung |
| `FLASHCARD_REMINDER_HOUR` | `19` | Giờ nhắc ôn thẻ |
| `INGEST_MAX_FILE_MB`, `INGEST_MAX_PAGES`, `CHUNK_SIZE`, `CHUNK_OVERLAP` | `30`, `300`, `1000`, `150` | Nạp tài liệu |
| `CORS_ORIGINS` | rỗng | Cùng quy tắc với Gateway |

Hạn mức và cấu hình LLM chỉnh trên trang `/admin` (tab AI) được lưu vào DB và ưu tiên hơn `.env`.

## 11. Chạy, kiểm thử, triển khai

```powershell
npm run dev:ai               # chạy uvicorn qua scripts/run-ai-service.mjs, cổng 8000
npm run ai:model             # xem / đổi model LLM
npm run ai:check             # gửi thử cho từng vai trò model
```

```powershell
cd services/ai-service
.venv/Scripts/python -m pytest
.venv/Scripts/python -m ml.download_oulad
.venv/Scripts/python -m ml.build_dataset
.venv/Scripts/python -m pip install -r requirements-train.txt
.venv/Scripts/python -m ml.train          # khoảng 13 phút, ghi đè ml/models/
```

- `Dockerfile` (Python 3.12 slim) tải sẵn model embedding lúc build để container khởi động không phải chờ. Nó tự chọn cổng: `$PORT` trên Railway, `7860` trên Hugging Face Spaces, còn lại `8000`.
- Railway: Root Directory `services/ai-service` để Railway build bằng `Dockerfile`. Để vừa RAM gói rẻ, bản deploy dùng model nhỏ `paraphrase-multilingual-MiniLM-L12-v2` (khoảng 220MB, chạy khoảng 400MB RAM) với collection riêng `lms_chunks_minilm` và ngưỡng thấp hơn (`RAG_MIN_DENSE=0.45`, `RAG_STRONG_DENSE=0.55`), vì thang điểm cosine của mỗi model khác nhau. Riêng service Python dùng `COLLAB_SYNC_REDIS_URL` không thêm `?family=0`. Hugging Face Spaces (Docker SDK, 16GB RAM miễn phí): `npm run deploy:hf -- https://huggingface.co/spaces/<user>/<space>` đẩy riêng thư mục này lên Space.
- Đổi máy chạy ai-service mà không khởi động lại hệ thống (ví dụ chạy trên laptop với model lớn qua tunnel): Admin đổi địa chỉ trong `/admin`, Gateway cập nhật nóng qua `PUT /api/gateway/upstreams/ai`.
