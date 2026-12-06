# Hệ thống Quiz, ma trận đề và XML

## Phạm vi

Quiz mới dùng cơ sở dữ liệu làm nguồn dữ liệu chính. XML là định dạng trao đổi và snapshot bất biến, gồm hai loại:

- `quizBlueprint`: chỉ chứa metadata và các dòng ma trận đề.
- `quizPackage`: chứa cấu hình quiz, ma trận, câu hỏi, đáp án, quy tắc chấm và tham chiếu media.

Phiên bản schema hiện tại là `1.0`. Các JSON có cấu trúc được đặt trong CDATA với thuộc tính `encoding="json"` để bảo toàn dữ liệu Unicode và dễ mở rộng mà không phá tương thích.

## Luồng nghiệp vụ

1. Giảng viên tạo quiz ở trạng thái `DRAFT`, soạn thủ công, lấy snapshot từ ngân hàng câu hỏi, hoặc nhập DOCX/XML.
2. Giảng viên khai báo ma trận theo chủ đề/chương, CLO, Bloom, độ khó, loại câu, số câu và điểm mỗi câu.
3. Hệ thống so sánh đề thực tế với ma trận. Sai lệch được cảnh báo; giảng viên vẫn có thể xác nhận để phát hành.
4. Khi phát hành, hệ thống khóa nội dung câu hỏi và lưu snapshot XML có checksum SHA-256 trên Cloudinary ở chế độ authenticated.
5. Muốn sửa đáp án của đề đã phát hành, giảng viên phải dùng API sửa đáp án. Hệ thống lưu audit revision, chấm lại toàn bộ bài liên quan và thông báo cho học viên nếu điểm thay đổi.
6. Giảng viên có thể đưa package vào ngân hàng đề XML với ba mức quyền: `PRIVATE` chỉ chủ sở hữu xem/dùng; `RESTRICTED` chỉ người có link hợp lệ xem/tải/dùng và không hiện trong danh sách khám phá; `PUBLIC` hiện với giảng viên/admin đã đăng nhập. Chuyển đề về `PRIVATE` vô hiệu hóa quyền truy cập của mọi link đã tạo. Quyền chia sẻ trực tiếp theo tài khoản cũ không thay thế được link.
7. Khi tạo quiz, giảng viên có thể chọn chia sẻ ngay vào ngân hàng chung (`PUBLIC`). Với quiz đã có, tab Ma trận & XML cho phép xuất package hoặc phát hành một phiên bản mới lên ngân hàng.
8. Ngân hàng nhận trực tiếp file `quizPackage` XML. File được kiểm tra cấu trúc, phiên bản schema, câu hỏi và đáp án trước khi lưu thành snapshot để các giảng viên khác tải hoặc sao chép.

## Loại câu hỏi và chấm điểm

Hệ thống hỗ trợ Single Choice, Multiple Choice, True/False, Yes/No, Short Answer, Fill Blank, Essay, Numeric, Matching, Ordering, Dropdown, Rating, Likert, Image Choice, Hotspot, Drag & Drop, Code và File Upload.

- Câu khách quan được chấm tự động; nhiều thành phần được cộng điểm từng phần và không trừ điểm.
- Short Answer/Fill Blank có tùy chọn phân biệt hoa thường và dấu tiếng Việt.
- Numeric hỗ trợ sai số tuyệt đối và tương đối.
- Rating/Likert có thể được loại khỏi tổng điểm hoặc cấu hình thang điểm.
- Code lưu chương trình và test case; LMS API tạo job PostgreSQL, worker riêng chấm trong container Docker bị giới hạn tài nguyên. Không thực thi mã sinh viên trong tiến trình LMS API.
- Essay/File Upload chuyển sang `PENDING_MANUAL` cho đến khi giảng viên chấm đủ.

## Nhập dữ liệu

- DOCX: đọc nội dung, định dạng đánh dấu đáp án và ảnh nhúng trong OpenXML; ảnh được tải lên Cloudinary rồi ghi vào `content_blocks`.
- XML: chỉ nhận `quizPackage` schema `1.0`; có thể append hoặc replace câu hỏi của quiz nháp.
- CSV/JSON/TXT: tiếp tục hỗ trợ tương thích với luồng cũ.

Riêng câu Code, nút **Mẫu CSV** trong editor tải file test case mẫu. Có thể nhập file `.csv` UTF-8 (tối đa 1 MB) để thay toàn bộ hoặc thêm vào các test hiện có; dữ liệu được đọc ở trình duyệt rồi lưu cùng `grading_config.testCases`, không tải file CSV lên máy chủ. Dòng đầu phải là `stdin,expectedOutput,weight,hidden`. `stdin` và `expectedOutput` là nội dung nguyên văn; đặt trong dấu nháy kép nếu có dấu phẩy hoặc xuống dòng, và dùng `""` để ghi một dấu nháy kép. `weight` là số dương (để trống mặc định 1), `hidden` nhận `true`/`false` hoặc `1`/`0` (để trống mặc định false). Cần ít nhất một test có `expectedOutput` và tối đa 20 test theo giới hạn hiện tại của hợp đồng dữ liệu.

XML bị giới hạn 25 MB và 100.000 element. Parser từ chối `DOCTYPE`/`ENTITY` để chống XXE. XSD tham khảo nằm tại `docs/schemas`, còn validation nghiệp vụ đầy đủ được thực hiện trong API.

## API chính

- `/api/quizzes/:id/blueprint`, `/validate`, `/publish`
- `/api/quizzes/:id/export/blueprint`, `/export/package`, `/import-xml`
- `/api/quiz-templates`
- `/api/quiz-templates/import-xml`
- `/api/quiz-templates/:id/copy` (tạo quiz mới hoặc thay toàn bộ quiz nháp bằng một version XML)
- `/api/quizzes/:id/attempts/start`, `/api/quizzes/attempts/:attemptId/answers`, `/submit`
- `/api/quizzes/attempts/:attemptId/answers/:answerId/grade`
- `/api/quizzes/:quizId/questions/:questionId/answer-key`

## Triển khai

```bash
npm install
npm run db:generate
npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
npm run build --workspace=services/lms-api
npm run build --workspace=apps/web
```

Không dùng `db:push` trên môi trường đã có dữ liệu cho thay đổi này. Migration `202609220001_quiz_redesign` chứa phần backfill quiz, câu hỏi và attempt cũ.

Cloudinary là bắt buộc cho snapshot XML authenticated và ảnh DOCX. Bài Code đã nộp ở trạng thái `AUTO_GRADING` cho tới khi worker xử lý xong; lỗi Docker được thử lại, không tính điểm 0 oan. Trên Windows, chạy `npm.cmd run setup:code-worker` để chuẩn bị image, sau đó chạy `npm.cmd run dev:code-worker` trong PowerShell riêng. Kiểm tra 10 ngôn ngữ và luồng chấm trên database test bằng `npm run smoke:code-worker` và `npm run smoke:code-flow`.
