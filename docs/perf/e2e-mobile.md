# E2E mobile ↔ backend

Chạy lúc 2026-10-28T01:26:38.862Z trên lms_db_test · 45 PASS · 0 SKIP · 0 FAIL

| Vai trò | Bước | Kết quả | ms | Ghi chú |
|---|---|---|---|---|
| stack | health lms-api | PASS | 16 | healthy |
| stack | health collab | PASS | 4 | ok |
| stack | health analytics | PASS | 7 | ok |
| stack | health ai | PASS | 22 | ready |
| SV 22692271 | đăng nhập bằng MSSV | PASS | 193 |  |
| SV 22692271 | khóa học của tôi | PASS | 24 | 4 khóa |
| SV 22692271 | chi tiết khóa (outline, không kèm HTML bài học) | PASS | 52 |  |
| SV 22692271 | bài học → mapLesson | PASS | 38 | 0 chủ đề |
| SV 22692271 | đánh dấu hoàn thành bài | PASS | 54 | hoàn thành |
| SV 22692271 | làm quiz: bắt đầu → lưu nháp → nộp → trạng thái chấm | PASS | 369 | quiz "Quiz 2: Cấu trúc dữ liệu và NumPy" → COMPLETED |
| SV 22692271 | nộp bài tập | PASS | 67 | Bài tập lớn - AI & RAG |
| SV 22692271 | lịch → mapCalendarEvent | PASS | 54 | 27 sự kiện |
| SV 22692271 | thông báo: danh sách, số chưa đọc, đánh dấu đã đọc | PASS | 35 | 2 thông báo, 2 chưa đọc |
| SV 22692271 | bảng điểm → mapTranscriptCourse | PASS | 43 |  |
| SV 22692271 | phân tích cá nhân: /me, /me/daily | PASS | 36 |  |
| SV 22692271 | mức thành thạo → mapMasteryUnit | PASS | 35 | 0 đơn vị |
| SV 22692271 | gợi ý học tập | PASS | 41 |  |
| SV 22692271 | AI Tutor (SSE) | PASS | 257 |  |
| SV 22692271 | Socket.IO: chat realtime + learning:ping | PASS | 139 | "Trần Thị Bình" |
| GV giangvien@lms.edu.vn | đăng nhập bằng email | PASS | 170 |  |
| GV giangvien@lms.edu.vn | màn Tổng quan: 5 request | PASS | 47 | 5 request · 2 bài + 0 lượt quiz chờ chấm |
| GV giangvien@lms.edu.vn | danh sách học viên → trang nguy cơ | PASS | 55 | 3 học viên |
| GV giangvien@lms.edu.vn | gửi lời nhắc → SV nhận notification:new qua socket | PASS | 63 | SV nhận realtime |
| GV giangvien@lms.edu.vn | chấm bài từ hàng đợi | PASS | 98 | "Bài tập lớn - Microservices" |
| GV giangvien@lms.edu.vn | tạo buổi học trực tuyến | PASS | 27 |  |
| GV giangvien@lms.edu.vn | sửa khóa sai dữ liệu → 400 VALIDATION_ERROR | PASS | 9 |  |
| Admin admin@lms.edu.vn | đăng nhập | PASS | 171 |  |
| Admin admin@lms.edu.vn | danh sách người dùng + tổng quan | PASS | 34 | 49 tài khoản |
| Admin admin@lms.edu.vn | thêm sinh viên → normalizeAdminUser → xóa | PASS | 205 |  |
| Admin admin@lms.edu.vn | khóa tài khoản → SV bị chặn ngay ở mọi service → mở khóa | PASS | 453 |  |
| Admin admin@lms.edu.vn | danh mục khóa nháp + khóa riêng tư | PASS | 33 |  |
| Admin admin@lms.edu.vn | thống kê AI | PASS | 45 |  |
| Bảo mật | first-login 22692272: tempToken không dùng được như phiên | PASS | 181 |  |
| Bảo mật | người ngoài không đọc / gửi được tin của cuộc trò chuyện | PASS | 293 |  |
| Bảo mật | khóa nháp cần quyền; ai-service trả lỗi 422 đúng định dạng | PASS | 17 |  |
| Bảo mật | refresh token xoay vòng | PASS | 200 |  |
| Bảo mật (vá) | download proxy: cần đăng nhập, từ chối host lạ | PASS | 7 |  |
| Bảo mật (vá) | IDOR: giảng viên khác khóa nhận 403 | PASS | 247 |  |
| Bảo mật (vá) | đăng nhập sai liên tục → 429 kèm Retry-After | PASS | 860 |  |
| Bảo mật (vá) | admin đặt lại mật khẩu → phiên cũ bị thu hồi (REST + socket) | PASS | 401 |  |
| Bảo mật (vá) | người ngoài nhóm không mở được workspace | PASS | 313 |  |
| Bảo mật (vá) | upload: .exe đổi đuôi .pdf bị từ chối theo chữ ký tệp | PASS | 134 |  |
| Bảo mật (vá) | CORS + header bảo mật ở 4 service | PASS | 80 |  |
| Bảo mật (vá) | nộp quiz → SV nhận quiz:graded qua socket | PASS | 302 | COMPLETED |
| SV 22692271 | danh sách nhóm (fixture shape thật) | PASS | 28 | 3 nhóm |
