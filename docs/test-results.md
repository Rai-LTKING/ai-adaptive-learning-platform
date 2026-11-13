# Kết quả kiểm thử tự động

Sinh bởi `node scripts/test-summary.mjs --integration` lúc 15:17:25 12/11/2026.

| Lớp | Bộ kiểm thử | Tổng | Đạt | Lỗi | Bỏ qua | Thời gian (s) |
| :-- | :-- | --: | --: | --: | --: | --: |
| Gói dùng chung | packages/learning-events | 7 | 7 | 0 | 0 | 5 |
| Gói dùng chung | packages/quiz-domain | 7 | 7 | 0 | 0 | 5 |
| Gói dùng chung | packages/ui-semantics | 7 | 7 | 0 | 0 | 4 |
| Backend | services/api-gateway | 8 | 8 | 0 | 0 | 7 |
| Backend | services/lms-api (unit) | 149 | 149 | 0 | 0 | 28 |
| Backend | services/collab-service | 19 | 19 | 0 | 0 | 14 |
| Backend | services/analytics-service | 16 | 16 | 0 | 0 | 13 |
| Backend (Python) | services/ai-service (pytest) | 145 | 145 | 0 | 0 | 18 |
| Frontend Web | apps/web | 132 | 132 | 0 | 0 | 3 |
| Frontend Mobile | apps/mobile (jest) | 270 | 270 | 0 | 0 | 39 |
| Tích hợp | services/lms-api (route, DB thật) | 24 | 24 | 0 | 0 | 42 |
| **Tổng** | | **784** | **784** | **0** | **0** | 178 |

Test route lms-api chạy trên database `lms_db_test` dựng lại từ migration và seed (scripts/test-stack.mjs).
