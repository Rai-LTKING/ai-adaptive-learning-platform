# LMS Core & Auth API (`services/lms-api`)

Service nghiệp vụ chính của hệ thống. Nó lo tài khoản và phân quyền, khóa học, bài học, tài liệu, ghi danh, bài tập, quiz (soạn đề, làm bài, chấm), sổ điểm, lịch học và điểm danh, thông báo, tải tệp. Kèm theo là worker chấm bài lập trình chạy trong Docker sandbox.

| Mục | Giá trị |
| --- | --- |
| Package | `@khoaluanlms/lms-api` |
| Công nghệ | Node.js 20, Express 4, Prisma (`@khoaluanlms/database`), Zod, `bcryptjs`, `jsonwebtoken`, `ioredis`, `amqplib` (qua `@khoaluanlms/learning-events`), Cloudinary, Nodemailer / Brevo, `mammoth` + `pdf-parse` + `docx` + `fast-xml-parser` |
| Cổng mặc định | `4000` |
| Phụ thuộc hạ tầng | PostgreSQL (bắt buộc), Redis (cache, rate limit, OTP cooldown, cầu realtime), RabbitMQ (sự kiện học tập), Cloudinary (tệp), SMTP hoặc Brevo (email OTP), Docker (chỉ worker chấm code) |
| Gói dùng chung | `@khoaluanlms/database`, `@khoaluanlms/quiz-domain`, `@khoaluanlms/learning-events` |

## 1. Cấu trúc thư mục

| Thư mục / file | Vai trò |
| --- | --- |
| `src/index.ts` | Mở cổng, kiểm tra SMTP, khởi tạo Redis, bật job nhắc hạn nộp |
| `src/app.ts` | `createApp()`: middleware, giới hạn kích thước body, gắn router, xử lý 404/413/lỗi chung. Test route dùng lại hàm này |
| `src/routes/` | 17 router theo nhóm chức năng (mục 4) |
| `src/middlewares/` | `auth.middleware` (JWT + RBAC), `rate-limit` (Redis), `security` (helmet + CORS), `json-response`, `server-error` |
| `src/modules/` | Logic nghiệp vụ tách khỏi route, đa số có unit test: `auth`, `course`, `lesson`, `quiz`, `gradebook`, `grading`, `calendar`, `notification`, `upload`, `cache`, `security`, `format` |
| `src/services/` | Tích hợp ngoài: Cloudinary, mail, OTP, Redis, RabbitMQ (`learning-events.service`), cầu realtime sang collab (`realtime-bridge.service`), tạo workspace cho khóa (`collab-provision.service`), tiến độ khóa học, thông báo |
| `src/utils/quiz-parser/` | Đọc đề từ DOCX / văn bản thành câu hỏi |
| `src/workers/code-grading.worker.ts` | Tiến trình riêng chấm câu hỏi lập trình |
| `src/config/auth-secrets.ts` | Đọc và kiểm tra `JWT_SECRET`, `JWT_REFRESH_SECRET` ngay khi import |

## 2. Xác thực và phân quyền

### Phiên đăng nhập
- Đăng nhập bằng email hoặc mã sinh viên / mã giảng viên kèm mật khẩu (băm `bcrypt`). Tài khoản không tồn tại vẫn so với một hash giả để thời gian phản hồi như nhau.
- Mỗi phiên có **access token** (mặc định 1 giờ, `JWT_EXPIRES_IN`) và **refresh token** (mặc định 7 ngày, `JWT_REFRESH_EXPIRES_IN`), ký bằng 2 secret khác nhau, mỗi secret dài tối thiểu 32 ký tự. Thiếu hoặc sai điều kiện thì service không khởi động.
- Cả hai token mang `tv` (`token_version` của tài khoản). Đặt lại mật khẩu, khóa tài khoản, đổi vai trò hoặc phát hiện refresh token bị dùng lại sẽ tăng `token_version`, làm mọi phiên cũ mất hiệu lực ở cả 4 service và ngắt socket.
- Refresh token xoay vòng, mỗi `jti` chỉ đổi được một lần (`rt:used:<jti>` trên Redis, giữ 8 ngày). Dùng lại lần hai bị coi là token bị lộ và mọi phiên bị thu hồi.
- Token có trường `purpose` (ví dụ token thiết lập lần đầu `FIRST_LOGIN_SETUP`, hạn 30 phút) chỉ dùng được cho đúng luồng đó, mọi middleware khác từ chối.

### Middleware
- `authenticateToken`: kiểm tra JWT, đọc người dùng từ cache Redis `auth:user:<id>` (30 giây) rồi mới tới DB, từ chối tài khoản bị khóa hoặc `tv` cũ.
- `optionalAuth`: dùng cho danh mục khóa học công khai, có token thì nhận diện, không có vẫn cho xem.
- `requireRole([...])`: RBAC theo 3 vai trò `STUDENT`, `INSTRUCTOR`, `ADMIN`. Giảng viên tự đăng ký phải chờ Admin duyệt.

### OTP và chống dò
- OTP 6 chữ số, lưu dạng SHA-256 trong DB, mục đích `REGISTRATION` / `LOGIN` / `EMAIL_VERIFICATION` / `RESET_PASSWORD`. Gửi lại phải cách 60 giây, nhập sai tối đa 5 lần.
- Giới hạn tần suất trên Redis (cửa sổ cố định, Redis lỗi thì cho qua):

  | Quy tắc | Hạn mức |
  | --- | --- |
  | Đăng nhập sai theo tài khoản | 5 lần / 15 phút (`LOGIN_MAX_FAILURES`) |
  | Đăng nhập sai theo IP | 20 lần / 15 phút (`LOGIN_MAX_FAILURES_PER_IP`) |
  | Gửi OTP theo email | 3 lần / giờ |
  | Gửi OTP theo IP | 10 lần / giờ |
  | Nhập OTP theo email | 10 lần / giờ |

- Sinh viên do Admin tạo hoặc import CSV nhận mật khẩu tạm, lần đầu đăng nhập phải xác minh email bằng OTP rồi đổi mật khẩu (`must_change_password`, `first_login_completed`).

## 3. Các luồng nghiệp vụ chính

### Khóa học, bài học, tài liệu
- Danh mục và trang chi tiết khóa học cho khách / sinh viên được cache trên Redis (danh mục khóa 60 giây, danh mục loại 300 giây). Mọi thao tác ghi của giảng viên / admin vào khóa học, bài học, quiz, tài liệu, danh mục sẽ tăng số phiên bản cache, làm cache cũ hết hiệu lực ngay.
- Tạo khóa học sẽ tự tạo workspace `COURSE_GROUP` kèm nhóm chat cho khóa (`collab-provision.service`). Ghi danh hoặc rời khóa thì đồng bộ thành viên workspace. lms-api và collab-service dùng chung PostgreSQL nên ghi thẳng vào bảng, rồi báo cho socket đang mở qua Redis.
- Tài liệu khóa học (PDF, DOCX…) được phát sự kiện `content.material.*` để ai-service tách đoạn và nạp vector. Giảng viên có thể bấm xử lý lại (`/reindex`, trả `202`).
- Video bài giảng: trình phát gửi nhịp khoảng 10 giây một lần (`/video-progress`). Server giới hạn mỗi nhịp tối đa 60 giây và kiểm tra tốc độ phát, chống tua. Sinh viên phải xem ít nhất **50%** thời lượng mới được đánh dấu hoàn thành bài.

### Quiz
- 18 loại câu hỏi định nghĩa trong `@khoaluanlms/quiz-domain`: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `YES_NO`, `SHORT_ANSWER`, `FILL_BLANK`, `ESSAY`, `NUMERIC`, `MATCHING`, `ORDERING`, `DROPDOWN`, `RATING`, `LIKERT`, `IMAGE_CHOICE`, `HOTSPOT`, `DRAG_DROP`, `CODE`, `FILE_UPLOAD`.
- Soạn đề: tạo tay, nhập từ DOCX / văn bản (`/parse-file`), nhập XML `quizPackage`, ma trận đề (blueprint, taxonomy), ngân hàng đề dùng chung (`/api/quiz-templates`: phiên bản, chia sẻ bằng link hoặc cho người cụ thể, sao chép, báo cáo vi phạm, Admin kiểm duyệt). Câu hỏi do AI soạn (`/ai-drafts`, `/ai-blueprint`) được đọc thẳng từ bảng `AI_Generated_Contents` rồi kiểm tra lại bằng cùng schema với câu hỏi tay, trình duyệt không gửi nội dung câu hỏi lên.
- Làm bài: bắt đầu lượt làm, lưu đáp án theo lô, nộp bài, xem lại theo chính sách công bố kết quả. Giảng viên có thể sửa đáp án đúng và chấm lại.
- Giám sát trung thực: `LEAVE_TAB` / `LEAVE_WINDOW` tính là vi phạm, `RETURN` ghi thời gian rời đi, còn `COPY` / `PASTE` / `CONTEXT_MENU` chỉ ghi lại để giảng viên tham khảo (tối đa 200 sự kiện mỗi lượt).
- Chi tiết định dạng XML và quy tắc ma trận: [`../QUIZ_SYSTEM.md`](../QUIZ_SYSTEM.md).

### Chấm câu hỏi lập trình (worker)
- Bài nộp có câu `CODE` chuyển sang trạng thái `AUTO_GRADING` và chờ trong hàng đợi trên DB. Worker (`npm run dev:code-worker`) lấy tối đa 2 job cùng lúc.
- Mỗi job chạy trong container Docker riêng: `--network=none`, `--read-only`, `--cap-drop=ALL`, `no-new-privileges`, 1 CPU, giới hạn RAM theo đề, giới hạn số tiến trình. Biên dịch tối đa 90 giây, mỗi test tối đa 10 giây.
- Hỗ trợ 10 ngôn ngữ, image ghim theo digest: JavaScript, TypeScript, Python, Java, C, C++, C#, Go, Rust, Kotlin. TypeScript và Kotlin dùng image tự build (`npm run setup:code-worker`, Dockerfile trong `docker/code-runtime`).
- Kết quả từng test: `PASSED`, `WRONG_ANSWER`, `RUNTIME_ERROR`, `TIMEOUT`, `OUTPUT_LIMIT`, có trọng số và test ẩn. Docker không chạy thì job nằm chờ, không bị chấm 0.

### Sổ điểm, bài tập, lịch
- Bài tập: tạo, nộp (lưu lịch sử chỉnh sửa), chấm, gắn vào bài học.
- Sổ điểm: cột điểm (assessment) theo khóa, nhập điểm tay hoặc từ Excel, bảng điểm học tập của sinh viên, thống kê giảng dạy cho giảng viên. Có hàng đợi chấm chung (`/api/grading/queue`).
- Lịch: sự kiện khóa học, buổi học trực tuyến (Jitsi), điểm danh tự động theo lúc vào / rời phòng.
- Nhắc hạn: mỗi 10 phút, bài tập hoặc quiz còn ≤ 12 giờ mà sinh viên chưa nộp thì gửi một thông báo, mỗi bài chỉ nhắc một lần. Tắt bằng `DEADLINE_REMINDERS=off`.

## 4. Danh sách API

Tất cả nằm dưới `/api`, client gọi qua API Gateway. Cột Quyền: **công khai** = không cần đăng nhập, **đăng nhập** = mọi vai trò, **GV** = `INSTRUCTOR` hoặc `ADMIN`, **Admin** = chỉ `ADMIN`.

### `/api/auth`
| Method | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/register` | công khai | Đăng ký, gửi OTP |
| POST | `/verify-otp` | công khai | Xác minh OTP đăng ký |
| GET | `/generate-student-code` | công khai | Sinh mã sinh viên gợi ý |
| POST | `/login` | công khai | Đăng nhập, trả access + refresh token (hoặc token thiết lập lần đầu) |
| POST | `/refresh` | công khai | Đổi refresh token lấy phiên mới |
| POST | `/first-login/send-otp`, `/first-login/verify-otp`, `/first-login/change-password` | token thiết lập | Luồng đăng nhập lần đầu |
| POST | `/forgot-password/request-otp`, `/forgot-password/reset` | công khai | Quên mật khẩu |
| GET | `/me`, `/profile` | đăng nhập | Hồ sơ của mình |
| GET | `/profile/:id`, `/users/:id` | đăng nhập | Hồ sơ công khai người khác |
| PUT | `/profile`, `/change-password` | đăng nhập | Sửa hồ sơ, đổi mật khẩu |
| POST | `/change-email/send-otp`, `/change-email/verify-otp` | đăng nhập | Đổi email |
| GET / POST | `/admin/students` | Admin | Danh sách / tạo sinh viên |
| POST | `/admin/students/import` | Admin | Import sinh viên từ CSV |
| POST | `/admin/students/:id/reset-password` | Admin | Cấp lại mật khẩu tạm |
| POST | `/admin/create-user` | Admin | Tạo tài khoản bất kỳ vai trò |
| GET | `/users` | Admin | Danh sách người dùng |
| PUT | `/instructors/:id/approve`, `/instructors/:id/reject` | Admin | Duyệt giảng viên |
| PUT | `/users/:id/lock`, `/users/:id/unlock` | Admin | Khóa / mở khóa |
| DELETE | `/users/:id` | Admin | Xóa người dùng |
| GET | `/admin/notifications` | Admin | Thông báo hệ thống cho Admin |

### `/api/categories`, `/api/courses`, `/api/lessons`, `/api/enrollments`
| Method | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/categories` | công khai | Danh mục khóa học |
| POST / PUT / DELETE | `/categories[/:id]` | Admin | Quản lý danh mục |
| GET | `/courses` | công khai | Danh sách khóa học (lọc, tìm kiếm) |
| GET | `/courses/:id` | công khai | Chi tiết khóa học |
| GET | `/courses/instructor/my-created`, `/courses/instructor/my-quizzes` | GV | Khóa học và quiz của mình |
| POST / PUT / DELETE | `/courses[/:id]` | GV | Tạo, sửa, xóa khóa học |
| PUT | `/courses/:id/instructor` | Admin | Đổi giảng viên phụ trách |
| GET / POST | `/courses/:id/topics` | GV | Chủ đề kiến thức của khóa (dùng cho ma trận đề, Adaptive Learning) |
| GET | `/courses/:id/materials` | đăng nhập | Tài liệu khóa học |
| POST / PATCH / DELETE | `/courses/:id/materials[/:materialId]` | GV | Quản lý tài liệu |
| POST | `/courses/:id/materials/:materialId/reindex` | GV | Gửi lại tài liệu cho ai-service xử lý |
| GET | `/courses/:id/quizzes` | đăng nhập | Quiz của khóa |
| POST / PUT / DELETE | `/courses/:id/quizzes[/:quizId]` | GV | Quản lý quiz trong khóa |
| GET | `/lessons/:id` | đăng nhập | Nội dung bài học |
| POST | `/lessons/course/:courseId` | GV | Thêm bài học |
| PUT / DELETE | `/lessons/:id` | GV | Sửa / xóa bài học |
| POST | `/lessons/:id/complete` | đăng nhập | Đánh dấu hoàn thành |
| POST | `/lessons/:id/video-progress` | đăng nhập | Nhịp tiến độ xem video |
| POST | `/enrollments/:courseId` | đăng nhập | Ghi danh |
| GET | `/enrollments/my-courses`, `/enrollments/:courseId/status` | đăng nhập | Khóa đã ghi danh, trạng thái ghi danh |
| GET | `/enrollments/courses/:courseId/students` | GV | Danh sách sinh viên của khóa |
| POST | `/enrollments/courses/:courseId/add-student`, `/import-students` | GV | Thêm sinh viên (từng người / theo tệp) |
| DELETE | `/enrollments/courses/:courseId/students/:studentId` | GV | Xóa sinh viên khỏi khóa |

### Quiz: `/api/quizzes`, `/api/quiz-templates`
| Method | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/quizzes` | GV | Tạo quiz |
| POST | `/quizzes/parse-file` | GV | Đọc đề từ DOCX / văn bản |
| GET | `/quizzes/:id` | đăng nhập | Thông tin quiz (sinh viên không nhận đáp án) |
| POST | `/quizzes/:id/questions` | GV | Thêm câu hỏi |
| GET | `/quizzes/:id/attempts` | đăng nhập | Lượt làm bài |
| POST | `/quizzes/:id/attempts/start` | đăng nhập | Bắt đầu làm bài |
| PUT | `/quizzes/attempts/:attemptId/answers` | đăng nhập | Lưu đáp án theo lô |
| POST | `/quizzes/attempts/:attemptId/submit`, `/quizzes/:id/submit` | đăng nhập | Nộp bài |
| POST | `/quizzes/attempts/:attemptId/integrity-events` | đăng nhập | Ghi sự kiện giám sát |
| GET | `/quizzes/:id/attempts/review` | đăng nhập | Xem lại bài đã nộp |
| GET | `/quizzes/attempts/:attemptId/grading-status` | đăng nhập | Trạng thái chấm câu Code |
| POST | `/quizzes/attempts/:attemptId/code-grading/retry` | đăng nhập | Chấm lại câu Code bị lỗi hạ tầng |
| PATCH | `/quizzes/attempts/:attemptId/answers/:answerId/grade` | GV | Chấm tay câu tự luận |
| PATCH | `/quizzes/:quizId/questions/:questionId/answer-key` | GV | Sửa đáp án và chấm lại |
| GET / PUT | `/quizzes/:id/taxonomy`, `/quizzes/:id/blueprint` | GV | Phân loại và ma trận đề |
| GET / POST | `/quizzes/:id/blueprint/sources`, `/blueprint/copy`, `/blueprint/validate` | GV | Nguồn câu hỏi, sao chép và kiểm tra ma trận |
| GET | `/quizzes/:id/export/:kind` | GV | Tải XML của quiz: `kind` là `blueprint` (ma trận) hoặc `package` (cả đề) |
| POST | `/quizzes/:id/questions/structured` | GV | Thêm câu hỏi có cấu trúc |
| POST | `/quizzes/:id/ai-drafts`, `/quizzes/:id/ai-blueprint` | GV | Đưa câu hỏi do AI soạn vào quiz |
| POST | `/quizzes/:id/import-xml` | GV | Nhập câu hỏi từ XML |
| POST | `/quizzes/:id/publish`, `/quizzes/:id/results/release` | GV | Xuất bản quiz, công bố kết quả |
| GET / POST | `/quiz-templates` | GV | Ngân hàng đề: danh sách, tạo |
| POST | `/quiz-templates/import-xml` | GV | Nhập đề XML vào ngân hàng |
| GET | `/quiz-templates/shared/:token` | GV | Mở đề qua link chia sẻ |
| GET / PATCH / DELETE | `/quiz-templates/:id` | GV | Xem, sửa, xóa (xóa mềm) |
| POST | `/quiz-templates/:id/restore`, `/versions`, `/copy` | GV | Khôi phục, tạo phiên bản, sao chép |
| GET | `/quiz-templates/:id/download` | GV | Tải XML |
| POST / DELETE | `/quiz-templates/:id/share-link`, `/share`, `/access/:accessId` | GV | Chia sẻ, thu hồi quyền |
| POST | `/quiz-templates/:id/reports` | GV | Báo cáo đề vi phạm |
| PATCH | `/quiz-templates/:id/moderation` | Admin | Kiểm duyệt đề |

### Bài tập, điểm, lịch, thông báo, tệp
| Method | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET / POST | `/courses/:courseId/assignments` | đăng nhập / GV | Danh sách / tạo bài tập |
| GET | `/assignments/:id` | đăng nhập | Chi tiết bài tập |
| POST | `/assignments/:id/submit` | đăng nhập | Nộp bài |
| POST | `/assignments/:id/grade` | GV | Chấm bài |
| GET | `/assignments/:id/submissions` | GV | Danh sách bài nộp |
| PATCH | `/assignments/:id/lesson` | GV | Gắn bài tập vào bài học |
| DELETE | `/assignments/:id`, `/courses/:courseId/assignments/:id` | GV | Xóa bài tập |
| GET | `/grades/student/academic-transcript` | đăng nhập | Bảng điểm học tập |
| GET | `/grades/instructor/teaching-analytics` | GV | Thống kê giảng dạy |
| GET | `/courses/:courseId/grades/gradebook` | đăng nhập | Sổ điểm của khóa (sinh viên chỉ thấy điểm mình) |
| POST / PUT / DELETE | `/courses/:courseId/grades/assessments[/:assessmentId]` | GV | Cột điểm |
| POST | `/courses/:courseId/grades/entry`, `/grades/import` | GV | Nhập điểm tay / từ Excel |
| GET | `/grading/queue` | GV | Hàng đợi bài cần chấm |
| GET | `/calendar/events` | đăng nhập | Lịch (sự kiện, hạn nộp, buổi học) |
| POST / DELETE | `/calendar/events[/:id]` | GV | Tạo / xóa sự kiện |
| POST | `/calendar/events/:id/attendance/join`, `/leave` | đăng nhập | Vào / rời buổi học (điểm danh) |
| GET | `/calendar/events/:id/attendance` | đăng nhập | Kết quả điểm danh |
| GET | `/notifications`, `/notifications/unread-count` | đăng nhập | Thông báo, số chưa đọc |
| PUT | `/notifications/:id/read`, `/notifications/mark-all-read` | đăng nhập | Đánh dấu đã đọc |
| DELETE | `/notifications/:id` | đăng nhập | Xóa thông báo |
| POST | `/upload/image`, `/upload/video`, `/upload` | đăng nhập | Tải tệp lên Cloudinary (tối đa 100MB, kiểm tra loại tệp thật bằng `file-type`) |
| GET | `/upload/download` | đăng nhập | Tải tệp qua server, chỉ nhận URL thuộc tài khoản Cloudinary của hệ thống (chống SSRF), tối đa 100MB |
| POST | `/activity-logs` | đăng nhập | Sự kiện từ trình duyệt, chỉ nhận `COURSE_VIEW`, `MATERIAL_OPEN`, `RECOMMENDATION_CLICKED`, `RECOMMENDATION_SKIPPED` |
| GET | `/activity-logs/my` | đăng nhập | Lịch sử hoạt động của mình |
| GET | `/stats/public` | công khai | Số liệu tổng quan cho trang chủ |
| GET | `/health` | công khai | Health check |

## 5. Giao tiếp với service khác

| Kênh | Hướng | Nội dung |
| --- | --- | --- |
| RabbitMQ exchange `learning.events` (topic) | lms-api → analytics-service, ai-service | Sự kiện học tập `activity.<entity>.<event>` (ví dụ `LOGIN`, `COURSE_ENROLL`, `LESSON_COMPLETE`, `VIDEO_WATCH`, `QUIZ_START`, `QUIZ_SUBMIT`, `QUIZ_GRADED`, `ASSIGNMENT_SUBMIT`, `ASSIGNMENT_GRADED`, `GRADE_RECORDED`, `MEETING_JOINED`) và sự kiện nội dung `content.material.*`, `content.lesson.*`, `content.course.deleted`. RabbitMQ lỗi thì sự kiện học tập được ghi thẳng vào `Activity_Logs` (cùng `event_id`, không đếm trùng) |
| Redis pub/sub kênh `collab:sync` | lms-api → collab-service | `{ room, event, data }` để collab phát realtime vào `user:<id>`, `workspace:<id>`, `course:<id>:staff`… (thông báo mới, thay đổi thành viên). Không gửi được thì client thấy thay đổi ở lần tải sau |
| PostgreSQL dùng chung | lms-api ↔ collab-service, analytics-service, ai-service | Cùng schema Prisma (`packages/database`). lms-api tạo workspace cho khóa, đọc `AI_Generated_Contents` của ai-service |

## 6. Biến môi trường

| Biến | Bắt buộc | Mặc định / ghi chú |
| --- | --- | --- |
| `DATABASE_URL` | có | Chuỗi kết nối PostgreSQL |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | có | ≥ 32 ký tự, khác nhau. `JWT_SECRET` phải giống ở Gateway và các service khác |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | không | `1h`, `7d` |
| `PORT` | không | `4000` |
| `REDIS_URL` (hoặc `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`) | nên có | Cache, rate limit, refresh token |
| `COLLAB_SYNC_REDIS_URL` | nên có | Redis mà collab-service đang nghe, mặc định `redis://localhost:6379` |
| `RABBITMQ_URL` | nên có | `amqp://guest:guest@localhost:5672` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` | có nếu tải tệp | Thư mục mặc định `khoaluanlms` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | một trong hai | Gửi OTP qua SMTP (Gmail) |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | một trong hai | Gửi mail qua API Brevo (dùng khi nền tảng chặn cổng SMTP) |
| `LOGIN_MAX_FAILURES`, `LOGIN_MAX_FAILURES_PER_IP` | không | `5`, `20` |
| `DEADLINE_REMINDERS` | không | `off` để tắt job nhắc hạn nộp |
| `QUERY_STATS` | không | `1` để bật `/__debug/query-count` (đo hiệu năng) |

## 7. Chạy, kiểm thử, triển khai

```powershell
npm run dev:api              # tsx watch, cổng 4000
npm run dev:code-worker      # worker chấm Code, cần Docker Desktop
npm run setup:code-worker    # build image TypeScript / Kotlin cho worker
npm run build:api            # prisma generate + build các package + tsc
npm run start:api
npm test --workspace=services/lms-api
npm run test:routes --workspace=services/lms-api   # test route trên database _test
```

- Unit test bao phủ module auth, course, quiz (chấm điểm, phiên bản, XML, giám sát, chấm Code), gradebook, calendar, upload, cache. `routes.integration.test` dựng app trên cổng ngẫu nhiên với database có hậu tố `_test`.
- Migration nằm ở `packages/database/prisma/migrations`, áp dụng bằng `npm run db:migrate:deploy` (xem [`../db/MIGRATIONS.md`](../db/MIGRATIONS.md)).
- Railway: Root Directory `/`, build `npm run build:api`, start `npm run start:api`, không cần public domain (đi qua Gateway). Worker chấm Code là tiến trình riêng và cần Docker engine trên máy chạy nó.

### Chạy worker chấm Code cho bản triển khai

Railway không có Docker engine nên worker không chạy trên Railway. Worker chạy ở một máy có Docker Desktop (máy của nhóm hoặc VPS) và kéo job từ bảng `code_grading_jobs` của database production. Máy worker chỉ cần kết nối ra ngoài, không cần mở cổng. Khi không có worker nào chạy, bài có câu Code đứng ở "Đang chấm" và chấm tiếp ngay khi worker được bật.

1. Bật Docker Desktop. Chạy `npm run setup:code-worker` một lần để tải và build image của 10 ngôn ngữ (khoảng 3 GB, lưu trong ổ dữ liệu của Docker).
2. Tạo file `.env.worker` ở thư mục gốc. File này đã được `.gitignore` bỏ qua, không commit. Giá trị lấy ở tab **Variables** của từng card trên Railway:
   ```env
   DATABASE_URL="<DATABASE_PUBLIC_URL của card Postgres>"
   REDIS_URL="<REDIS_PUBLIC_URL của card Redis>"
   COLLAB_SYNC_REDIS_URL="<REDIS_PUBLIC_URL của card Redis>"
   RABBITMQ_URL="<URL public của card RabbitMQ, qua TCP Proxy cổng 5672>"
   ```
   - `DATABASE_URL` là bắt buộc.
   - Có Redis thì sinh viên và giảng viên thấy kết quả ngay (`quiz:graded`).
   - Có RabbitMQ thì `QUIZ_GRADED` tới analytics và ai-service. Thiếu RabbitMQ, sự kiện được ghi thẳng vào `Activity_Logs` và chỉ số gắn kết chỉ cập nhật ở job chạy hằng đêm.
   - Card RabbitMQ chưa có URL public thì bật **Settings → Networking → TCP Proxy** cho cổng 5672.
3. `npm run dev:code-worker:remote`: script in ra host đang kết nối, từ chối chạy nếu `DATABASE_URL` trỏ về localhost, rồi chạy worker với các biến trên. Các biến này được ưu tiên hơn `.env`. Ctrl+C để dừng; job đang chấm dở sẽ được thử lại khi lease 90 giây hết hạn.

Có thể chạy nhiều worker ở nhiều máy cùng lúc, `FOR UPDATE SKIP LOCKED` bảo đảm mỗi job chỉ một worker nhận. Mỗi worker chấm 2 job song song, mỗi test giới hạn RAM theo đề (tối đa 1 GB) và lúc biên dịch dùng tối đa 2 GB, nên máy worker nên còn trống 4–6 GB RAM cho Docker.
