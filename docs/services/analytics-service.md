# Learning Analytics Service (`services/analytics-service`)

Service tính chỉ số học tập. Nó nhận mọi sự kiện học tập từ RabbitMQ, lưu nhật ký và thống kê theo ngày, tính Engagement Score và KPI lớp học, đẩy số liệu realtime cho dashboard giảng viên, rồi nhờ ai-service tính nguy cơ bỏ học / trượt môn. Ngoài ra nó phục vụ dashboard cá nhân cho sinh viên và trang tổng quan cho Admin.

| Mục | Giá trị |
| --- | --- |
| Package | `@khoaluanlms/analytics-service` |
| Công nghệ | Node.js 20, Express 4, Prisma, Zod, `amqplib`, `ioredis` |
| Cổng mặc định | `5003` (`ANALYTICS_PORT` hoặc `PORT`) |
| Phụ thuộc hạ tầng | PostgreSQL (bắt buộc), RabbitMQ (nguồn sự kiện), Redis (cache, chống trùng, đẩy realtime qua `collab:sync`), ai-service (tính nguy cơ, không bắt buộc) |
| Gói dùng chung | `@khoaluanlms/database`, `@khoaluanlms/learning-events` |

## 1. Cấu trúc thư mục

| File | Vai trò |
| --- | --- |
| `src/index.ts` | Mở cổng, kết nối Redis, chạy `bootstrap` lần đầu, bật consumer và job ban đêm |
| `src/env.ts` | Cấu hình (nạp `.env` trước mọi module khác) |
| `src/consumer.ts` | Consumer queue `analytics.activity`: gom lô, ghi DB, lên lịch tính lại |
| `src/store/activity.ts` | Ghi `Activity_Logs` (bỏ trùng theo `event_id`) và cộng `Learning_Daily_Stats` |
| `src/store/daily-stats.ts` | Ánh xạ sự kiện → cột thống kê ngày |
| `src/metrics/engagement.ts` | Công thức Engagement Score, tiến độ dự kiến, chậm tiến độ |
| `src/metrics/recompute.ts` | Tính bản chụp `Student_Course_Metrics` cho 1 sinh viên × 1 khóa |
| `src/metrics/course-kpi.ts` | KPI cả lớp |
| `src/metrics/result-visibility.ts` | Ẩn điểm quiz chưa công bố khỏi dashboard sinh viên (cùng quy tắc với lms-api) |
| `src/queries/` | Truy vấn cho dashboard: sinh viên, khóa học, tổng hợp Admin |
| `src/jobs/nightly.ts`, `src/jobs/reconcile.ts` | Job ban đêm, dựng lại thống kê ngày từ nhật ký |
| `src/realtime.ts` | Đẩy sự kiện realtime qua Redis `collab:sync` (gom nhịp để không spam) |
| `src/risk.ts` | Gọi `ai-service` tính nguy cơ |
| `src/routes/analytics.routes.ts` | REST API |

## 2. Luồng dữ liệu

```
lms-api, collab-service, ai-service ──(RabbitMQ learning.events, khóa activity.#)──► queue analytics.activity
   └─► consumer gom lô (100 sự kiện hoặc 1 giây, prefetch 200)
         ├─ Activity_Logs           (nhật ký gốc, bỏ trùng theo event_id)
         ├─ Learning_Daily_Stats    (đếm theo user × khóa × ngày)
         ├─ lên lịch tính lại Student_Course_Metrics (gom 3 giây cho cùng sinh viên × khóa)
         ├─ đẩy realtime tới course:<id>:staff và user:<id> qua Redis collab:sync
         └─ có điểm mới → sau 10 phút không có điểm mới thì gọi ai-service tính lại nguy cơ cả loạt
```

- Sự kiện sai schema bị `nack` vào hàng chết `analytics.activity.dlq` (qua exchange `learning.events.dlx`).
- DB lỗi khi ghi cả lô thì trả cả lô về queue và chờ 5 giây, không đẩy vào DLQ, không mất sự kiện. Mất kết nối RabbitMQ thì tự kết nối lại sau 5 giây.
- Chống trùng: `VIDEO_WATCH` bỏ trùng theo `event_id` trên Redis. `PRESENCE_PING` mỗi phút chỉ tính 1 phút học thực dù sinh viên mở nhiều tab.
- Hai sự kiện chỉ dùng để đo là `PRESENCE_PING` và `VIDEO_WATCH`. Chúng không lưu vào `Activity_Logs` mà chỉ cộng vào `active_minutes` / `video_seconds` (mỗi nhịp video tối đa 120 giây).
- Sự kiện làm thay đổi chỉ số dù không cộng thống kê ngày: `QUIZ_GRADED`, `ASSIGNMENT_GRADED`, `GRADE_RECORDED`, `COURSE_ENROLL`, `COURSE_DROP`. Ba sự kiện điểm còn kích hoạt tính lại nguy cơ.

## 3. Công thức

### Engagement Score (0–100)
Tính cho 1 sinh viên trong 1 khóa, cửa sổ 14 ngày gần nhất:

```
E = 100 × Σ(wᵢ × cᵢ) / Σ(wᵢ)      (chỉ lấy các thành phần áp dụng được)
```

| Thành phần | Trọng số w | Giá trị c |
| --- | --- | --- |
| R: Đều đặn | 0,25 | min(1, số ngày có học / 6) |
| T: Thời gian | 0,20 | min(1, số phút học thực / 240) |
| C: Nội dung | 0,25 | min(1, số bài học / tài liệu khác nhau đã mở / min(5, số mục khóa đang có)) |
| A: Đánh giá | 0,20 | số bài nộp đúng hạn / số bài tập + quiz tới hạn trong cửa sổ |
| S: Cộng tác | 0,10 | min(1, số hoạt động nhóm / 5) |

- Thành phần không áp dụng bị bỏ khỏi cả tử và mẫu để sinh viên không bị trừ điểm oan: không có bài tới hạn thì bỏ A, khóa chưa có nội dung thì bỏ C, cả lớp không dùng workspace thì bỏ S.
- Bài có hạn trước ngày sinh viên ghi danh không tính vào A.
- Mức: `HIGH` khi E ≥ 70, `MEDIUM` khi 40 ≤ E < 70, `LOW` khi E < 40.
- Phút học thực đến từ `learning:ping` (trang học bài đang hiển thị và có thao tác), không phải thời gian mở tab.

### Tiến độ
- **Tiến độ dự kiến** = % thời gian đã trôi qua giữa ngày bắt đầu và ngày kết thúc khóa (khóa thiếu ngày thì không có).
- **Chậm tiến độ** khi `tiến độ thực − tiến độ dự kiến < −20` điểm phần trăm.

### KPI lớp học (`computeCourseKpi`)
Chỉ tính sinh viên đang ghi danh (bỏ `DROPPED`):

| KPI | Cách tính |
| --- | --- |
| `enrolled` | Số sinh viên |
| `active7d` | Có hoạt động trong 7 ngày gần nhất |
| `notStarted` | Chưa từng hoạt động và tiến độ 0% |
| `avgProgress` | Trung bình `% hoàn thành` |
| `completionRate` | % ghi danh trạng thái `COMPLETED` |
| `avgEngagement`, `engagementDistribution` | Trung bình và phân bố mức Engagement (sinh viên chưa có số liệu tính là `LOW`, điểm 0) |
| `riskDistribution` | Phân bố mức nguy cơ do ai-service tính (`INSUFFICIENT` = chưa đủ dữ liệu hoặc chưa tính) |
| `behindSchedule` | Số sinh viên chậm tiến độ |
| `onTimeRate` | % nộp đúng hạn trung bình |
| `avgScore` | Điểm trung bình |

## 4. Job định kỳ

- **Lần chạy đầu (`bootstrap`)**: dựng thống kê ngày từ toàn bộ nhật ký cũ và tính chỉ số cho mọi ghi danh.
- **Ban đêm** (mặc định `00:30` giờ máy, `ANALYTICS_NIGHTLY_AT`):
  1. Dựng lại thống kê ngày 2 ngày gần nhất từ `Activity_Logs` (nguồn sự thật).
  2. Tính lại chỉ số mọi ghi danh, 8 việc song song. Bước này bắt buộc vì chỉ số chỉ được tính khi có sự kiện, sinh viên bỏ học không còn sự kiện thì Engagement sẽ không bao giờ giảm nếu thiếu nó.
  3. Đẩy KPI mới tới dashboard các lớp.
  4. Gọi ai-service tính lại nguy cơ toàn hệ thống (timeout 15 phút).

## 5. REST API

Mọi route yêu cầu JWT, client gọi qua Gateway tại `/api/analytics/*`. Cột Quyền: **GV khóa** = giảng viên phụ trách khóa hoặc Admin.

| Method | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/courses/:courseId/overview` | GV khóa | KPI lớp (cache 60 giây) |
| GET | `/courses/:courseId/students` | GV khóa | Bảng sinh viên với Engagement, tiến độ, nguy cơ (cache 60 giây) |
| GET | `/courses/:courseId/lessons` | GV khóa | Phễu từng bài học: bao nhiêu sinh viên xem, hoàn thành |
| GET | `/courses/:courseId/heatmap?days=30` | GV khóa | Bản đồ nhiệt hoạt động theo ngày (7–90 ngày) |
| GET | `/courses/:courseId/activity-feed?limit=30` | GV khóa | Dòng hoạt động gần đây của lớp (tối đa 100) |
| GET | `/courses/:courseId/students/:userId` | GV khóa hoặc chính sinh viên đó | Chi tiết chỉ số, chuỗi theo ngày, điểm, hoạt động |
| POST | `/courses/:courseId/recompute` | GV khóa | Tính lại chỉ số và nguy cơ cả lớp ngay, mỗi khóa tối đa 1 lần / phút |
| GET | `/courses/:courseId/students/:userId/risk` | GV khóa | Mức nguy cơ, lý do, lịch sử can thiệp |
| POST | `/courses/:courseId/students/:userId/interventions` | GV khóa | Ghi can thiệp: `REMINDER_SENT` (gửi nhắc, nội dung ≥ 10 ký tự), `CONTACTED`, `NOTE`, `DISMISSED` |
| GET | `/me` | đăng nhập | Các khóa của mình kèm chỉ số |
| GET | `/me/daily?days=14&courses=...` | đăng nhập | Hoạt động theo ngày của mình (1–60 ngày) |
| GET | `/me/courses/:courseId` | đăng nhập | Chỉ số của mình trong một khóa |
| GET | `/instructor/overview` | GV | Tổng quan các khóa mình dạy (Admin thấy tất cả) |
| GET | `/instructor/high-risk?limit=3` | GV | Sinh viên nguy cơ cao nhất trên các khóa |
| GET | `/admin/overview` | Admin | Số liệu toàn hệ thống (bỏ người dùng và khóa học đã xóa) |
| GET | `/health` | công khai | Kiểm tra cả kết nối DB, trả `degraded` khi DB lỗi |

**Bảo vệ dữ liệu sinh viên**: API và sự kiện realtime dành cho sinh viên bỏ hết mức và xác suất nguy cơ (`studentSafeMetrics`). Điểm quiz chưa được công bố theo chế độ `result_visibility` (`FULL_REVIEW`, `SCORE_ONLY`, `AFTER_DUE_DATE`, `HIDDEN`) không được hiện trên dashboard sinh viên.

## 6. Sự kiện realtime

Phát qua Redis `collab:sync`, collab-service chuyển tới client.

| Sự kiện | Phòng | Nội dung |
| --- | --- | --- |
| `analytics:course_kpi` | `course:<id>:staff` | KPI lớp mới (mỗi phòng tối đa 1 lần / 2 giây) |
| `analytics:student_updated`, `analytics:student_removed` | `course:<id>:staff` | Một dòng sinh viên thay đổi / bị xóa khỏi lớp |
| `analytics:activity` | `course:<id>:staff` | Hoạt động mới cho dòng hoạt động |
| `analytics:me_updated` | `user:<id>` | Chỉ số của chính sinh viên thay đổi |
| `risk:intervention` | `course:<id>:staff` | Một giảng viên vừa ghi can thiệp |

## 7. Bảng dữ liệu chính

| Bảng | Ghi bởi | Nội dung |
| --- | --- | --- |
| `Activity_Logs` | analytics-service (lms-api ghi thẳng khi RabbitMQ lỗi) | Nhật ký sự kiện gốc |
| `Learning_Daily_Stats` | analytics-service | Số lượt theo ngày: sự kiện, xem / hoàn thành bài, mở tài liệu, làm / nộp quiz, nộp bài tập, hoạt động nhóm, câu hỏi AI, phút học, giây xem video |
| `Student_Course_Metrics` | analytics-service (phần chỉ số), ai-service (phần nguy cơ) | Bản chụp chỉ số: Engagement và các thành phần, tiến độ dự kiến, tỉ lệ đúng hạn, điểm TB, lần hoạt động cuối, `dropout_risk`, `performance_risk`, `risk_level`, `risk_factors` |
| `Risk_Interventions` | analytics-service | Can thiệp của giảng viên |

## 8. Biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `DATABASE_URL` | bắt buộc | PostgreSQL dùng chung |
| `JWT_SECRET` | bắt buộc | Giống lms-api |
| `ANALYTICS_PORT` / `PORT` | `5003` | Cổng |
| `RABBITMQ_URL` | `amqp://guest:guest@localhost:5672` | Nguồn sự kiện |
| `COLLAB_SYNC_REDIS_URL` / `REDIS_URL` | `redis://localhost:6379` | Cache và kênh realtime, phải trùng Redis của collab-service |
| `AI_SERVICE_INTERNAL_URL` | `http://127.0.0.1:8000` | Địa chỉ nội bộ ai-service |
| `INTERNAL_SERVICE_TOKEN` | rỗng | Token gọi `/internal/risk/recompute`. Để trống thì bỏ qua bước tính nguy cơ |
| `ANALYTICS_RECOMPUTE_DELAY_MS` | `3000` | Gom sự kiện của cùng sinh viên × khóa trước khi tính lại |
| `ANALYTICS_KPI_DELAY_MS` | `2000` | Khoảng cách tối thiểu giữa 2 lần đẩy KPI cho một phòng |
| `ANALYTICS_RISK_DEBOUNCE_MS` | `600000` | Chờ giảng viên chấm xong cả loạt rồi mới tính nguy cơ |
| `ANALYTICS_NIGHTLY_AT` | `00:30` | Giờ chạy job ban đêm |
| `QUERY_STATS` | tắt | `1` để bật `/__debug/query-count` |

## 9. Chạy, kiểm thử, triển khai

```powershell
npm run dev:analytics        # tsx watch, cổng 5003
npm run build:analytics
npm run start:analytics
npm test --workspace=services/analytics-service
npm run seed:analytics-demo  # tạo dữ liệu hoạt động mẫu để xem dashboard
```

- Unit test: công thức Engagement, xử lý múi giờ, điểm trung bình lớp, truy vấn tổng hợp, middleware bảo mật.
- Railway: Root Directory `/`, build `npm run build:analytics`, start `npm run start:analytics`, không cần public domain. `AI_SERVICE_INTERNAL_URL` trỏ tới domain nội bộ của ai-service cổng 8000.
