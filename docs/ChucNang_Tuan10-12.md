# CHỨC NĂNG ĐÃ HOÀN THÀNH TUẦN 10–12
## Learning Analytics · AI Tutor · Cảnh báo sớm · Adaptive Learning · Nội dung do AI tạo · Trợ lý học tập AI

Đề tài: *AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace*
Nhóm thực hiện: Lê Minh Tuấn, Lê Huỳnh Công Tiếp

Tài liệu liệt kê **mọi chức năng đã làm trong tuần 10–12, theo từng vai trò**: dùng ở đâu, làm được gì, quy tắc nghiệp vụ.
Giải thích kỹ thuật (công thức, mô hình, luồng dữ liệu): [`TaiLieu_Tuan10-11.md`](./TaiLieu_Tuan10-11.md) và [`TaiLieu_Tuan12.md`](./TaiLieu_Tuan12.md).
Cài đặt, tài khoản, dữ liệu mẫu: [`RUN_GUIDE.md`](../RUN_GUIDE.md).

---

## 1. Tổng quan theo tuần

| Tuần | Nhóm chức năng | Nội dung chính |
| :-: | :-- | :-- |
| 10 | Learning Analytics | Chuẩn hóa sự kiện học tập (RabbitMQ), analytics-service, Engagement Score, đo thời gian học thực, dashboard giảng viên và trang tiến độ sinh viên cập nhật realtime |
| 10 | Nền tảng AI | ai-service (FastAPI), đưa bài học và tài liệu (PDF, DOCX, PPTX…) vào cơ sở dữ liệu vector Qdrant, chuẩn bị dữ liệu OULAD |
| 11 | Tìm kiếm ngữ nghĩa | Tìm theo ý nghĩa trong bài giảng và tài liệu, cả câu hỏi tiếng Anh, mở đúng bài / đúng trang PDF |
| 11 | AI Tutor | Hỏi đáp dựa trên tài liệu khóa học, trả lời dạng stream, có trích dẫn, từ chối khi không có tài liệu, chỉ gợi ý với bài tập chưa tới hạn, khóa khi đang làm quiz |
| 11 | Cảnh báo sớm | Mô hình bỏ học / trượt môn huấn luyện trên OULAD, mức nguy cơ LOW/MEDIUM/HIGH kèm lý do, cảnh báo giảng viên, công cụ can thiệp |
| 12 | Adaptive Learning | Chủ đề kiến thức, mức thành thạo theo chủ đề, lộ trình gợi ý tự cập nhật realtime |
| 12 | Nội dung do AI tạo | Tóm tắt bài (giảng viên duyệt), ghi chú học tập, câu hỏi quiz (giảng viên chọn), câu luyện tập, bộ thẻ ghi nhớ |
| 12 | Ôn tập | Luyện tập cá nhân không tính điểm, flashcard ôn theo SM-2, nhắc ôn 19:00 |
| 12 | Trợ lý AI và quản trị | Trợ lý 6 tab trên trang học, trang `/assistant`, thống kê AI, hạn mức và bật/tắt AI cho Admin |

---

## 2. Sinh viên

### 2.1. Học bài (`/courses/<id>/learn`)

| Chức năng | Cách dùng | Quy tắc |
| :-- | :-- | :-- |
| Đo thời gian học thực | Tự động khi mở bài | Chỉ tính khi tab đang hiển thị và có thao tác; mở nhiều tab vẫn chỉ tính 1 phút / phút |
| Tìm kiếm ngữ nghĩa | Ô tìm kiếm ở cột trái (và trang khóa học, trang `/student`) | Chỉ tìm trong khóa mình được học; không có nội dung liên quan thì báo không tìm thấy thay vì trả kết quả gượng ép |
| **Lộ trình của bạn** | Cột trái trang học (3 gợi ý của khóa) | Bấm để mở đúng nơi cần làm; nút ✕ bỏ qua gợi ý 3 ngày; tự cập nhật khi bạn nộp bài, hoàn thành bài, luyện tập, ôn thẻ |
| Tóm tắt bài | Khung "Tóm tắt cốt lõi" dưới nội dung bài | Tóm tắt do AI tạo có nhãn "AI tạo · GV đã duyệt" |
| Thanh "Học cùng AI" | Dưới nội dung bài | Mở nhanh ghi chú, thẻ ghi nhớ, kiểm tra 5 câu, hỏi AI về bài này |
| **Trợ lý AI** | Nút "Trợ lý AI" góc phải | 6 tab (mục 2.2); ẩn khi giảng viên tắt AI của khóa |

### 2.2. Trợ lý học tập AI

| Tab / thao tác | Làm được gì |
| :-- | :-- |
| **Hỏi đáp** (AI Tutor) | Hỏi về nội dung khóa; câu trả lời hiện dần, có số trích dẫn [n] bấm được để xem đoạn tài liệu; đánh giá 👍/👎; lịch sử hội thoại. Câu hỏi giống đề bài tập chưa tới hạn → chỉ gợi ý hướng làm. Ngoài phạm vi tài liệu → từ chối. Đang làm quiz → bị khóa. Hạn mức mặc định 50 câu/ngày (hiển thị số câu còn lại) |
| **Tìm kiếm** | Tìm theo ý nghĩa trong bài giảng và tài liệu của khóa |
| **Lộ trình** | Danh sách gợi ý của khóa + **mức thành thạo theo từng chủ đề** (thanh màu, %) |
| **Ôn tập** | Số thẻ đến hạn, nút "Ôn ngay"; bộ thẻ AI của bài đang học, "Thêm vào bộ ôn" |
| **Luyện tập** | "Kiểm tra nhanh 5 câu" của bài; các chủ đề nên luyện (chủ đề yếu); lịch sử các lượt luyện |
| **Ghi chú** | Ghi chú học tập AI của bài: khái niệm, định nghĩa, ví dụ, điều cần nhớ |
| Giải thích đoạn đang chọn | Bôi đen một đoạn trong bài → bấm → AI Tutor giải thích đoạn đó |
| Tóm tắt bài này / Tạo flashcard / Kiểm tra nhanh 5 câu | Chuyển tới tab Ghi chú / Ôn tập / mở bài luyện tập |

### 2.3. Lộ trình gợi ý

| Loại | Ví dụ lý do hiển thị | Bấm vào |
| :-- | :-- | :-- |
| Sắp hết hạn | Bài tập "Bài tập 2" hết hạn sau 20 giờ, bạn chưa nộp. | Mở hộp nộp bài / trang quiz |
| Cần ôn lại | Bạn đúng 33% câu chủ đề "Chuẩn hóa dữ liệu", nên xem lại bài "Chuẩn hóa dữ liệu" và tài liệu "chuong3.pdf" (trang 12). | Mở bài (tài liệu mở đúng trang) |
| Luyện tập | Luyện 5 câu chủ đề "Chuẩn hóa dữ liệu" để củng cố (mức thành thạo hiện tại 40%). | Mở bài luyện tập |
| Học tiếp | Bài tiếp theo: "Truy vấn SQL cơ bản". | Mở bài |
| Ôn thẻ | 12 thẻ ghi nhớ đến hạn ôn hôm nay. | Mở hộp thoại ôn thẻ |

Gợi ý tự chuyển "đã xong" khi bạn làm xong việc tương ứng (nộp bài, hoàn thành bài, chủ đề hết yếu, đã luyện, đã ôn hết thẻ). Mức thành thạo chỉ dùng các bài kiểm tra **đã được công bố điểm**.

### 2.4. Luyện tập và ôn thẻ

| Chức năng | Cách dùng | Quy tắc |
| :-- | :-- | :-- |
| Luyện tập 5 câu | Từ gợi ý, tab Luyện tập, hoặc "Kiểm tra nhanh 5 câu" | **Không tính điểm, không tính tiến độ khóa**; ưu tiên câu ngân hàng đề của giảng viên, thiếu mới dùng câu AI (ghi rõ "Câu hỏi do AI tạo để luyện tập"); nộp là thấy ngay đúng/sai, đáp án, giải thích, nguồn; có nút **"Báo câu sai"**; bị khóa khi đang làm quiz; kết quả giúp cập nhật mức thành thạo và lộ trình |
| Bộ thẻ ghi nhớ | Tab Ôn tập → "Tạo bộ thẻ" (nếu bài chưa có) → "Thêm vào bộ ôn" | Bộ thẻ dùng chung cả lớp; thêm lại không bị trùng |
| Ôn thẻ | Nút "Ôn ngay" hoặc thông báo nhắc | Lật thẻ (phím cách), tự đánh giá **Quên / Khó / Nhớ / Dễ** (phím 1–4); mỗi nút hiển thị số ngày tới lần ôn sau; thẻ nhớ tốt thì lâu mới quay lại (SM-2) |
| Nhắc ôn | Tự động lúc 19:00 | Tối đa 1 thông báo/ngày, chỉ khi có thẻ đến hạn mà hôm đó chưa ôn |
| Ghi chú học tập | Tab Ghi chú → "Tạo ghi chú" | Dùng chung cả lớp; có nhãn "AI tạo" |
| Hạn mức tạo nội dung AI | — | Mặc định 20 lượt tạo **mới** / ngày; nội dung đã có sẵn xem tự do; lỗi thì được hoàn lượt |

### 2.5. Trang `/student` và `/assistant`

| Trang | Nội dung |
| :-- | :-- |
| `/student` | Widget **"Lộ trình của bạn"** gộp mọi khóa đang học (cập nhật realtime); tab **"Phân tích học tập"**: Engagement Score của mình và gợi ý cải thiện, so với trung bình lớp (khi lớp ≥ 5 người), hạn nộp sắp tới, điểm đã công bố; lịch học; khóa học |
| `/assistant` | Chọn khóa; danh sách hội thoại AI Tutor (cột trái), khung chat (giữa), **nguồn của câu trả lời gần nhất** và lộ trình (cột phải) |
| Thông báo | Chuông thông báo nhận realtime: nhắc nhở của giảng viên, nhắc ôn thẻ, … |

Sinh viên **không bao giờ thấy điểm hay mức nguy cơ** của mình; chỉ nhận gợi ý và lời nhắc mang tính hỗ trợ.

---

## 3. Giảng viên

### 3.1. Phân tích học tập (trang khóa học → tab "Phân tích học tập")

| Chức năng | Mô tả |
| :-- | :-- |
| Thẻ KPI | Đang học (trực tiếp), nguy cơ cao, cần theo dõi, hoạt động 7 ngày, tiến độ, Engagement, nộp đúng hạn, điểm TB, chậm tiến độ |
| Panel "Cần chú ý" | Sinh viên nguy cơ cao / trung bình kèm lý do dễ hiểu (tối đa 3) |
| Bảng sinh viên | Lọc, sắp xếp, tìm kiếm theo Engagement, nguy cơ, tiến độ, điểm |
| Heatmap giờ học, phễu hoàn thành bài, luồng "Hoạt động mới" | Cập nhật realtime khi sinh viên học / nộp bài |
| Drawer chi tiết sinh viên | Xác suất bỏ học / trượt môn, lý do, dự kiến % hoàn thành, biểu đồ diễn biến, Engagement từng thành phần, phút học 30 ngày, điểm, hoạt động gần đây |
| Can thiệp | Gửi nhắc nhở (mẫu soạn sẵn, sửa được, sinh viên nhận realtime), ghi chú, bỏ qua (bắt buộc lý do), lịch sử xử lý |
| Cảnh báo `AI_ALERT` | Thông báo khi sinh viên chuyển lên mức nguy cơ cao hơn (gộp nhiều sinh viên trong một thông báo) |
| Tính lại | Chạy lại Engagement và nguy cơ (giới hạn 1 lần/phút/khóa) |

### 3.2. Soạn bài (LessonModal)

| Chức năng | Cách dùng | Quy tắc |
| :-- | :-- | :-- |
| Chủ đề kiến thức | Chọn chủ đề cho bài, thêm chủ đề mới ngay tại chỗ | Chủ đề dùng để tính mức thành thạo và lộ trình; tên không trùng trong khóa |
| Gợi ý chủ đề | Nút "Gợi ý chủ đề" | AI chọn các chủ đề gần nội dung bài nhất; giảng viên kiểm tra rồi lưu |
| **Tóm tắt bằng AI** | Chọn độ dài → "Tạo tóm tắt bằng AI" → xem tiến độ → sửa bản nháp → "Duyệt & dùng làm tóm tắt" | AI không tự ghi đè tóm tắt; bài đổi nội dung sau khi duyệt → cảnh báo "Tóm tắt có thể đã cũ"; "Tạo bản khác" để AI viết lại |
| Trạng thái xử lý tài liệu | Khi tải tài liệu | Hiển thị realtime tài liệu đã được AI đọc hay lỗi (kèm lý do) |

### 3.3. Soạn quiz (QuizBuilder → bước "Câu hỏi")

| Chức năng | Cách dùng | Quy tắc |
| :-- | :-- | :-- |
| **Tạo câu hỏi bằng AI** | Chọn bài nguồn (tối đa 5) và/hoặc chủ đề, số câu (1–20), loại câu (một lựa chọn, nhiều lựa chọn, đúng/sai, trả lời ngắn, điền khuyết), độ khó, mức Bloom — hoặc **"Theo ma trận đề"** | Mỗi câu có đáp án, giải thích, độ khó, Bloom và **đoạn nguồn**; câu không đạt kiểm tra hoặc trùng câu đã có bị loại **kèm lý do** |
| Chọn câu để thêm | Đánh dấu câu muốn dùng → "Thêm N câu vào quiz" | Chỉ thêm vào **quiz nháp**; câu có nhãn **"AI"** và khung nguồn khi sửa; giảng viên sửa được và **tự bấm công bố** |
| Theo ma trận đề | Bật "Theo ma trận đề" | AI soạn bù các dòng ma trận còn thiếu câu (đúng chủ đề, độ khó, Bloom, loại câu, điểm); loại câu AI chưa hỗ trợ được ghi chú |

### 3.4. Quản lý nội dung AI cho sinh viên

| Chức năng | Ở đâu |
| :-- | :-- |
| Ẩn ghi chú AI / bộ thẻ AI không phù hợp | Trợ lý AI trên trang học (tab Ghi chú / Ôn tập) → "Ẩn với sinh viên" / "Ẩn bộ thẻ" |
| Bật / tắt AI cho khóa | "Chỉnh sửa khóa học" → công tắc "AI Tutor cho sinh viên"; tắt thì Trợ lý AI của sinh viên ẩn ngay, AI Tutor và các yêu cầu tạo nội dung AI bị từ chối; lộ trình gợi ý (không dùng LLM) và luyện tập bằng ngân hàng đề vẫn hoạt động |
| Xem mức thành thạo, lộ trình của một sinh viên | API `GET /api/ai/mastery?course_id&user_id`, `GET /api/ai/recommendations?course_id&user_id` |
| Nhận báo câu luyện tập sai | Sự kiện realtime `ai:question_reported` tới phòng giảng viên của khóa (dữ liệu lưu trong bài luyện tập) |
| Trang `/assistant` | Dùng AI Tutor trên khóa mình dạy (không giới hạn số câu theo ngày) |

---

## 4. Quản trị viên (`/admin` → tab "Thống Kê AI")

| Chức năng | Mô tả |
| :-- | :-- |
| Thống kê AI | Lượt dùng theo ngày và chức năng (AI Tutor, tìm kiếm, tóm tắt, ghi chú, câu hỏi quiz, câu luyện tập, thẻ ghi nhớ), số người dùng, token vào/ra, tỷ lệ lỗi, độ trễ TB, mức hài lòng 👍/👎, tác vụ sinh nội dung theo trạng thái; khoảng 7/14/30/90 ngày |
| Hạn mức / ngày | Câu hỏi AI Tutor và lượt tạo nội dung AI mới cho mỗi sinh viên; lưu là có hiệu lực ngay |
| AI theo khóa | Lượt dùng, lỗi của từng khóa; bật / tắt AI cho khóa |

Ngoài ra (các tuần trước): quản lý người dùng, duyệt giảng viên, import sinh viên, danh mục khóa học.

---

## 5. Phía hệ thống

| Chức năng | Mô tả ngắn |
| :-- | :-- |
| Sự kiện học tập | 27+ loại sự kiện chuẩn hóa, gửi bền vững qua RabbitMQ (ghi thẳng DB khi RabbitMQ lỗi), chống giả mạo từ trình duyệt, chống trùng khi F5 |
| analytics-service | Xử lý theo lô, thống kê theo ngày, Engagement Score 0–100 (5 thành phần), KPI lớp, job ban đêm |
| Realtime | Mọi service đẩy dữ liệu qua kênh Redis `collab:sync` → collab-service phát vào room `user:<id>` / `course:<id>:staff` |
| RAG | Trích văn bản → chia đoạn → embedding `multilingual-e5-large` + BM25 → Qdrant; tự cập nhật khi bài / tài liệu thay đổi |
| Mô hình nguy cơ | Logistic Regression hiệu chỉnh xác suất, huấn luyện trên OULAD; chạy trên dữ liệu LMS với cùng bộ đặc trưng |
| Mức thành thạo + Adaptive Engine | Consumer `ai.adaptive` (gom 30 giây), công thức bán rã 14 ngày + làm mượt Bayes, điểm xếp hạng 4 yếu tố, vòng đời PENDING → ACCEPTED → DONE / SKIPPED / EXPIRED |
| Khung sinh nội dung AI | Hàng đợi `ai.generate`, cache theo nội dung nguồn, JSON có kiểm tra (sửa 1 lần), tiến độ realtime, hạn mức, phục hồi khi khởi động lại |
| Kiểm soát chất lượng câu hỏi AI | Bộ kiểm tra hình thức, chống trùng (cosine > 0,92), lms-api kiểm tra lại bằng hợp đồng câu hỏi dùng chung |
| Nhắc ôn thẻ | Job 19:00 giờ Việt Nam, 1 lần/ngày/sinh viên |
| Riêng tư | Không gửi tên, email, MSSV lên LLM; sinh viên không thấy nguy cơ; mức thành thạo không dùng điểm chưa công bố |

---

## 6. Kịch bản demo nhanh (dữ liệu mẫu)

Tài khoản: sinh viên `22692271` hoặc `23110001`…`23110036` (mật khẩu `Sinhvien@123456`), giảng viên `gv.hoa@lms.edu.vn` (`Giangvien@123456`), admin `admin@lms.edu.vn` (`Admin@123456`). Danh sách đầy đủ ở mục 4 của `RUN_GUIDE.md`.

1. **Sinh viên** vào khóa *Cơ sở dữ liệu* → "Vào học": xem widget Lộ trình ở cột trái; mở **Trợ lý AI** → tab Lộ trình xem mức thành thạo theo chủ đề.
2. Làm quiz đang mở và cố ý sai nhiều câu chủ đề "Giao dịch và ACID" → khoảng 30 giây sau widget tự đổi sang gợi ý ôn bài và luyện tập chủ đề đó.
3. Bấm gợi ý "Luyện 5 câu…" → làm bài luyện tập (lần đầu chờ AI soạn kho câu) → xem đáp án, giải thích, thử "Báo câu sai".
4. Bấm "Bài tiếp theo" → học → "Hoàn thành bài học" → gợi ý chuyển xong, widget hiện bài kế tiếp.
5. Tab Ôn tập → "Tạo bộ thẻ" → "Thêm vào bộ ôn" → "Ôn ngay": lật thẻ, chấm Quên/Khó/Nhớ/Dễ.
6. Bôi đen một đoạn trong bài → "Giải thích đoạn đang chọn".
7. **Giảng viên** mở bài trong trang khóa học → "Sửa bài học" → "Tạo tóm tắt bằng AI" → sửa → duyệt; sinh viên tải lại trang học thấy tóm tắt có nhãn AI.
8. Tạo quiz nháp → bước Câu hỏi → "Tạo câu hỏi bằng AI" → chọn bài → xem câu và câu bị loại → thêm câu → câu có nhãn AI và nguồn.
9. Tab "Phân tích học tập": xem sinh viên vừa thao tác cập nhật realtime, xử lý một sinh viên nguy cơ cao (gửi nhắc nhở).
10. **Admin** → `/admin` → "Thống Kê AI": xem lượt dùng, lỗi, đánh giá; đổi hạn mức; tắt AI của một khóa rồi xem Trợ lý của sinh viên biến mất.
