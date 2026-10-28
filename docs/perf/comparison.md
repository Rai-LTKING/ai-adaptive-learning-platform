# So sánh hiệu năng API mobile

Trước: 2026-10-26T22:13:52.018Z · Sau: 2026-10-27T05:29:39.653Z

| Endpoint | ms trước → sau | SQL trước → sau | Byte truyền trước → sau |
|---|---|---|---|
| auth.me | 7 → 10 (43%) | 1 → 4 (300%) | 439 → 1003 (128%) |
| enrollments.mine | 17 → 14 (-18%) | 5 → 4 (-20%) | 6416 → 2072 (-68%) |
| courses.list | 12 → 8 (-33%) | 3 → 3 (0%) | 8181 → 2419 (-70%) |
| courses.detail | 18 → 8 (-56%) | 7 → 7 (0%) | 2486 → 995 (-60%) |
| enrollments.status | 39 → 25 (-36%) | 14 → 13 (-7%) | 782 → 782 (0%) |
| lessons.get | 19 → 18 (-5%) | 7 → 6 (-14%) | 1692 → 835 (-51%) |
| assignments.byCourse.student | 17 → 16 (-6%) | 5 → 4 (-20%) | 1056 → 666 (-37%) |
| calendar.events | 62 → 31 (-50%) | 24 → 8 (-67%) | 19198 → 3653 (-81%) |
| notifications.list | 10 → 9 (-10%) | 3 → 2 (-33%) | 476 → 801 (68%) |
| grades.transcript | 39 → 23 (-41%) | 15 → 8 (-47%) | 6895 → 2092 (-70%) |
| grades.gradebook.student | 18 → 17 (-6%) | 6 → 5 (-17%) | 1159 → 599 (-48%) |
| analytics.me | 35 → 31 (-11%) | 14 → 10 (-29%) | 5708 → 1540 (-73%) |
| analytics.meCourse | 39 → 38 (-3%) | 11 → 14 (27%) | 2689 → 855 (-68%) |
| collab.conversations | 26 → 34 (31%) | 9 → 10 (11%) | 26226 → 4913 (-81%) |
| ai.recommendations | 43 → 44 (2%) | - → - () | 3213 → 1834 (-43%) |
| courses.myCreated | 13 → 12 (-8%) | 3 → 2 (-33%) | 3213 → 1292 (-60%) |
| analytics.instructorOverview | 22 → 11 (-50%) | 8 → 8 (0%) | 1705 → 666 (-61%) |
| analytics.courseStudents | 57 → 18 (-68%) | 5 → 5 (0%) | 39504 → 4915 (-88%) |
| analytics.activityFeed | 14 → 17 (21%) | 3 → 3 (0%) | 8181 → 1939 (-76%) |
| assignments.byCourse.instructor | 12 → 16 (33%) | 4 → 4 (0%) | 1683 → 957 (-43%) |
| enrollments.roster | 17 → 18 (6%) | 5 → 4 (-20%) | 15833 → 3656 (-77%) |
| grades.teachingAnalytics | 25 → 21 (-16%) | 8 → 5 (-37%) | 3277 → 966 (-71%) |
| grades.gradebook.instructor | 24 → 25 (4%) | 7 → 6 (-14%) | 19753 → 3843 (-81%) |
| quizzes.review | 41 → 55 (34%) | 8 → 7 (-12%) | 142065 → 8176 (-94%) |
| auth.users | 14 → 13 (-7%) | 2 → 2 (0%) | 23447 → 3332 (-86%) |
| analytics.adminOverview | 20 → 12 (-40%) | 7 → 7 (0%) | 726 → 691 (-5%) |

| Màn hình | Request trước → sau | ms trước → sau | Byte trước → sau |
|---|---|---|---|
| studentHome | 9 → 5 | 496 → 435 (-12%) | 46591 → 7955 (-83%) |
| instructorHome | 10 → 5 | 92 → 49 (-47%) | 69403 → 4641 (-93%) |
| instructorGradingQuizzes | 6 → 1 | 106 → 12 (-89%) | 375263 → 496 (-100%) |

Bundle Android (.hbc): 7852085 → 5873869 byte (-25%)

---

# Đợt đồng bộ web ↔ mobile (G3)

Đo trên `lms_db_test` vừa seed + dữ liệu học kỳ mẫu, cùng điều kiện cho cả hai lần: trước G3 `docs/perf/before-g3.json`, sau G3 `docs/perf/after-g3.json`. Bảng đầy đủ từng endpoint: `docs/perf/comparison-g3.md`.

**API.** G3 chủ yếu tối ưu phía client nên số câu SQL và byte truyền của từng endpoint không đổi; thời gian giảm 6–50% ở đa số endpoint nhưng phần lớn nằm trong nhiễu đo (trung vị 3 lần). `studentHome` 2951 → 1624 ms chủ yếu do ai-service đã khởi động sẵn.

**Màn hình web** (cùng lần đo sau G3; "trước" là cách gọi cũ vẫn còn chạy được):

| Màn hình | Request | ms | Byte truyền |
|---|---|---|---|
| Thư viện đề — cách cũ (my-created + chi tiết từng khóa) | 4 | 78 | 8 568 |
| Thư viện đề — endpoint gộp `my-quizzes` | 2 | 26 | 1 850 |
| Dashboard giảng viên (khóa, danh mục, hàng đợi chấm, chuông) | 4 | 45 | 3 152 |
| Trang khóa học (sinh viên) | 4 | 100 | 2 419 |

Số request của thư viện đề cũ tăng theo số khóa (1 + N); bản mới luôn là 2.

**Bundle web** (`next build`, First Load JS):

| Trang | Trước | Sau |
|---|---|---|
| `/courses/[id]` | 383 kB | 169 kB (−56%) |
| `/student` | 271 kB | 154 kB (−43%) |
| `/admin` | 235 kB | 138 kB (−41%) |
| `/courses/[id]/learn` | 199 kB | 205 kB (+3%, runtime next/image dùng chung) |
| `/instructor` | 203 kB | 210 kB (+3%, như trên) |

**Thay cho polling:** trang kết quả quiz và modal chấm bài nhận `quiz:graded` qua socket; poll 3–5 s trước đây thành dự phòng 15 s và dừng khi tab ẩn. Dữ liệu dùng chung giữa các trang (TanStack Query) không tải lại trong thời gian còn "tươi" (danh mục 10 phút, khóa đang dạy 2 phút).

**Kiểm chứng:** `npm run e2e:mobile` 45/45 PASS (`docs/perf/e2e-mobile.md`), `node scripts/e2e-web-smoke.mjs` 17/17 trang PASS, HTML các trang Next.js trả 200 (`docs/perf/e2e-web.md`), `npm run test:routes` 23/23.
