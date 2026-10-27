# E2E mobile ↔ backend

Chạy lúc 2026-10-27T05:29:25.192Z trên lms_db_test · 37 PASS · 0 SKIP · 0 FAIL

| Vai trò | Bước | Kết quả | ms | Ghi chú |
|---|---|---|---|---|
| stack | health lms-api | PASS | 17 | healthy |
| stack | health collab | PASS | 6 | ok |
| stack | health analytics | PASS | 9 | ok |
| stack | health ai | PASS | 34 | ready |
| SV 22692271 | đăng nhập bằng MSSV | PASS | 342 |  |
| SV 22692271 | khóa học của tôi | PASS | 50 | 4 khóa |
| SV 22692271 | chi tiết khóa (outline, không kèm HTML bài học) | PASS | 167 |  |
| SV 22692271 | bài học → mapLesson | PASS | 48 | 0 chủ đề |
| SV 22692271 | đánh dấu hoàn thành bài | PASS | 60 | hoàn thành |
| SV 22692271 | làm quiz: bắt đầu → lưu nháp → nộp → trạng thái chấm | PASS | 425 | quiz "Quiz 2: Cấu trúc dữ liệu và NumPy" → COMPLETED |
| SV 22692271 | nộp bài tập | PASS | 111 | Bài tập lớn - Microservices |
| SV 22692271 | lịch → mapCalendarEvent | PASS | 60 | 27 sự kiện |
| SV 22692271 | thông báo: danh sách, số chưa đọc, đánh dấu đã đọc | PASS | 35 | 2 thông báo, 2 chưa đọc |
| SV 22692271 | bảng điểm → mapTranscriptCourse | PASS | 45 |  |
| SV 22692271 | phân tích cá nhân: /me, /me/daily | PASS | 114 |  |
| SV 22692271 | mức thành thạo → mapMasteryUnit | PASS | 62 | 0 đơn vị |
| SV 22692271 | gợi ý học tập | PASS | 637 |  |
| SV 22692271 | AI Tutor (SSE) | PASS | 260 |  |
| SV 22692271 | Socket.IO: chat realtime + learning:ping | PASS | 236 | "Trần Thị Bình" |
| GV giangvien@lms.edu.vn | đăng nhập bằng email | PASS | 207 |  |
| GV giangvien@lms.edu.vn | màn Tổng quan: 5 request | PASS | 114 | 5 request · 1 bài + 0 lượt quiz chờ chấm |
| GV giangvien@lms.edu.vn | danh sách học viên → trang nguy cơ | PASS | 64 | 3 học viên |
| GV giangvien@lms.edu.vn | gửi lời nhắc → SV nhận notification:new qua socket | PASS | 72 | SV nhận realtime |
| GV giangvien@lms.edu.vn | chấm bài từ hàng đợi | PASS | 96 | "Bài tập lớn - Microservices" |
| GV giangvien@lms.edu.vn | tạo buổi học trực tuyến | PASS | 27 |  |
| GV giangvien@lms.edu.vn | sửa khóa sai dữ liệu → 400 VALIDATION_ERROR | PASS | 11 |  |
| Admin admin@lms.edu.vn | đăng nhập | PASS | 206 |  |
| Admin admin@lms.edu.vn | danh sách người dùng + tổng quan | PASS | 64 | 49 tài khoản |
| Admin admin@lms.edu.vn | thêm sinh viên → normalizeAdminUser → xóa | PASS | 295 |  |
| Admin admin@lms.edu.vn | khóa tài khoản → SV bị chặn ngay ở mọi service → mở khóa | PASS | 282 |  |
| Admin admin@lms.edu.vn | danh mục khóa nháp + khóa riêng tư | PASS | 32 |  |
| Admin admin@lms.edu.vn | thống kê AI | PASS | 50 |  |
| Bảo mật | first-login 22692272: tempToken không dùng được như phiên | PASS | 221 |  |
| Bảo mật | người ngoài không đọc / gửi được tin của cuộc trò chuyện | PASS | 267 |  |
| Bảo mật | khóa nháp cần quyền; ai-service trả lỗi 422 đúng định dạng | PASS | 19 |  |
| Bảo mật | refresh token xoay vòng | PASS | 212 |  |
| SV 22692271 | danh sách nhóm (fixture shape thật) | PASS | 55 | 3 nhóm |
