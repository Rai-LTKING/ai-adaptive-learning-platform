# TÀI LIỆU KỸ THUẬT TUẦN 12
## Adaptive Learning, sinh nội dung bằng AI và Trợ lý học tập AI

Đề tài: *AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace*
Nhóm thực hiện: Lê Minh Tuấn, Lê Huỳnh Công Tiếp

Tài liệu giải thích **hệ thống làm gì, hoạt động ra sao, dùng công thức nào, vì sao chọn như vậy** cho các chức năng tuần 12.
Tuần 12 xây trên nền tuần 10–11 (sự kiện học tập, analytics-service, RAG, AI Tutor, mô hình nguy cơ), xem
[`TaiLieu_Tuan10-11.md`](./TaiLieu_Tuan10-11.md). Danh sách chức năng theo vai trò và cách dùng: [`ChucNang_Tuan10-12.md`](./ChucNang_Tuan10-12.md).
Cách cài và chạy: [`RUN_GUIDE.md`](../RUN_GUIDE.md). Kế hoạch gốc: mục 6 của [`KeHoach_Tuan10-12.md`](./KeHoach_Tuan10-12.md).

---

## Mục lục
1. [Tóm tắt](#1-tóm-tắt)
2. [Kiến trúc bổ sung](#2-kiến-trúc-bổ-sung)
3. [Thay đổi dữ liệu](#3-thay-đổi-dữ-liệu)
4. [Chủ đề kiến thức và mức thành thạo](#4-chủ-đề-kiến-thức-và-mức-thành-thạo)
5. [Adaptive Engine: lộ trình gợi ý](#5-adaptive-engine-lộ-trình-gợi-ý)
6. [Khung tác vụ sinh nội dung AI](#6-khung-tác-vụ-sinh-nội-dung-ai)
7. [Tóm tắt bài học và ghi chú học tập](#7-tóm-tắt-bài-học-và-ghi-chú-học-tập)
8. [Sinh câu hỏi quiz bằng AI](#8-sinh-câu-hỏi-quiz-bằng-ai)
9. [Luyện tập cá nhân](#9-luyện-tập-cá-nhân)
10. [Flashcard và thuật toán SM-2](#10-flashcard-và-thuật-toán-sm-2)
11. [Giao diện Trợ lý học tập AI](#11-giao-diện-trợ-lý-học-tập-ai)
12. [Quản trị AI](#12-quản-trị-ai)
13. [Danh mục API, sự kiện và cấu hình](#13-danh-mục-api-sự-kiện-và-cấu-hình)
14. [Kiểm thử và kết quả chạy thật](#14-kiểm-thử-và-kết-quả-chạy-thật)
15. [Đối chiếu tiêu chí hoàn thành](#15-đối-chiếu-tiêu-chí-hoàn-thành)
16. [Khác với kế hoạch, hạn chế và hướng phát triển](#16-khác-với-kế-hoạch-hạn-chế-và-hướng-phát-triển)
17. [Thuật ngữ](#17-thuật-ngữ)

---

## 1. Tóm tắt

| Câu hỏi | Trả lời ngắn |
| :-- | :-- |
| Hệ thống biết sinh viên yếu ở đâu bằng cách nào? | Mỗi câu hỏi và bài học được gắn **chủ đề kiến thức**. Mỗi câu trả lời đã chấm là một bằng chứng; **mức thành thạo** của từng chủ đề là trung bình có trọng số (kết quả càng cũ càng ít ảnh hưởng, giảm một nửa sau 14 ngày), làm mượt Bayes để 1–2 câu không đẩy ngay lên 0% hay 100%. |
| Gợi ý lộ trình được chọn ra sao? | Mỗi ứng viên (hạn nộp, bài cần ôn, bài tiếp theo, luyện tập, ôn thẻ) có 4 yếu tố 0–1: **gấp**, **cần**, **đúng trình tự**, **bạn bè đã thành công**. Điểm = `0.35·gấp + 0.30·cần + 0.20·trình tự + 0.15·bạn bè`. Lý do hiển thị theo mẫu cố định, **không gọi LLM**, nên ổn định và không tốn lượt. |
| Gợi ý có tự cập nhật không? | Có. Nộp quiz, hoàn thành bài, nộp bài tập, ghi danh, luyện tập, ôn thẻ → tính lại (gom trong 30 giây) → đẩy realtime `recommendations:updated`. Gợi ý tự chuyển **DONE** khi sinh viên làm xong việc tương ứng. |
| AI sinh những nội dung gì? | Tóm tắt bài (giảng viên duyệt), ghi chú học tập, câu hỏi quiz (giảng viên chọn rồi mới vào quiz nháp), kho câu luyện tập, bộ thẻ ghi nhớ. Mọi tác vụ chạy nền qua hàng đợi `ai.generate`, có tiến độ realtime và **cache theo nội dung nguồn**: bài không đổi thì không gọi LLM lại. |
| Làm sao tránh AI sinh sai? | LLM trả JSON, kiểm tra bằng pydantic (sai thì cho sửa đúng 1 lần). Câu hỏi qua bộ kiểm tra riêng (đúng 1 đáp án, lựa chọn không trùng, đáp án nằm trong lựa chọn, cấm "Tất cả các đáp án trên", phải có giải thích và đoạn nguồn), loại câu trùng ngân hàng đề, rồi lms-api kiểm tra lại bằng hợp đồng câu hỏi dùng chung. **AI không bao giờ tự công bố hay tự ghi đè** nội dung của giảng viên. |
| Sinh viên ôn tập thế nào? | Luyện tập 5 câu theo chủ đề yếu (ngân hàng đề trước, thiếu mới dùng câu AI, không tính điểm) và flashcard ôn theo **SM-2**; 19:00 mỗi ngày nhắc 1 lần nếu có thẻ đến hạn mà chưa ôn. |
| Giao diện mới? | Trợ lý AI 6 tab trên trang học bài, trang `/assistant`, widget "Lộ trình của bạn", tóm tắt AI trong LessonModal, hộp thoại "Tạo câu hỏi bằng AI" trong QuizBuilder, hộp thoại luyện tập và ôn thẻ, mục "Thống kê AI" cho Admin. |

---

## 2. Kiến trúc bổ sung

```mermaid
flowchart LR
  Web["apps/web"] -->|REST| API["lms-api"]
  Web -->|REST + SSE| AI["ai-service"]
  Web <-->|Socket.IO| CO["collab-service"]
  API -->|"activity.quiz.quiz_graded<br/>activity.lesson.lesson_complete<br/>activity.assignment.assignment_submit<br/>activity.course.course_enroll"| MQ[("RabbitMQ<br/>learning.events")]
  MQ -->|queue ai.adaptive| AD["Adaptive consumer<br/>(debounce 30 giây)"]
  AI -->|"job_id"| GQ[("queue ai.generate")]
  GQ --> GW["Generation worker<br/>(tối đa 2 tác vụ cùng lúc)"]
  AD --> AI
  GW --> AI
  AI -->|"recommendations:updated<br/>ai:job_updated<br/>notification:new"| R[("Redis collab:sync")]
  R --> CO
  AI --> PG[("PostgreSQL")]
  AI --> Q[("Qdrant")]
  AI -->|LLM JSON mode| LLM["Proxy Gemini"]
  AI -->|"RECOMMENDATION_*<br/>FLASHCARD_REVIEW"| MQ
```

Các mô-đun mới trong `services/ai-service/app/`:

| Thư mục / tệp | Vai trò |
| :-- | :-- |
| `adaptive/mastery.py` | Thu thập bằng chứng, tính mức thành thạo, ghi `Student_Topic_Mastery` |
| `adaptive/recommend.py` | Ứng viên, điểm xếp hạng, lý do, đồng bộ vòng đời `Adaptive_Learning_Paths` |
| `adaptive/service.py` | Điều phối: tính lại → đẩy realtime; làm mới khi dữ liệu đã cũ 30 phút |
| `consumers/adaptive_consumer.py` | Consumer queue `ai.adaptive`, gom sự kiện theo sinh viên × khóa |
| `generation/` | Khung tác vụ (`jobs.py`), gọi LLM có kiểm tra (`structured.py`), nguồn bài học (`source.py`), sinh câu hỏi (`questions.py`), các loại nội dung (`kinds/`) |
| `consumers/generate_consumer.py` | Queue `ai.generate` |
| `practice/` | Chọn câu, chấm bài luyện tập |
| `flashcards/` | SM-2, bộ ôn, nhắc ôn 19:00 |
| `system_settings.py`, `routes/admin.py` | Hạn mức do Admin chỉnh, thống kê AI |

Bên lms-api: API chủ đề của khóa, gắn chủ đề cho bài học, `POST /api/quizzes/:id/ai-drafts`. Bên web: các thành phần trong `components/ai/`,
`components/lesson/`, `components/quiz-builder/AiQuestionDialog.tsx`, `components/admin/AiUsageDashboard.tsx`, trang `app/assistant`.

---

## 3. Thay đổi dữ liệu

Áp dụng bằng `npm run db:push` (Prisma).

| Bảng | Thay đổi | Dùng cho |
| :-- | :-- | :-- |
| `Lesson_Topics` | **Mới**: bài học ↔ chủ đề (`Course_Question_Topics`) | Đơn vị kiến thức của bài |
| `Student_Topic_Mastery` | **Mới**: `unit_key` (`topic:<id>` hoặc `lesson:<id>`), `mastery`, `correct_weight`, `total_weight`, `evidence_count`, `last_evidence_at`; duy nhất theo (sinh viên, khóa, đơn vị) | Mức thành thạo |
| `Adaptive_Learning_Paths` | `recommended_lesson_id` thành tùy chọn; thêm `item_type`, `item_id`, `reason_code`, `payload`, `expires_at`, `accepted_at`, `completed_at`, `skipped_at`, `updated_at`; trạng thái thêm `DONE`, `EXPIRED` | Lộ trình gợi ý và vòng đời |
| `AI_Generated_Contents` | **Mới**: `kind`, `status`, `source_hash`, `params`, `content`, `progress`, `model`, `requested_by`, `approved_by`, `error` | Mọi tác vụ sinh nội dung |
| `Practice_Sessions` | **Mới**: ảnh chụp câu hỏi (kèm đáp án), câu trả lời, điểm, câu bị báo sai | Luyện tập cá nhân |
| `Flashcards` | Thêm `course_id`, `repetitions`, `lapses`, `last_reviewed_at`, `source_content_id`, `source_card_key`; chỉ mục `(user_id, next_review_at)`; duy nhất `(user, bộ thẻ nguồn, khóa thẻ)` | Ôn tập SM-2 |
| `Lessons` | Thêm `summary_source` (AI/MANUAL), `summary_updated_at`, `summary_source_hash` | Tóm tắt AI và cảnh báo đã cũ |
| `Questions` | Thêm `ai_source` (đoạn tài liệu làm căn cứ) | Nhãn "AI" và nguồn trong QuizBuilder |
| `System_Settings` | **Mới**: khóa–giá trị JSON (`ai.limits`) | Hạn mức AI do Admin chỉnh |

---

## 4. Chủ đề kiến thức và mức thành thạo

### 4.1. Đơn vị kiến thức
- Giảng viên tạo chủ đề cho khóa (tên không trùng, mã tự sinh `T1, T2…`) và gắn chủ đề cho bài trong **LessonModal**.
- Nút **"Gợi ý chủ đề"**: ai-service mã hóa tiêu đề + nội dung bài (3.000 ký tự đầu) và tên từng chủ đề bằng `multilingual-e5-large`, tính cosine; chủ đề được đánh dấu gợi ý khi **cosine ≥ 0,78 và cách điểm cao nhất không quá 0,015**. Giảng viên vẫn phải xác nhận rồi bấm lưu.
- Đơn vị của một câu trả lời là **chủ đề của câu hỏi**; câu chưa gắn chủ đề thì dùng **bài học của quiz** (`lesson:<id>`) làm đơn vị dự phòng, nên khóa chưa có chủ đề vẫn chạy được.

### 4.2. Công thức
Mỗi câu trả lời **đã chấm xong** (câu tự luận chờ chấm chưa tính) là một bằng chứng:

```text
r (tỷ lệ đúng)   = final_score / points                  (chấm một phần được tính một phần)
w (trọng số)     = 0.5 ^ (số ngày đã qua / 14) × h        (h = 1 với quiz, 0.5 với bài luyện tập)
mastery          = (Σ w·r + 1) / (Σ w + 2)                (làm mượt Bayes, chưa có bằng chứng = 0.5)
```

- **Bán rã 14 ngày**: kết quả 2 tuần trước chỉ còn nửa trọng lượng, 4 tuần trước còn một phần tư; mức thành thạo phản ánh hiện tại và "quên dần" về 0,5 nếu lâu không có bằng chứng mới.
- **Làm mượt Bayes (Laplace)**: tương đương "đã có sẵn 1 câu đúng và 1 câu sai". Làm đúng 1 câu cho 0,67 chứ không phải 100%; sai 1 câu cho 0,33 chứ không phải 0%.
- **Bài luyện tập** chỉ tính nửa trọng số vì không có giám sát như bài kiểm tra.
- **Không lộ điểm chưa công bố**: chỉ dùng câu của quiz mà sinh viên đã được xem điểm (cùng quy tắc `result_visibility` của lms-api: `FULL_REVIEW`, `SCORE_ONLY`; `AFTER_DUE_DATE` khi đã quá hạn; `HIDDEN` khi giảng viên đã công bố).

Ví dụ thật trên dữ liệu mẫu (sinh viên `22692271`, khóa *Cơ sở dữ liệu*):

| Chủ đề | Bằng chứng | Mức thành thạo |
| :-- | :-- | --: |
| Giao dịch và ACID | 3 câu hôm nay, sai cả 3 | (0 + 1) / (3 + 2) = **0,20** |
| Chuẩn hóa dữ liệu | 3 câu hôm nay, đúng 1 | (1 + 1) / (3 + 2) = **0,40** |
| Mô hình dữ liệu quan hệ | 3 câu cách ~25 ngày (w ≈ 0,29), đúng 2 | (0,58 + 1) / (0,87 + 2) ≈ **0,54** |

### 4.3. Khi nào tính lại
- Consumer queue `ai.adaptive` nhận `QUIZ_GRADED` (tính lại mức thành thạo), `LESSON_COMPLETE`, `ASSIGNMENT_SUBMIT`, `COURSE_ENROLL` (chỉ tính lại lộ trình). Chỉ xử lý sự kiện có `actor_role = STUDENT`.
- **Gom sự kiện (debounce)**: mỗi cặp sinh viên × khóa chạy **một lần sau 30 giây kể từ sự kiện đầu tiên**; ví dụ nộp quiz sinh ra cả `QUIZ_GRADED` và `LESSON_COMPLETE` nhưng chỉ tính một lần. Không bị đẩy lùi mãi khi sự kiện tới liên tục.
- Nộp bài luyện tập, thêm thẻ, ôn thẻ cũng gọi bộ gom này.
- Khi sinh viên mở widget mà lần tính gần nhất đã quá **30 phút** (khóa Redis `adaptive:fresh:*` hết hạn) thì tính lại ngay, để các yếu tố theo thời gian (hạn nộp) luôn mới.
- Queue `ai.adaptive` bền vững: ai-service tắt thì sự kiện vẫn nằm chờ.

---

## 5. Adaptive Engine: lộ trình gợi ý

### 5.1. Các loại ứng viên

| Mã | Khi nào xuất hiện | Mục tiêu khi bấm |
| :-- | :-- | :-- |
| `DEADLINE` | Bài tập / quiz đã mở, **hết hạn trong 72 giờ**, sinh viên chưa nộp | Mở bài tập (hộp nộp bài) hoặc trang quiz |
| `REMEDIATE` | Chủ đề **yếu**: mastery < 0,6 **và** tỷ lệ đúng < 65% **và** ≥ 2 câu đã chấm (tối đa 3 chủ đề yếu nhất) | Mở bài gắn với chủ đề; kèm **tài liệu nên đọc** tìm bằng semantic search theo tên chủ đề (có trang PDF) nếu khóa có tài liệu đã xử lý |
| `PRACTICE` | Chủ đề yếu, chưa luyện trong 24 giờ, và có câu ngân hàng đề hoặc khóa đang bật AI | Mở bài luyện tập 5 câu |
| `NEXT` | Bài đầu tiên chưa hoàn thành theo `order_index` (bỏ nếu bài đó đã là đích của `REMEDIATE`) | Mở bài |
| `REVIEW_FLASHCARDS` | Có thẻ ghi nhớ đến hạn trong khóa | Mở hộp thoại ôn thẻ |

Điều kiện "tỷ lệ đúng < 65%" được thêm sau khi chạy thật: làm đúng 2/3 câu nhưng mastery chỉ 0,54 (vì ít bằng chứng) mà vẫn nhắc "nên xem lại" là không hợp lý. API `/api/ai/mastery` trả cờ `weak` tính bằng **cùng một hàm** để giao diện không lệch với gợi ý.

### 5.2. Điểm xếp hạng

```text
score = 0.35·urgency + 0.30·need + 0.20·sequence + 0.15·peer_success
```

| Yếu tố | Cách tính |
| :-- | :-- |
| `urgency` | `1 − giờ_còn_lại / 72` cho `DEADLINE`; `min(1, số_thẻ_đến_hạn / 20)` cho ôn thẻ; còn lại = 0 |
| `need` | `1 − mastery` của chủ đề / bài liên quan (bài nhiều chủ đề lấy chủ đề yếu nhất); chưa có bằng chứng dùng prior 0,5 → need = 0,5 |
| `sequence` | 1 với bài tiếp theo và bài cần ôn nằm **trước hoặc đúng** bài tiếp theo (ôn kiến thức nền trước khi học tiếp); 0,5 với bài ôn nằm phía sau và với luyện tập (hoạt động bổ trợ); 0 với hạn nộp, ôn thẻ |
| `peer_success` | Trong các bạn cùng khóa đã hoàn thành bài đó, tỷ lệ người có điểm TB ≥ 7. **Dưới 5 người thì bỏ yếu tố này** và chia lại trọng số (chia cho 0,85) |

Vì sao kết quả hợp lý: chủ đề rất yếu (mastery 0,2) được `0,30·0,8 + 0,20·1 = 0,44` → 0,52 sau chuẩn hóa, **xếp trên** bài tiếp theo chưa có bằng chứng (`0,30·0,5 + 0,20·1 = 0,35` → 0,41); chủ đề chỉ hơi yếu (0,55) được 0,39 nên xếp **dưới** bài tiếp theo. Một bài tập còn 20 giờ: `0,35·0,72 + 0,30·0,5 = 0,40` → **0,47** (trùng với giá trị đo được khi chạy thật).

### 5.3. Lý do theo mẫu (không gọi LLM)

| Mã | Ví dụ |
| :-- | :-- |
| `DEADLINE` | Bài tập "Bài tập 2" hết hạn sau 20 giờ, bạn chưa nộp. *(thời gian còn lại tính lại mỗi lần hiển thị)* |
| `REMEDIATE` | Bạn đúng 33% câu chủ đề "Chuẩn hóa dữ liệu", nên xem lại bài "Chuẩn hóa dữ liệu" và tài liệu "chuong3.pdf" (trang 12). *(bài chưa học thì viết "nên học bài")* |
| `PRACTICE` | Luyện 5 câu chủ đề "Chuẩn hóa dữ liệu" để củng cố (mức thành thạo hiện tại 40%). |
| `NEXT` | Bài tiếp theo: "Truy vấn SQL cơ bản". |
| `REVIEW_FLASHCARDS` | 12 thẻ ghi nhớ đến hạn ôn hôm nay. |

### 5.4. Vòng đời

```mermaid
stateDiagram-v2
  [*] --> PENDING: ứng viên mới
  PENDING --> ACCEPTED: sinh viên bấm (RECOMMENDATION_CLICKED)
  PENDING --> SKIPPED: bỏ qua, không gợi ý lại 3 ngày
  ACCEPTED --> SKIPPED: bỏ qua
  PENDING --> DONE: đã làm xong
  ACCEPTED --> DONE: đã làm xong
  PENDING --> EXPIRED: quá hạn / không còn phù hợp
  ACCEPTED --> EXPIRED: quá hạn
```

- Mỗi lần tính lại, ứng viên được so với gợi ý đang mở theo khóa `(reason_code, item_type, item_id)`: còn thì **cập nhật điểm và lý do, giữ trạng thái**; mới thì thêm `PENDING`; gợi ý đang mở mà không còn là ứng viên thì xét:
  - `DONE` nếu: đã nộp bài tập / đã nộp quiz / đã hoàn thành bài (`NEXT`) / chủ đề không còn yếu (`REMEDIATE`, `PRACTICE`) / đã luyện chủ đề sau khi có gợi ý (`PRACTICE`) / hết thẻ đến hạn (`REVIEW_FLASHCARDS`).
  - Ngược lại `EXPIRED`.
- Hạn hiệu lực: hạn nộp với `DEADLINE`, cuối ngày với ôn thẻ, 7 ngày (gia hạn mỗi lần tính lại) với loại khác.
- **Khóa advisory của PostgreSQL** theo sinh viên × khóa để hai lần tính đồng thời (consumer và lúc mở widget) không tạo trùng gợi ý.
- Sau mỗi lần tính và mỗi lần bấm / bỏ qua: đẩy `recommendations:updated` tới `user:<id>` với **trạng thái đầy đủ** (top 5 của khóa + `updated_at`); giao diện bỏ qua bản cũ hơn bản đang có, kết nối lại thì tải lại qua REST.
- Ghi sự kiện để đánh giá (tuần 14: NDCG@5, CTR): `RECOMMENDATION_SHOWN` (lần hiển thị đầu, kèm thứ hạng và điểm), `RECOMMENDATION_CLICKED`, `RECOMMENDATION_SKIPPED`, đều do server phát (sinh viên không tự tạo được).

---

## 6. Khung tác vụ sinh nội dung AI

Dùng chung cho tóm tắt (`SUMMARY`), ghi chú (`NOTES`), câu hỏi quiz (`QUIZ_DRAFT`), kho luyện tập (`PRACTICE_SET`), bộ thẻ (`FLASHCARD_SET`).

```mermaid
sequenceDiagram
  participant W as Web
  participant A as ai-service API
  participant Q as RabbitMQ ai.generate
  participant G as Worker
  participant L as LLM
  W->>A: POST /api/ai/generate {kind, lesson_id, params}
  A->>A: source_hash = hash(loại, phiên bản prompt, nội dung nguồn, tham số)
  alt đã có kết quả cùng hash
    A-->>W: tác vụ cũ (reused = true), không gọi LLM
  else chưa có
    A->>A: thêm dòng QUEUED, trừ lượt (sinh viên)
    A->>Q: {job_id}
    A-->>W: tác vụ QUEUED
    Q->>G: job_id
    G->>G: QUEUED → RUNNING
    G->>L: JSON mode (map … reduce)
    L-->>G: JSON
    G->>G: kiểm tra pydantic, sai thì sửa 1 lần
    G-->>W: ai:job_updated (tiến độ %, realtime)
    G->>G: READY (hoặc FAILED + hoàn lượt)
    W->>A: GET /api/ai/jobs/{id} (lấy nội dung)
  end
```

| Thành phần | Cách làm |
| :-- | :-- |
| Trạng thái | `QUEUED → RUNNING → READY → APPROVED / REJECTED`; lỗi thì `FAILED` kèm thông báo tiếng Việt |
| Hàng đợi | Queue bền vững `ai.generate`; tin nhắn ack khi chạy xong, nên ai-service chết giữa chừng thì tin được giao lại và tác vụ chạy tiếp. Tối đa **2** tác vụ cùng lúc (`GENERATE_CONCURRENCY`) để không dồn request lên proxy LLM. RabbitMQ lỗi thì chạy ngay trong tiến trình |
| Phục hồi | Khi khởi động: tác vụ `RUNNING` quá 15 phút → `FAILED` ("bị gián đoạn"); tác vụ `QUEUED` quá 1 phút được đưa lại vào queue. Chuyển `QUEUED → RUNNING` bằng một câu UPDATE có điều kiện nên tin nhắn trùng không chạy hai lần |
| Cache | `source_hash` = SHA-256 của loại, **phiên bản prompt**, nội dung nguồn (văn bản bài + mọi đoạn tài liệu đính kèm đã xử lý) và tham số. Trùng hash thì trả lại kết quả cũ. Đổi prompt thì tăng phiên bản để không dùng cache cũ. Giảng viên có thể bấm "Tạo bản khác" (bỏ qua cache) |
| JSON có kiểm tra | LLM gọi với `response_format = json_object`, kết quả parse (chấp nhận cả khi bị bọc ```json) và kiểm tra bằng **pydantic**. Sai: gửi lại kèm danh sách lỗi, đúng **1 lần**; vẫn sai thì `FAILED`. Mỗi lần gọi ghi `AI_Usage_Logs` (`GEN_*`, trạng thái `OK` / `INVALID` / `ERROR`, token, độ trễ) |
| Tiến độ realtime | `ai:job_updated` gửi tới **mọi người đang chờ** tác vụ (danh sách trong Redis, gồm người tạo và người dùng lại cùng tác vụ); chỉ gửi khi tiến độ tăng ≥ 5%. Giao diện vẫn hỏi lại định kỳ (15 giây, mất socket thì 5 giây) để không bị kẹt |
| Quyền | `staff`: chỉ giảng viên phụ trách (tóm tắt, câu hỏi quiz, kho luyện tập); `course`: mọi thành viên khóa, kết quả dùng chung (ghi chú, bộ thẻ); sinh viên chỉ thấy nội dung khi đã `READY`/`APPROVED`; nội dung bị giảng viên ẩn (`REJECTED`) thì sinh viên thấy "Giảng viên đã ẩn" |
| Hạn mức | Sinh viên: **20 lượt tạo mới / ngày** (dùng lại cache không tính; tác vụ lỗi được hoàn lượt); giảng viên không giới hạn. Khóa tắt AI thì mọi tác vụ bị từ chối |
| Riêng tư | Chỉ gửi nội dung bài học / tài liệu lên LLM, không gửi tên, email, MSSV |

**Map-reduce cho nguồn dài**: nguồn ≤ 24.000 ký tự gửi một lần; dài hơn thì chia nhóm ≤ 16.000 ký tự (tối đa 12 nhóm, chạy song song 3 nhóm, dùng model "fast"), mỗi nhóm rút ≤ 12 ý chính kèm nhãn nguồn ("slide.pdf, trang 3"), rồi bước tổng hợp (model "chat") làm việc trên danh sách ý. Phần vượt 12 nhóm bị bỏ và kết quả ghi `truncated` để giao diện cảnh báo.

---

## 7. Tóm tắt bài học và ghi chú học tập

### 7.1. Tóm tắt (giảng viên)
1. Trong **LessonModal**, giảng viên chọn độ dài (Ngắn / Vừa / Chi tiết) và bấm **"Tạo tóm tắt bằng AI"** (bài phải đã lưu).
2. Tác vụ `SUMMARY` chạy (map-reduce), tiến độ hiện ngay trong khung.
3. Kết quả là **bản nháp**: đoạn mở đầu + gạch đầu dòng ý chính (Markdown), thuật ngữ chính, các nguồn đã dùng. Giảng viên sửa trực tiếp trong ô soạn.
4. **"Duyệt & dùng làm tóm tắt"** mới ghi vào `Lessons.summary` với `summary_source = AI`, `summary_source_hash = dấu vân tay nguồn lúc tạo`. "Bỏ bản nháp" → `REJECTED`.
5. Sinh viên thấy tóm tắt trong trang học bài, kèm nhãn **"AI tạo · GV đã duyệt"**.

**Cảnh báo tóm tắt đã cũ**: `GET /api/ai/lessons/{id}/summary-status` tính lại dấu vân tay nguồn hiện tại; khác với `summary_source_hash` → LessonModal hiện "Tóm tắt có thể đã cũ". Giảng viên tự sửa tóm tắt (khác nội dung) thì lms-api đặt `summary_source = MANUAL` và xóa hash; lưu lại đúng bản đã duyệt thì không đổi.

Prompt yêu cầu không dùng LaTeX (`$X \rightarrow Y$`) vì trang học hiển thị Markdown thường; công thức viết bằng ký tự (X → Y).

### 7.2. Ghi chú học tập (sinh viên)
- Mục **Ghi chú** trong Trợ lý AI: 4–10 khái niệm chính (thuật ngữ, định nghĩa, ví dụ từ tài liệu, nguồn) và 3–6 điều cần nhớ, gắn nhãn **"AI tạo"**.
- Sinh viên đầu tiên bấm "Tạo ghi chú" thì AI tạo; các bạn khác (và lần sau) **dùng lại ngay** vì cache theo nội dung bài. Sinh viên thứ hai bấm trong lúc đang tạo cũng nhận tiến độ realtime của cùng tác vụ.
- Giảng viên có thể **ẩn** bộ ghi chú không phù hợp.

---

## 8. Sinh câu hỏi quiz bằng AI

### 8.1. Quy trình

```mermaid
flowchart TD
  A["Giảng viên: nguồn (bài / chủ đề), số câu, loại câu,<br/>độ khó, Bloom — hoặc 'Theo ma trận đề'"] --> B["Lập kế hoạch: các nhóm yêu cầu (slot)"]
  B --> C["Lấy đoạn nguồn S1…Sn (≤ 22.000 ký tự)<br/>bài đã chọn + tìm theo tên chủ đề"]
  C --> D["LLM sinh JSON (≤ 10 câu / lần gọi)"]
  D --> E{"Kiểm tra từng câu"}
  E -->|không đạt| R["Danh sách bị loại + lý do"]
  E -->|đạt| F{"Trùng câu đã có?<br/>cosine e5 > 0,92"}
  F -->|trùng| R
  F -->|không| G["Đổi sang định dạng câu hỏi của lms-api<br/>+ ai_source"]
  G --> H{"Đủ số câu?"}
  H -->|thiếu| D2["Sinh bù 1 lượt, dặn tránh các câu đã có / bị trùng"] --> E
  H -->|đủ| I["READY: giảng viên chọn câu"]
  I --> J["lms-api POST /api/quizzes/:id/ai-drafts<br/>kiểm tra lại bằng questionContractSchema"]
  J --> K["Câu vào quiz NHÁP, is_ai_generated = true,<br/>badge AI + nguồn; GV tự bấm công bố"]
```

### 8.2. Kế hoạch câu hỏi
- **Theo yêu cầu**: số câu 1–20; loại câu trong `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `SHORT_ANSWER`, `FILL_BLANK`; độ khó tự nhập hoặc tự phân bổ **30% dễ / 50% trung bình / 20% khó** (chia theo phương pháp phần dư lớn nhất); mức Bloom tùy chọn (chia đều).
- **Theo ma trận đề** (`Quiz_Blueprints` của tuần 8): với mỗi dòng ma trận, số câu còn thiếu = mục tiêu − số câu đang có trong quiz khớp cùng chủ đề, Bloom, độ khó, loại câu. Dòng có loại AI chưa hỗ trợ (tự luận, lập trình…) bị bỏ qua kèm ghi chú; mỗi lượt tạo tối đa 20 câu. Điểm của câu lấy theo dòng ma trận.

### 8.3. Bộ kiểm tra (trước khi lưu)

| Quy tắc | Lý do bị loại hiển thị cho giảng viên |
| :-- | :-- |
| Loại câu phải nằm trong các loại được yêu cầu | "Loại … không nằm trong các loại được yêu cầu." |
| Nội dung ≥ 10 ký tự, có giải thích ≥ 10 ký tự | "Nội dung câu hỏi quá ngắn." / "Thiếu giải thích đáp án." |
| Có `source_ref` trỏ đúng một đoạn nguồn đã cung cấp | "Không chỉ ra đoạn tài liệu làm căn cứ." |
| Trắc nghiệm: 3–6 lựa chọn, không rỗng, **không trùng** (so sau khi bỏ dấu, chữ thường, gộp khoảng trắng) | "Các lựa chọn bị trùng nhau." |
| Cấm "Tất cả các đáp án trên", "Cả A và B", "Không có đáp án nào", "All/None of the above" | "Không dùng lựa chọn kiểu …" |
| Đáp án đúng phải nằm trong các lựa chọn | "Đáp án đúng không nằm trong các lựa chọn." |
| Một lựa chọn: **đúng 1 đáp án**; nhiều lựa chọn: không được đúng tất cả | — |
| Đúng/Sai: đáp án là true/false | — |
| Trả lời ngắn / điền khuyết: 1–5 đáp án, mỗi đáp án ≤ 80 ký tự; điền khuyết có **đúng một** chỗ trống `____` | — |
| Trùng câu đã có | "Trùng với câu đã có (độ giống 0,95)." |

**Chống trùng**: embedding (e5, cùng tiền tố `passage:`) của câu mới so với tối đa 400 câu gần nhất của khóa (câu trong quiz + phiên bản hiện tại của ngân hàng đề) và các câu mới trước nó trong cùng lượt. Vector câu đã có được lưu tạm trong bộ nhớ theo nội dung để không phải mã hóa lại mỗi lần. Ngưỡng **0,92** (kế hoạch ghi 0,9): với e5, các câu khác nhau nhưng cùng chủ đề thường có cosine 0,85–0,90, còn câu diễn đạt lại thật sự là 0,92–0,98 (đo khi chạy thật, mục 14).

Câu hợp lệ được đổi sang đúng các trường của lms-api: lựa chọn có mã `A, B, C…`, `answer_key` theo loại (`optionId`, `optionIds`, `value`, `acceptedAnswers`, `blanks`), `grading_config` mặc định (nhiều lựa chọn: điểm từng phần có trừ; trả lời ngắn: không phân biệt hoa thường, phân biệt dấu), kèm `ai_source = {tiêu đề nguồn, trang, bài, tài liệu, đoạn trích 300 ký tự}`. Mã đoạn `[S1]` mà LLM đôi khi chèn vào nội dung bị xóa.

### 8.4. Đưa vào quiz
- `POST /api/quizzes/:id/ai-drafts {job_id, indices}` dùng **token đăng nhập của giảng viên**. lms-api kiểm tra: giảng viên sở hữu quiz, **quiz đang ở DRAFT**, tác vụ là `QUIZ_DRAFT` của cùng khóa, đã `READY`/`APPROVED`.
- lms-api **đọc câu hỏi trực tiếp từ bảng `AI_Generated_Contents`** (không nhận nội dung câu hỏi từ trình duyệt), kiểm tra lại từng câu bằng `questionInputSchema` + `questionContractSchema` (cùng bộ quy tắc khi công bố quiz), tạo `Questions` với `is_ai_generated = true`, cập nhật tổng điểm, đánh dấu tác vụ `APPROVED` và ghi lại các câu đã thêm (thêm lại → 409).
- **QuizBuilder**: trước khi thêm sẽ lưu bản đang sửa; thêm xong **nạp lại danh sách câu từ server** để lần tự động lưu sau (PUT thay toàn bộ câu) không ghi đè mất câu AI. Câu AI có nhãn "AI" trong danh sách và khung "Câu do AI soạn — nguồn: …" khi sửa.
- AI không bao giờ sửa quiz đã công bố; giảng viên kiểm tra rồi tự bấm công bố.

---

## 9. Luyện tập cá nhân

| Quy tắc | Chi tiết |
| :-- | :-- |
| Mở từ đâu | Gợi ý `PRACTICE`, tab "Luyện tập" của Trợ lý AI (chủ đề yếu), nút "Kiểm tra nhanh 5 câu" của bài đang học |
| Chọn câu | **Ngân hàng đề trước**: phiên bản hiện tại của câu trong `Question_Bank_Items` của khóa, đúng chủ đề (luyện theo bài thì lấy các chủ đề gắn với bài), loại tự chấm được. **Bỏ câu đang nằm trong quiz đã công bố chưa hết hạn** để không lộ đề |
| Thiếu câu | Dùng kho `PRACTICE_SET` do AI soạn (10 câu: 4 dễ, 4 trung bình, 2 khó; một lựa chọn, đúng/sai, nhiều lựa chọn), **dùng chung cho cả lớp** theo chủ đề và cache theo nội dung nguồn. Lần đầu phải chờ AI soạn (giao diện hiện tiến độ), các bạn sau dùng ngay |
| Không trùng lặp | Ưu tiên câu sinh viên chưa gặp trong 3 lượt gần nhất, chọn ngẫu nhiên trong từng nhóm |
| Bảo mật đáp án | Kho câu AI có đáp án nên sinh viên không đọc trực tiếp; API chỉ trả câu hỏi khi đang làm, đáp án + giải thích + nguồn chỉ có sau khi nộp |
| Làm dở | Có bài đang làm (trong 2 giờ) cùng chủ đề thì mở lại bài đó |
| Đang làm quiz | Bị khóa (HTTP 423), giống AI Tutor |
| Chấm | Ngay trên ai-service, cùng định dạng câu trả lời với trang làm quiz; nhiều lựa chọn chấm đúng/sai toàn câu; điểm thang 10 |
| Ảnh hưởng | **Không vào sổ điểm, không tính tiến độ khóa**; tính vào mức thành thạo với trọng số 0,5 và cập nhật lộ trình |
| Báo câu sai | Sinh viên gõ lý do; lưu trong `Practice_Sessions.reports` và đẩy `ai:question_reported` tới phòng giảng viên của khóa |
| Nhãn | "Câu hỏi do AI tạo để luyện tập" / "Câu hỏi từ ngân hàng đề của giảng viên" |

Lưu bài luyện tập ở bảng riêng `Practice_Sessions` (kế hoạch ghi "tạo quiz PRACTICE riêng cho sinh viên") để không lẫn vào danh sách quiz, sổ điểm và báo cáo của giảng viên, và lưu được ảnh chụp câu hỏi của từng lượt.

---

## 10. Flashcard và thuật toán SM-2

### 10.1. Bộ thẻ
- `FLASHCARD_SET` của một bài: 6–20 thẻ (mặc định 12), mặt trước là câu hỏi / thuật ngữ, mặt sau là câu trả lời ngắn; sinh một lần, **dùng chung cả khóa**; giảng viên sửa + duyệt hoặc ẩn.
- Mỗi thẻ có khóa ổn định = 16 ký tự đầu SHA-1 của mặt trước đã chuẩn hóa (bỏ dấu, chữ thường). "Thêm vào bộ ôn" copy thẻ sang `Flashcards` của sinh viên với `next_review_at = bây giờ`; ràng buộc duy nhất (sinh viên, bộ thẻ, khóa thẻ) nên bấm lại không bị trùng.
- API cũng cho phép sinh viên tự tạo thẻ (`POST /api/ai/flashcards`); giao diện hiện dùng bộ thẻ AI của bài.

### 10.2. SM-2 (tính ở server)
Nút **Quên / Khó / Nhớ / Dễ** tương ứng q = 1 / 3 / 4 / 5.

```text
Nếu q < 3 (quên):  repetitions = 0, interval = 1 ngày, lapses + 1
Nếu q ≥ 3 (nhớ):   interval = 1 (lần 1), 6 (lần 2), round(interval_cũ × EF) (từ lần 3); repetitions + 1
EF mới = max(1.3, EF + 0.1 − (5 − q) · (0.08 + (5 − q) · 0.02))     (EF ban đầu 2,5)
next_review_at = lúc ôn + interval ngày
```

EF mới chỉ dùng cho lần sau (như SM-2 gốc). Ví dụ (kết quả chạy thật trên một thẻ):

| Lần ôn | Đánh giá | interval | EF | repetitions | lapses |
| --: | :-- | --: | --: | --: | --: |
| 1 | Nhớ | 1 | 2,50 | 1 | 0 |
| 2 | Nhớ | 6 | 2,50 | 2 | 0 |
| 3 | Nhớ | 15 | 2,50 | 3 | 0 |
| 4 | Quên | 1 | 1,96 | 0 | 1 |
| 5 | Nhớ | 1 | 1,96 | 1 | 1 |

Thẻ mới đánh giá "Dễ" → EF 2,60; "Khó" → EF 2,36. Mỗi thẻ trả về `preview` (số ngày tới lần ôn sau cho từng nút) để hiển thị trên nút như Anki. Mỗi lần ôn ghi sự kiện `FLASHCARD_REVIEW`.

### 10.3. Nhắc ôn 19:00
- Vòng lặp nền trong ai-service ngủ tới đúng **19:00 giờ Việt Nam** (`FLASHCARD_REMINDER_HOUR`).
- Chọn sinh viên có thẻ **đến hạn trước cuối ngày** và **chưa ôn thẻ nào trong ngày** (ôn ở bất kỳ khóa nào cũng tính).
- Mỗi sinh viên tối đa **1 thông báo/ngày** (khóa Redis `SET NX` 36 giờ), loại `REMINDER`, đẩy realtime `notification:new`, link `/courses/<id>/learn?reviewCards=1` mở thẳng hộp thoại ôn thẻ.
- Chạy thử ngay: `POST /internal/flashcards/remind` (header `X-Internal-Token`), vẫn giữ quy tắc 1 lần/ngày.

---

## 11. Giao diện Trợ lý học tập AI

| Màn hình | Thành phần |
| :-- | :-- |
| **Trợ lý AI** (trang học bài, nút "Trợ lý AI") | Drawer bên phải, 6 tab: **Hỏi đáp** (AI Tutor tuần 11), **Tìm kiếm** (ngữ nghĩa), **Lộ trình** (gợi ý + mức thành thạo theo chủ đề), **Ôn tập** (thẻ đến hạn, bộ thẻ của bài), **Luyện tập** (kiểm tra nhanh bài này, chủ đề nên luyện, lượt gần đây), **Ghi chú** (ghi chú AI của bài). Thao tác nhanh: *Giải thích đoạn đang chọn* (gửi đoạn sinh viên bôi đen cho AI Tutor), *Tóm tắt bài này*, *Tạo flashcard*, *Kiểm tra nhanh 5 câu*. Tự lấy ngữ cảnh bài đang học, hiển thị số lượt hỏi còn lại, toàn màn hình trên điện thoại |
| Thanh "Học cùng AI" dưới nội dung bài | Mở đúng tab của Trợ lý (ghi chú, thẻ, hỏi AI) hoặc bài luyện tập |
| Widget **"Lộ trình của bạn"** | Trang `/student` (gộp mọi khóa) và cột trái trang học bài (khóa hiện tại); nhãn loại gợi ý, lý do, thanh mức thành thạo, nút bỏ qua (3 ngày); bài / bài tập cùng khóa mở ngay trên trang; cập nhật realtime |
| Trang **`/assistant`** | Chọn khóa; cột trái danh sách hội thoại; giữa khung chat; cột phải **nguồn của câu trả lời gần nhất** và lộ trình; có liên kết trên thanh điều hướng |
| LessonModal (giảng viên) | Ô tóm tắt nhiều dòng, khung "Tóm tắt bằng AI" (độ dài, tiến độ, bản nháp sửa được, duyệt / bỏ, cảnh báo đã cũ), chọn chủ đề + gợi ý chủ đề |
| QuizBuilder (giảng viên) | Nút "Tạo câu hỏi bằng AI" → hộp thoại chọn nguồn / cấu trúc / ma trận, xem câu (đáp án đúng tô xanh, giải thích, nguồn), câu bị loại kèm lý do, chọn câu để thêm |
| Hộp thoại luyện tập | Làm bài, nộp, đúng/sai từng câu, đáp án, giải thích, nguồn, báo câu sai, luyện lượt khác |
| Hộp thoại ôn thẻ | Lật thẻ (phím cách), 4 nút có số ngày lần sau (phím 1–4), đếm thẻ còn lại |

Quy tắc chung: Trợ lý **ẩn hoàn toàn khi khóa tắt AI**; khi sinh viên đang làm quiz, AI Tutor và luyện tập bị khóa ở server (trang làm quiz có `QuizIntegrityGuard` không gắn Trợ lý). Nút Trợ lý đặt cao hơn bong bóng chat (`FloatingChatBubble`) để không đè nhau. Nội dung do AI tạo luôn có nhãn.

---

## 12. Quản trị AI

Mục **"Thống Kê AI"** trong `/admin` (dữ liệu từ `AI_Usage_Logs`, `AI_Tutor_Messages`, `AI_Generated_Contents`):

| Chỉ số | Định nghĩa |
| :-- | :-- |
| Lượt dùng AI | Số lần gọi trong N ngày (7/14/30/90), biểu đồ cột chồng theo ngày (giờ Việt Nam) và chức năng |
| Tỷ lệ lỗi | (`ERROR` + `INVALID`) / tổng lượt; `INVALID` = LLM trả sai định dạng |
| Token | Tổng token vào / ra |
| Độ trễ TB | Trung bình `latency_ms` theo chức năng |
| Mức hài lòng | 👍 / (👍 + 👎) trên câu trả lời AI Tutor |
| Tác vụ sinh nội dung | Số tác vụ theo loại và trạng thái |
| AI theo khóa | Lượt dùng, lỗi, trạng thái bật/tắt; bấm để bật/tắt (gọi `PUT /api/courses/:id {ai_enabled}` của lms-api, nơi đã đẩy `ai:tutor-status` tới sinh viên) |

**Hạn mức mỗi sinh viên / ngày** (câu hỏi AI Tutor, lượt tạo nội dung mới) lưu ở `System_Settings` khóa `ai.limits`, đọc qua bộ đệm 60 giây; Admin lưu thì có hiệu lực ngay, không cần khởi động lại; giá trị mặc định lấy từ `.env`. Chỉ tài khoản ADMIN gọi được API thống kê (sinh viên → 403).

---

## 13. Danh mục API, sự kiện và cấu hình

### 13.1. API mới

| Service | Endpoint | Quyền |
| :-- | :-- | :-- |
| lms-api | `GET/POST /api/courses/:id/topics` | Giảng viên phụ trách, admin |
| lms-api | `POST/PUT /api/lessons/:id` thêm `topic_ids`; `GET /api/lessons/:id` trả `topics` | Giảng viên phụ trách |
| lms-api | `POST /api/quizzes/:id/ai-drafts {job_id, indices}` | Giảng viên sở hữu quiz, quiz DRAFT |
| ai | `GET /api/ai/mastery?course_id[&user_id]` | Sinh viên (của mình), giảng viên phụ trách |
| ai | `POST /api/ai/lessons/{id}/suggest-topics` | Giảng viên phụ trách |
| ai | `GET /api/ai/recommendations[?course_id&user_id&limit]`, `POST /api/ai/recommendations/{id}/accept`, `/skip` | Sinh viên; giảng viên xem của sinh viên |
| ai | `POST /api/ai/generate`, `GET /api/ai/jobs/{id}`, `GET /api/ai/contents?lesson_id&kind`, `POST /api/ai/jobs/{id}/approve`, `/reject` | Theo loại nội dung (mục 6) |
| ai | `GET /api/ai/lessons/{id}/summary-status` | Giảng viên phụ trách |
| ai | `POST /api/ai/practice`, `GET /api/ai/practice?course_id`, `GET /api/ai/practice/{id}`, `POST …/submit`, `POST …/report` | Thành viên khóa |
| ai | `GET /api/ai/flashcards`, `POST /api/ai/flashcards/from-set`, `POST /api/ai/flashcards`, `POST …/{id}/review`, `DELETE …/{id}` | Chủ thẻ |
| ai | `GET /api/ai/admin/stats?days`, `GET/PUT /api/ai/admin/settings` | Admin |
| ai (nội bộ) | `POST /internal/flashcards/remind` | `X-Internal-Token` |

### 13.2. Sự kiện realtime (qua `collab:sync`)

| Sự kiện | Room | Nội dung |
| :-- | :-- | :-- |
| `recommendations:updated` | `user:<id>` | `{course_id, items (top 5), updated_at}` |
| `ai:job_updated` | `user:<id>` của người đang chờ | Trạng thái, tiến độ của tác vụ (không kèm nội dung) |
| `ai:question_reported` | `course:<id>:staff` | Sinh viên báo câu luyện tập sai |
| `notification:new` | `user:<id>` | Nhắc ôn thẻ (`REMINDER`) |

### 13.3. Sự kiện học tập và hàng đợi

| Mục | Giá trị |
| :-- | :-- |
| Queue `ai.adaptive` (bền vững) | Bind `activity.quiz.quiz_graded`, `activity.lesson.lesson_complete`, `activity.assignment.assignment_submit`, `activity.course.course_enroll` (khai báo ở `packages/learning-events/src/topology.ts` và ai-service) |
| Queue `ai.generate` (bền vững) | Tin nhắn `{job_id}` qua exchange mặc định |
| Sự kiện mới do ai-service phát | `RECOMMENDATION_SHOWN/CLICKED/SKIPPED`, `FLASHCARD_REVIEW` (thực thể `AI`, vào `Activity_Logs` qua analytics-service) |

### 13.4. Cấu hình (`services/ai-service/.env`)

| Biến | Mặc định | Ý nghĩa |
| :-- | :-- | :-- |
| `ADAPTIVE_DEBOUNCE_SECONDS` | 30 | Gom sự kiện của cùng sinh viên × khóa trước khi tính lại |
| `GENERATE_CONCURRENCY` | 2 | Số tác vụ sinh nội dung chạy cùng lúc |
| `GENERATE_DAILY_LIMIT` | 20 | Lượt tạo nội dung mới / sinh viên / ngày (Admin chỉnh được) |
| `TUTOR_DAILY_LIMIT` | 50 | Câu hỏi AI Tutor / sinh viên / ngày (Admin chỉnh được) |
| `QUIZ_DEDUPE_SIMILARITY` | 0.92 | Ngưỡng cosine loại câu trùng |
| `FLASHCARD_REMINDER_HOUR` | 19 | Giờ Việt Nam gửi nhắc ôn thẻ |

---

## 14. Kiểm thử và kết quả chạy thật

| Phần | Kiểm thử |
| :-- | :-- |
| ai-service (pytest, 126 ca) | Mức thành thạo (bán rã, Bayes, điểm từng phần, bài luyện tập), gom sự kiện, xếp hạng và chuẩn hóa trọng số, ngưỡng chủ đề yếu, lý do theo mẫu, vòng đời DONE/EXPIRED, luyện tập và ôn thẻ trong engine; khung tác vụ (parse JSON, sửa 1 lần, hash, chia nhóm, map-reduce, quyền xem, hoàn lượt); bộ kiểm tra câu hỏi, chuyển định dạng, chống trùng, phân bổ độ khó/Bloom; chấm luyện tập; SM-2; giờ nhắc theo giờ Việt Nam; hạn mức Admin |
| web (node:test, 111 ca) | Đích của từng loại gợi ý, áp sự kiện realtime (bỏ bản cũ), sự kiện tác vụ AI, gộp số liệu Admin theo ngày, đọc thời gian UTC |
| lms-api | `ai-drafts`: chọn câu, bỏ câu đã thêm, kiểm tra lại bằng hợp đồng câu hỏi |

Kiểm tra đầu–cuối trên dịch vụ thật với dữ liệu mẫu (`seed:sample`):

| Kịch bản | Kết quả |
| :-- | :-- |
| Sinh viên làm quiz đúng 1/6 câu | Sau ~30 giây mức thành thạo: ACID 0,20, Chuẩn hóa 0,40; gợi ý ôn tập và luyện tập xuất hiện, đẩy realtime đúng room |
| Bấm gợi ý "Bài tiếp theo" rồi hoàn thành bài trên giao diện | Gợi ý chuyển `DONE`, widget tự đổi sang bài kế tiếp |
| Bài tập tạm hết hạn sau 20 giờ | `DEADLINE` điểm 0,47, lý do "hết hạn sau 20 giờ"; bỏ qua → `SKIPPED` |
| Sự kiện đánh giá | `RECOMMENDATION_SHOWN/CLICKED/SKIPPED` vào `Activity_Logs` |
| Tóm tắt AI (bài Chuẩn hóa) | 8–10 giây, tiến độ realtime 5% → 75% → 100%; tạo lại cùng nguồn dùng cache; sinh viên xem bản nháp → 403; duyệt ghi `Lessons.summary`, `summary_source = AI` |
| Ghi chú AI | ~8 giây, 8 khái niệm; sinh viên thứ hai dùng lại cùng tác vụ và nhận tiến độ realtime |
| Sinh 6 câu cho bài ACID | ~16 giây; 4 câu hợp lệ, 5 câu bị loại vì **trùng câu đã có** (độ giống 0,92–0,98, ví dụ "PostgreSQL mặc định dùng mức cô lập nào?" 0,98); thêm 4 câu vào quiz nháp có nhãn AI + nguồn; thêm lại → 409; sinh viên gọi → 403 |
| Theo ma trận đề (2 câu ACID MEDIUM 2đ, 1 câu Chuẩn hóa EASY đúng/sai, 1 câu tự luận) | Bỏ qua câu tự luận kèm ghi chú; câu sinh ra đúng chủ đề, độ khó, loại và điểm của dòng ma trận |
| Hộp thoại AI trong QuizBuilder | Chọn bài → tiến độ realtime → 3 câu → thêm vào quiz; danh sách câu nạp lại, tự lưu không làm mất câu AI |
| Luyện tập chủ đề ACID (ngân hàng đề trống) | Lần đầu chờ AI soạn kho (~60 giây do proxy); không lộ đáp án; nộp → điểm và giải thích; báo câu sai; sinh viên khác mở cùng chủ đề trong **72 ms** (dùng lại kho) |
| Flashcard | Bộ 12 thẻ trong ~10 giây; thêm lại không trùng; SM-2 đúng bảng mục 10.2; sinh viên khác ôn thẻ của người khác → 404; gợi ý "9 thẻ ghi nhớ đến hạn ôn hôm nay"; nhắc ôn chỉ tới sinh viên chưa ôn trong ngày, gọi lần hai cùng ngày → 0; giảng viên ẩn bộ thẻ → thêm bị từ chối (409) |
| Admin | Thống kê đúng theo chức năng; đổi hạn mức → sinh viên thấy "Còn 40/40 câu" ngay; tắt AI khóa → Trợ lý ẩn, AI Tutor báo `DISABLED`; sinh viên gọi thống kê → 403 |

Lỗi phát hiện và đã sửa khi chạy thật: nhắc ôn từng gửi cho sinh viên đã ôn trong ngày (điều kiện chỉ xét thẻ còn đến hạn); tab Luyện tập dùng quy tắc "chủ đề yếu" khác engine; danh sách hội thoại hiển thị lệch 7 giờ do đọc thời gian UTC như giờ máy.

---

## 15. Đối chiếu tiêu chí hoàn thành

Theo mục 6.3 của kế hoạch:

| # | Tiêu chí | Kết quả |
| :-: | :-- | :-- |
| 1 | Sinh viên làm sai nhiều câu chủ đề X, chấm xong thì widget Lộ trình tự đổi sang ôn bài, tài liệu và luyện tập | **Đạt**. Tài liệu (kèm trang) chỉ hiện khi khóa có tài liệu đã xử lý; dữ liệu mẫu chưa có tệp tài liệu nên chỉ hiện bài |
| 2 | Bấm gợi ý rồi hoàn thành bài: gợi ý tự chuyển DONE | **Đạt** |
| 3 | Giảng viên tạo tóm tắt AI, thấy tiến độ realtime, sửa rồi duyệt; sinh viên thấy tóm tắt | **Đạt** |
| 4 | Sinh 10 câu theo ma trận: câu vào quiz nháp có badge AI và nguồn, câu không hợp lệ bị loại kèm lý do, công bố thủ công | **Đạt** |
| 5 | Sinh viên tạo flashcard, ôn 4 mức, `next_review_at` đúng SM-2 | **Đạt** |
| 6 | Admin xem số lượt AI, tỷ lệ lỗi, 👍/👎 | **Đạt** (thêm token, độ trễ, hạn mức, bật/tắt AI theo khóa) |

---

## 16. Khác với kế hoạch, hạn chế và hướng phát triển

**Khác với kế hoạch (có lý do):**
- `POST /api/quizzes/:id/ai-drafts` dùng **token của giảng viên** thay vì internal token + ID giảng viên do ai-service gửi: giảng viên là người chọn câu, lms-api đọc câu từ bảng AI nên trình duyệt không đưa được câu tự chế vào; không cần service giả danh người dùng.
- Ngưỡng chống trùng **0,92** thay vì 0,9 (mục 8.3).
- Bài luyện tập lưu ở `Practice_Sessions` thay vì tạo quiz `PRACTICE` (mục 9).
- Cột "priority" của gợi ý dùng `confidence_score` có sẵn.
- Thêm điều kiện "tỷ lệ đúng < 65%" cho chủ đề yếu (mục 5.1).

**Chưa làm (mức ưu tiên P1/P2 của kế hoạch):** lưu câu AI vào ngân hàng đề với tag `ai_generated` (hiện chỉ đưa vào quiz nháp); nút "Chia sẻ ghi chú vào nhóm học"; màn hình cho giảng viên xem các câu luyện tập bị sinh viên báo sai (dữ liệu và sự kiện đã có).

**Hạn chế:**
- Tốc độ phụ thuộc proxy LLM miễn phí: tác vụ ngắn 6–16 giây, nhưng có lúc 30–60 giây (kho luyện tập lần đầu ~60 giây).
- Mức thành thạo cần câu hỏi được gắn chủ đề; khóa không gắn thì chỉ có mức theo bài.
- Trọng số xếp hạng (0,35/0,30/0,20/0,15) theo kế hoạch, chưa hiệu chỉnh bằng dữ liệu; tuần 14 sẽ đánh giá offline (NDCG@5, CTR từ các sự kiện `RECOMMENDATION_*`, và trên chuỗi `studentVle` của OULAD so với baseline "phổ biến nhất").
- Kiểm tra câu hỏi là kiểm tra hình thức; tính đúng chuyên môn vẫn cần giảng viên duyệt (vì vậy AI không tự công bố).

---

## 17. Thuật ngữ

| Thuật ngữ | Giải thích |
| :-- | :-- |
| Adaptive Learning | Học tập thích ứng: nội dung và lộ trình thay đổi theo kết quả của từng người học |
| Mastery (mức thành thạo) | Ước lượng 0–1 về việc sinh viên đã nắm một chủ đề |
| Half-life (bán rã) | Thời gian để trọng số của một bằng chứng còn một nửa (14 ngày) |
| Làm mượt Laplace / Bayes | Cộng thêm "1 đúng, 1 sai" giả định để ước lượng không cực đoan khi ít dữ liệu |
| Debounce | Gom nhiều sự kiện liên tiếp thành một lần xử lý |
| Map-reduce (tóm tắt) | Tóm tắt từng phần (map) rồi tổng hợp (reduce) khi văn bản quá dài |
| JSON mode | Yêu cầu LLM chỉ trả một đối tượng JSON |
| Pydantic | Thư viện Python kiểm tra dữ liệu theo khai báo kiểu |
| Source hash / fingerprint | Mã băm của nội dung nguồn, dùng để nhận ra nguồn không đổi |
| Bloom | Thang mức độ nhận thức: Nhớ, Hiểu, Vận dụng, Phân tích, Đánh giá, Sáng tạo |
| Ma trận đề (blueprint) | Bảng quy định số câu theo chủ đề, mức độ, loại câu và điểm |
| SM-2 | Thuật toán lặp lại ngắt quãng SuperMemo 2: thẻ nhớ tốt thì lâu mới ôn lại |
| EF (ease factor) | Hệ số dễ của thẻ trong SM-2, quyết định khoảng cách giãn ra nhanh hay chậm |
| NDCG@5 | Chỉ số đánh giá chất lượng xếp hạng ở 5 vị trí đầu |
| CTR | Tỷ lệ bấm trên số lần hiển thị |
