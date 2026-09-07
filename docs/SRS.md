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

## 4. QUY CHUẨN SỰ KIỆN HỌC TẬP (ACTIVITY LOGS)

Dữ liệu sự kiện học tập được chuẩn hóa theo định dạng rút gọn từ **xAPI (Experience API)**:
- `user_id`: UUID người thực hiện
- `event_type`: Loại hành vi:
  - `COURSE_VIEW`: Xem trang khóa học
  - `COURSE_ENROLL`: Đăng ký khóa học
  - `LESSON_START`: Bắt đầu xem bài học
  - `LESSON_COMPLETE`: Đánh dấu hoàn thành bài học
  - `QUIZ_START`: Bắt đầu làm bài kiểm tra
  - `QUIZ_SUBMIT`: Nộp bài kiểm tra kèm số điểm đạt được
- `entity_type`: `COURSE` | `LESSON` | `QUIZ` | `MATERIAL`
- `entity_id`: UUID của thực thể tương ứng
- `metadata`: Dữ liệu bổ sung (JSON) như thời gian xem, số điểm, thiết bị
