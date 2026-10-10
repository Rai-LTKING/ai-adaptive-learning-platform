# TÀI LIỆU ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)
## Đề tài: AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace

---

## 1. GIỚI THIỆU TỔNG QUAN
- **Tên đề tài**: AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace.
- **Tên tiếng Việt**: Nền tảng học tập thích ứng thông minh ứng dụng Trí tuệ nhân tạo, Learning Analytics và Không gian cộng tác học tập.
- **Mục tiêu**: Xây dựng nền tảng E-Learning hiện đại theo kiến trúc Microservices, hỗ trợ cá nhân hóa lộ trình học tập, dự báo sớm rủi ro học tập (Dropout/Performance Risk), tích hợp trợ lý ảo AI Tutor và không gian học tập cộng tác thời gian thực.

---

## 2. PHÂN TÍCH CÁC VAI TRÒ (ACTORS) & QUYỀN HẠN (RBAC)

### 2.1. Admin (Quản trị viên)
- Quản lý người dùng: Xem danh sách, kích hoạt, khóa tài khoản, phân quyền (`ADMIN`, `INSTRUCTOR`, `STUDENT`).
- Quản lý danh mục khóa học (`Categories`).
- Quản lý toàn diện các khóa học trên hệ thống.
- Cấu hình hệ thống và theo dõi Dashboard tổng quan.

### 2.2. Instructor (Giảng viên)
- Tạo và quản lý khóa học (`Courses`): tiêu đề, mô tả, cấp độ (`BEGINNER`, `INTERMEDIATE`, `ADVANCED`), trạng thái (`DRAFT`, `PUBLISHED`, `ARCHIVED`).
- Tạo bài học (`Lessons`), sắp xếp thứ tự (`order_index`), tải lên học liệu (`Course_Materials`).
- Tạo và quản lý bài kiểm tra trắc nghiệm (`Quizzes`), câu hỏi (`Questions`: trắc nghiệm nhiều lựa chọn, đúng/sai, tự luận ngắn), thiết lập thời gian làm bài (`time_limit`), điểm đạt (`pass_percentage`).
- Xem báo cáo tiến độ và kết quả làm bài của học viên (`Quiz_Attempts`, `Enrollments`).
- Tạo lớp học trực tuyến (`Virtual_Classes`) tích hợp Jitsi Meet.

### 2.3. Student (Học viên)
- Khám phá danh mục khóa học, xem chi tiết và đăng ký tham gia khóa học (`Enrollments`).
- Học bài trực tuyến: đọc nội dung, xem video bài giảng, tải tài liệu.
- Đánh dấu hoàn thành bài học (`Lesson_Completions`), cập nhật tỷ lệ hoàn thành khóa học.
- Làm bài kiểm tra (`Quiz_Attempts`): giao diện thi trực tuyến có đếm ngược thời gian, chấm điểm tự động tức thì, xem giải thích đáp án.
- Sử dụng Flashcards để ôn tập kiến thức theo thuật toán Spaced Repetition (Giai đoạn nâng cao).
- Tương tác với bạn bè qua Không gian học tập nhóm (`Workspaces`, `Chat_Messages`, `Shared_Notes`).

---

## 3. CÁC CA SỬ DỤNG CHÍNH (USE CASES) - TUẦN 1 ĐẾN TUẦN 6

| Mã UC | Tên Ca sử dụng | Tác nhân | Mô tả luồng chính |
| :--- | :--- | :--- | :--- |
| **UC-01** | Đăng ký & Đăng nhập | Tất cả | Xác thực qua Email/Password, cấp phát JWT Access Token và Refresh Token |
| **UC-02** | Quản lý Hồ sơ cá nhân | Tất cả | Xem và cập nhật thông tin cá nhân, avatar |
| **UC-03** | Quản lý Danh mục & Khóa học | Admin, Instructor | Tạo mới, chỉnh sửa thông tin, đổi trạng thái Draft/Published |
| **UC-04** | Quản lý Bài học & Học liệu | Instructor | Thêm bài giảng vào khóa học, đính kèm file tài liệu |
| **UC-05** | Khám phá & Ghi danh | Student | Xem danh mục khóa học được công khai, ấn Đăng ký để lưu bản ghi Enrollment |
| **UC-06** | Học bài & Ghi nhận tiến độ | Student | Xem bài giảng, đánh dấu hoàn thành bài học, hệ thống tự động tính lại % tiến độ |
| **UC-07** | Tạo & Quản lý Quiz | Instructor | Tạo Quiz gắn với bài học, thêm các câu hỏi trắc nghiệm, đáp án và giải thích |
| **UC-08** | Làm bài kiểm tra & Chấm điểm | Student | Bắt đầu làm bài, đếm ngược thời gian, nộp bài, hệ thống tự chấm và lưu điểm |
| **UC-09** | Ghi nhận Log hành vi | Hệ thống | Ghi nhận sự kiện click, xem bài học, làm quiz phục vụ phân tích Learning Analytics |

---

## 4. QUY CHUẨN SỰ KIỆN HỌC TẬP (ACTIVITY LOGS) — cập nhật Tuần 10

Sự kiện học tập theo định dạng rút gọn từ **xAPI**, định nghĩa chung trong `packages/learning-events`
và được phát lên RabbitMQ (exchange `learning.events`, routing key `activity.<entity>.<event>`).
analytics-service consume và ghi `Activity_Logs` theo lô; `event_id` là khóa chống trùng.

| Trường | Ý nghĩa |
| :-- | :-- |
| `event_id` | UUID của sự kiện (idempotency) |
| `event_type` | Loại hành vi (bảng dưới) |
| `user_id`, `actor_role` | Người thực hiện và vai trò (chỉ hành vi của STUDENT được tính vào chỉ số) |
| `course_id` | Khóa học liên quan (có cột riêng để truy vấn nhanh) |
| `entity_type`, `entity_id` | `COURSE` \| `LESSON` \| `MATERIAL` \| `QUIZ` \| `ASSIGNMENT` \| `WORKSPACE` \| `AI` \| `SYSTEM` |
| `occurred_at`, `source` | Thời điểm (giờ server) và service phát sự kiện |
| `metadata` | Dữ liệu bổ sung (điểm, nộp muộn, số giây xem video, ...) |

| event_type | Nguồn | Khi nào | Lưu Activity_Logs |
| :-- | :-- | :-- | :-: |
| `LOGIN` | lms-api | Đăng nhập thành công | ✔ |
| `COURSE_VIEW` | web (whitelist) | Mở trang khóa học, chống trùng 30 phút | ✔ |
| `COURSE_ENROLL` / `COURSE_DROP` | lms-api | Ghi danh / bị xóa khỏi khóa | ✔ |
| `LESSON_VIEW` | lms-api | Sinh viên mở bài, chống trùng 30 phút | ✔ |
| `LESSON_COMPLETE` | lms-api | Hoàn thành bài lần đầu | ✔ |
| `VIDEO_WATCH` | lms-api | Heartbeat có thêm thời gian xem thực | ✖ (chỉ cộng thống kê ngày) |
| `MATERIAL_OPEN` | web (whitelist) | Mở tài liệu, chống trùng 10 phút | ✔ |
| `PRESENCE_PING` | collab-service | 60 giây/lần khi đang học thật | ✖ (tính phút học thực) |
| `QUIZ_START` / `QUIZ_SUBMIT` / `QUIZ_GRADED` | lms-api, code worker | Lượt làm mới / nộp / có điểm cuối | ✔ |
| `ASSIGNMENT_SUBMIT` / `ASSIGNMENT_EDIT` / `ASSIGNMENT_GRADED` | lms-api | Nộp / sửa / chấm bài tập | ✔ |
| `GRADE_RECORDED` | lms-api | Nhập hoặc sửa điểm trong sổ điểm | ✔ |
| `MESSAGE_SENT`, `TASK_COMPLETED`, `WHITEBOARD_SAVED`, `POLL_VOTED`, `MEETING_JOINED` | collab-service | Hoạt động cộng tác | ✔ |

**Quy tắc nghiệp vụ:**
- Trình duyệt chỉ được gửi `COURSE_VIEW`, `MATERIAL_OPEN` và phản hồi gợi ý; sự kiện nghiệp vụ (hoàn thành, nộp bài, chấm điểm) chỉ do server phát, để sinh viên không tự tạo tiến độ giả.
- RabbitMQ lỗi thì sự kiện nghiệp vụ được ghi thẳng vào DB (cùng `event_id`); sự kiện đo lường (`VIDEO_WATCH`, `PRESENCE_PING`) được phép mất.
- "Ngày học" tính theo giờ Việt Nam.

### 4.1. Engagement Score (cửa sổ 14 ngày, thang 0–100)

`E = 100 × Σ(wᵢ·cᵢ) / Σwᵢ` trên các thành phần áp dụng được:
Đều đặn (0.25, mục tiêu 6 ngày có học) · Thời gian (0.20, 240 phút học thực) · Nội dung (0.25, 5 bài/tài liệu khác nhau) ·
Đánh giá (0.20, tỷ lệ nộp đúng hạn bài tới hạn trong cửa sổ) · Cộng tác (0.10, 5 hoạt động nhóm).
Thành phần không áp dụng (không có bài tới hạn, lớp không dùng workspace) bị bỏ khỏi cả tử và mẫu.
Mức: ≥ 70 Cao, 40–69 Trung bình, < 40 Thấp. Chỉ số được tính lại khi có sự kiện và mỗi đêm (để sinh viên ngừng học bị giảm điểm).

## 5. AI TUTOR, TÌM KIẾM NGỮ NGHĨA, CẢNH BÁO SỚM — cập nhật Tuần 11

### 5.1. Tìm kiếm ngữ nghĩa (không dùng LLM)
- Hybrid search trên Qdrant: vector `multilingual-e5-large` (ngữ nghĩa) + BM25 (từ khóa), gộp RRF; luôn lọc theo các khóa người dùng được phép xem.
- Cổng "có tài liệu liên quan": cosine ≥ 0.805, hoặc cosine ≥ 0.78 kèm BM25 ≥ 9 hoặc mọi từ khóa đặc trưng của câu hỏi có trong một đoạn đủ gần. Bộ đánh giá `services/ai-service/eval`: nhận 20/20 câu trong phạm vi, từ chối 8/8 câu ngoài phạm vi.

### 5.2. AI Tutor (RAG, trả lời dạng stream)
- Trả lời chỉ dựa trên tài liệu của khóa, trích dẫn `[n]` bấm được (mở bài học / tài liệu đúng trang). Câu hỏi không có tài liệu liên quan nhận câu trả lời cố định, không gọi LLM.
- Được dùng khi: sinh viên đang học khóa (giảng viên phụ trách và admin luôn dùng được để kiểm tra); khóa bật `ai_enabled` (giảng viên tắt được, panel của sinh viên khóa ngay qua realtime `ai:tutor-status`).
- Bị khóa khi sinh viên đang làm quiz của khóa (lượt làm bỏ dở quá thời gian làm bài + 5 phút không tính).
- Hạn mức sinh viên: 20 câu / 10 phút, 50 câu / ngày (giờ Việt Nam); câu trả lời lỗi do hệ thống không tính lượt; câu hỏi tối đa 2000 ký tự; mỗi hội thoại chỉ một câu trả lời đang tạo (409).
- Chế độ gợi ý: câu hỏi gần như chép đề một bài tập chưa tới hạn (cosine ≥ 0.895 và ≥ 8 từ khóa đặc trưng) thì chỉ gợi ý hướng làm, không giải hộ.
- Câu trả lời được tạo ở tác vụ nền: đóng panel hay mất mạng giữa chừng vẫn được lưu. Không gửi họ tên / email / MSSV lên LLM; nội dung tài liệu được coi là dữ liệu, không phải mệnh lệnh.
- Mỗi lượt hỏi ghi `AI_Usage_Logs` (không lưu nội dung câu hỏi) và sự kiện `AI_TUTOR_ASK`.

### 5.3. Cảnh báo sớm nguy cơ bỏ học / trượt môn
- Mô hình Logistic Regression đã hiệu chỉnh xác suất, huấn luyện trên OULAD tại mốc 28 / 56 / 84 ngày (`ml/reports/risk_models.md`), dùng cùng bộ feature cho OULAD và LMS; không dùng thông tin nhân khẩu học.
- Ngưỡng từ model card: MEDIUM giữ Recall ≥ 0.80, HIGH giữ Recall ≥ 0.50. Mức HIGH nếu một trong hai xác suất vượt ngưỡng high.
- Chưa đủ dữ liệu (sinh viên hoặc khóa dưới 7 ngày): không đưa ra mức nguy cơ.
- Chống đổi mức liên tục: tăng mức cập nhật ngay; giảm mức chỉ sau 2 lần tính liên tiếp thấp hơn ngưỡng − 0.05.
- Tính lại: mỗi đêm (sau Engagement), khi giảng viên bấm "Tính lại", và 10 phút sau đợt chấm điểm cuối cùng của khóa (chỉ các sinh viên vừa có điểm).
- Cảnh báo giảng viên (`AI_ALERT`) chỉ khi mức tăng, gộp một thông báo cho cả lớp mỗi lần tính; cùng một sinh viên 7 ngày mới báo lại trừ khi mức tiếp tục tăng. Bảng dashboard nhận `risk:updated` realtime.
- Kèm tối đa 3 lý do tiếng Việt (ví dụ "9 ngày chưa vào học", "Nộp trễ 2/3 bài", "Điểm TB 4,2/10, thấp hơn 75% lớp") và dự báo % hoàn thành khi khóa kết thúc.
- Can thiệp của giảng viên (`Risk_Interventions`): gửi nhắc nhở (sinh viên nhận thông báo `REMINDER` realtime, tối đa 1 lần / 24 giờ), đã liên hệ, ghi chú, bỏ qua (bắt buộc lý do, tắt cảnh báo lại trong 7 ngày trừ khi mức tăng).
- Sinh viên không bao giờ thấy mức hay xác suất nguy cơ của mình (mọi API và sự kiện realtime của sinh viên đều bỏ các trường này); sinh viên chỉ nhận lời nhắc mang tính hỗ trợ.

## 6. ADAPTIVE LEARNING, NỘI DUNG DO AI TẠO, TRỢ LÝ HỌC TẬP — cập nhật Tuần 12

Giải thích chi tiết: [`TaiLieu_Tuan12.md`](./TaiLieu_Tuan12.md); danh sách chức năng theo vai trò: [`ChucNang_Tuan10-12.md`](./ChucNang_Tuan10-12.md).

### 6.1. Chủ đề kiến thức và mức thành thạo
- Giảng viên tạo chủ đề cho khóa (tên không trùng) và gắn chủ đề cho bài học; "Gợi ý chủ đề" chỉ đề xuất (cosine e5 ≥ 0.78, cách điểm cao nhất ≤ 0.015), giảng viên xác nhận.
- Mức thành thạo theo chủ đề của câu hỏi; câu chưa gắn chủ đề dùng bài học của quiz. Chỉ dùng câu **đã chấm xong** của quiz mà sinh viên **đã được xem điểm**.
- Công thức: tỷ lệ đúng `final_score/points`, trọng số `0.5^(ngày/14)` (bài luyện tập × 0.5), `mastery = (Σw·r + 1)/(Σw + 2)`.
- Tính lại khi có `QUIZ_GRADED`, `LESSON_COMPLETE`, `ASSIGNMENT_SUBMIT`, `COURSE_ENROLL` (queue `ai.adaptive`), sau khi luyện tập / ôn thẻ; gom 30 giây theo sinh viên × khóa; tự làm mới khi dữ liệu cũ hơn 30 phút.

### 6.2. Lộ trình gợi ý (Adaptive Engine, không dùng LLM)
- Loại gợi ý: `DEADLINE` (hết hạn trong 72 giờ, chưa nộp), `REMEDIATE` (chủ đề yếu: mastery < 0.6, đúng < 65%, ≥ 2 câu; kèm bài và tài liệu nên đọc), `PRACTICE`, `NEXT` (bài đầu tiên chưa hoàn thành), `REVIEW_FLASHCARDS`.
- Điểm: `0.35·urgency + 0.30·need + 0.20·sequence + 0.15·peer_success`; `peer_success` cần ≥ 5 bạn đã học bài, thiếu thì chuẩn hóa lại trọng số.
- Vòng đời: `PENDING → ACCEPTED → DONE`; `SKIPPED` không gợi ý lại trong 3 ngày; `EXPIRED` khi quá hạn / không còn phù hợp. DONE tự động khi nộp bài, hoàn thành bài, chủ đề hết yếu, đã luyện, hết thẻ đến hạn.
- Realtime `recommendations:updated` (trạng thái đầy đủ + `updated_at`) tới `user:<id>`. Sự kiện `RECOMMENDATION_SHOWN/CLICKED/SKIPPED` chỉ do server phát.

### 6.3. Sinh nội dung bằng AI
- Mọi tác vụ (`SUMMARY`, `NOTES`, `QUIZ_DRAFT`, `PRACTICE_SET`, `FLASHCARD_SET`) chạy nền qua queue `ai.generate`, tiến độ realtime `ai:job_updated`; cache theo hash nội dung nguồn + tham số + phiên bản prompt.
- LLM trả JSON, kiểm tra bằng pydantic, sai định dạng được sửa đúng 1 lần, vẫn sai thì `FAILED` (sinh viên được hoàn lượt).
- Hạn mức sinh viên: 20 lượt tạo **mới** / ngày (Admin chỉnh được); khóa tắt AI thì từ chối mọi yêu cầu.
- **AI không tự công bố, không tự ghi đè**: tóm tắt chỉ vào `Lessons.summary` khi giảng viên duyệt; câu hỏi chỉ vào quiz **DRAFT** khi giảng viên chọn; giảng viên ẩn được ghi chú / bộ thẻ AI. Nội dung AI luôn có nhãn.
- Tóm tắt có cảnh báo "có thể đã cũ" khi nội dung bài / tài liệu đổi sau lúc duyệt.
- Câu hỏi AI phải qua bộ kiểm tra (đúng loại; một lựa chọn đúng 1 đáp án; 3–6 lựa chọn không trùng; đáp án nằm trong lựa chọn; cấm "Tất cả các đáp án trên"; có giải thích và đoạn nguồn; điền khuyết có đúng một chỗ trống), loại câu trùng câu đã có trong khóa (cosine > 0.92), rồi lms-api kiểm tra lại bằng `questionContractSchema` khi thêm (`POST /api/quizzes/:id/ai-drafts`, quiz phải DRAFT). Câu bị loại hiển thị kèm lý do.

### 6.4. Luyện tập và flashcard
- Luyện tập: không vào sổ điểm, không tính tiến độ khóa; ưu tiên câu ngân hàng đề (bỏ câu đang nằm trong quiz đã công bố chưa hết hạn), thiếu mới dùng câu AI (dùng chung cả lớp); không trả đáp án trước khi nộp; khóa khi đang làm quiz; sinh viên báo được câu sai.
- Flashcard: bộ thẻ AI dùng chung cả khóa, thêm vào bộ ôn không trùng; SM-2 tính ở server (Again/Hard/Good/Easy = 1/3/4/5; q < 3 → interval 1; q ≥ 3 → 1, 6, round(interval·EF); `EF = max(1.3, EF + 0.1 − (5−q)(0.08 + (5−q)·0.02))`).
- Nhắc ôn 19:00 giờ Việt Nam: tối đa 1 thông báo / sinh viên / ngày, chỉ khi có thẻ đến hạn mà hôm đó chưa ôn.

### 6.5. Giao diện và quản trị
- Trợ lý AI trên trang học (Hỏi đáp, Tìm kiếm, Lộ trình, Ôn tập, Luyện tập, Ghi chú + thao tác nhanh), trang `/assistant`, widget "Lộ trình của bạn" ở `/student` và trang học, cập nhật realtime; ẩn hoàn toàn khi khóa tắt AI.
- Admin: thống kê AI (lượt theo ngày và chức năng, token, tỷ lệ lỗi, độ trễ, 👍/👎), hạn mức mỗi sinh viên / ngày (`System_Settings`, có hiệu lực ngay), bật / tắt AI theo khóa.

