# So sánh hiệu năng API mobile

Trước: 2026-10-27T20:22:03.077Z · Sau: 2026-10-28T01:26:07.376Z

| Endpoint | ms trước → sau | SQL trước → sau | Byte truyền trước → sau |
|---|---|---|---|
| auth.me | 26 → 18 (-31%) | 4 → 4 (0%) | 591 → 589 (0%) |
| enrollments.mine | 26 → 21 (-19%) | 4 → 4 (0%) | 2053 → 2052 (0%) |
| courses.list | 14 → 10 (-29%) | 3 → 3 (0%) | 2420 → 2414 (0%) |
| courses.detail | 15 → 13 (-13%) | 8 → 8 (0%) | 1052 → 1056 (0%) |
| enrollments.status | 67 → 57 (-15%) | 12 → 12 (0%) | 703 → 703 (0%) |
| lessons.get | 30 → 26 (-13%) | 6 → 6 (0%) | 807 → 867 (7%) |
| assignments.byCourse.student | 42 → 39 (-7%) | 6 → 6 (0%) | 602 → 602 (0%) |
| calendar.events | 59 → 49 (-17%) | 8 → 8 (0%) | 3579 → 3568 (0%) |
| notifications.list | 12 → 9 (-25%) | 2 → 2 (0%) | 476 → 476 (0%) |
| grades.transcript | 54 → 27 (-50%) | 8 → 8 (0%) | 2099 → 2096 (0%) |
| grades.gradebook.student | 28 → 19 (-32%) | 5 → 5 (0%) | 954 → 954 (0%) |
| analytics.me | 48 → 31 (-35%) | 10 → 8 (-20%) | 1481 → 1479 (0%) |
| analytics.meCourse | 41 → 32 (-22%) | 13 → 13 (0%) | 840 → 842 (0%) |
| collab.conversations | 49 → 45 (-8%) | 9 → 9 (0%) | 4948 → 4945 (0%) |
| ai.recommendations | 73 → 65 (-11%) | - → - () | 1358 → 1360 (0%) |
| courses.myCreated | 16 → 17 (6%) | 2 → 2 (0%) | 1299 → 1295 (0%) |
| analytics.instructorOverview | 18 → 19 (6%) | 8 → 8 (0%) | 667 → 667 (0%) |
| analytics.courseStudents | 21 → 19 (-10%) | 5 → 5 (0%) | 4906 → 4909 (0%) |
| analytics.activityFeed | 23 → 18 (-22%) | 3 → 3 (0%) | 1903 → 1896 (0%) |
| assignments.byCourse.instructor | 27 → 24 (-11%) | 6 → 6 (0%) | 956 → 955 (0%) |
| enrollments.roster | 26 → 20 (-23%) | 4 → 4 (0%) | 3688 → 3665 (-1%) |
| grades.teachingAnalytics | 26 → 23 (-12%) | 5 → 5 (0%) | 1058 → 1058 (0%) |
| grades.gradebook.instructor | 31 → 29 (-6%) | 6 → 6 (0%) | 3837 → 3833 (0%) |
| quizzes.review | 58 → 49 (-16%) | 7 → 7 (0%) | 7752 → 7751 (0%) |
| auth.users | 20 → 17 (-15%) | 2 → 2 (0%) | 3269 → 3246 (-1%) |
| analytics.adminOverview | 20 → 16 (-20%) | 7 → 7 (0%) | 726 → 692 (-5%) |

| Màn hình | Request trước → sau | ms trước → sau | Byte trước → sau |
|---|---|---|---|
| studentHome | 5 → 5 | 2951 → 1624 (-45%) | 7400 → 7390 (0%) |
| instructorHome | 5 → 5 | 51 → 52 (2%) | 4969 → 4961 (0%) |
| instructorGradingQuizzes | 1 → 1 | 18 → 14 (-22%) | 854 → 854 (0%) |
