# Bộ dữ liệu OULAD cho mô hình dự đoán nguy cơ

Sinh tự động bởi `python -m ml.build_dataset`. Nguồn: Open University Learning Analytics Dataset
(Kuzilek et al., *Scientific Data* 4:170171, 2017; CC BY 4.0), tải qua UCI Machine Learning Repository #349.

## Thiết kế

- **Mốc dự đoán sớm:** ngày thứ 28, 56, 84 kể từ khi học phần bắt đầu. Tại mỗi mốc chỉ dùng dữ liệu trước mốc (chống rò rỉ dữ liệu tương lai).
- **Mẫu:** sinh viên đã ghi danh trước mốc và chưa rút trước mốc.
- **Nhãn:** `dropout` = Withdrawn; `performance_risk` = Fail so với Pass/Distinction (bỏ Withdrawn).
- **Chia tập theo thời gian:** train 2013B, 2013J, 2014B → test 2014J (mô phỏng dự đoán cho kỳ học mới).
- **Không dùng nhân khẩu học** (giới tính, vùng miền, imd_band, tuổi, khuyết tật, học vấn): vì đạo đức và vì LMS không thu thập.

## Tổng quan theo mốc

| Mốc (ngày) | Số dòng | Sinh viên | Học phần × kỳ | Tỷ lệ bỏ học | Dòng có nhãn kết quả | Tỷ lệ trượt | Train / Test |
| --: | --: | --: | --: | --: | --: | --: | :-- |
| 28 | 27,535 | 24,841 | 22 | 18.6% | 22,416 | 31.4% | 18,321 / 9,214 |
| 56 | 26,523 | 24,118 | 22 | 15.5% | 22,421 | 31.4% | 17,644 / 8,879 |
| 84 | 25,729 | 23,511 | 22 | 12.8% | 22,426 | 31.4% | 17,158 / 8,571 |

## Tín hiệu của từng feature (ROC-AUC đơn biến)

AUC của từng feature khi dùng riêng lẻ để xếp hạng nguy cơ (0.5 = không có tín hiệu; < 0.5 = feature càng cao càng ít nguy cơ).

| Feature | Bỏ học d28 | Bỏ học d56 | Bỏ học d84 | Trượt d28 | Trượt d56 | Trượt d84 |
| :-- | --: | --: | --: | --: | --: | --: |
| Tỷ lệ ngày có học (`active_days_ratio`) | 0.434 | 0.427 | 0.426 | 0.301 | 0.27 | 0.251 |
| Mức hoạt động mỗi ngày học (`events_per_active_day`) | 0.468 | 0.467 | 0.475 | 0.384 | 0.387 | 0.393 |
| Xu hướng hoạt động 2 tuần gần đây (`activity_trend`) | 0.517 | 0.456 | 0.479 | 0.513 | 0.481 | 0.535 |
| Số ngày chưa vào học (`days_since_last_activity`) | 0.56 | 0.587 | 0.578 | 0.66 | 0.712 | 0.733 |
| Tỷ lệ nộp bài (`submission_rate`) | 0.43 | 0.4 | 0.412 | 0.417 | 0.345 | 0.304 |
| Tỷ lệ nộp muộn (`late_rate`) | 0.546 | 0.562 | 0.57 | 0.506 | 0.525 | 0.52 |
| Điểm trung bình (`avg_score`) | 0.397 | 0.371 | 0.362 | 0.366 | 0.312 | 0.293 |
| Xu hướng điểm (`score_trend`) | 0.496 | 0.491 | 0.473 | 0.496 | 0.466 | 0.459 |
| Thời điểm ghi danh (`registration_lead_days`) | 0.529 | 0.519 | 0.516 | 0.477 | 0.477 | 0.477 |
| Mức đa dạng tài nguyên đã dùng (`resource_diversity`) | 0.467 | 0.466 | 0.468 | 0.353 | 0.336 | 0.327 |
| Đã có bài tới hạn (`has_due_assessments`) | 0.547 | 0.53 | 0.5 | 0.511 | 0.498 | 0.5 |
| Đã có điểm (`has_scores`) | 0.478 | 0.481 | 0.475 | 0.429 | 0.411 | 0.408 |
| Mức hoạt động so với lớp (`pct_events`) | 0.4 | 0.392 | 0.393 | 0.293 | 0.262 | 0.244 |
| Độ đều đặn so với lớp (`pct_active_days`) | 0.399 | 0.388 | 0.389 | 0.283 | 0.247 | 0.227 |
| Mức gần đây so với lớp (`pct_recency`) | 0.414 | 0.399 | 0.399 | 0.329 | 0.283 | 0.245 |
| Điểm so với lớp (`pct_avg_score`) | 0.394 | 0.368 | 0.358 | 0.359 | 0.303 | 0.28 |

## Giá trị trung bình theo nhãn bỏ học (mốc 28 ngày)

| Feature | Không bỏ học | Bỏ học |
| :-- | --: | --: |
| Tỷ lệ ngày có học | 0.393 | 0.332 |
| Mức hoạt động mỗi ngày học | 21.918 | 20.314 |
| Xu hướng hoạt động 2 tuần gần đây | 0.062 | 0.152 |
| Số ngày chưa vào học | 5.184 | 6.331 |
| Tỷ lệ nộp bài | 0.914 | 0.772 |
| Tỷ lệ nộp muộn | 0.206 | 0.346 |
| Điểm trung bình | 74.725 | 65.394 |
| Xu hướng điểm | -0.617 | -0.872 |
| Thời điểm ghi danh | 60.784 | 64.68 |
| Mức đa dạng tài nguyên đã dùng | 0.599 | 0.572 |
| Đã có bài tới hạn | 0.801 | 0.895 |
| Đã có điểm | 0.744 | 0.7 |
| Mức hoạt động so với lớp | 0.519 | 0.419 |
| Độ đều đặn so với lớp | 0.519 | 0.419 |
| Mức gần đây so với lớp | 0.516 | 0.43 |
| Điểm so với lớp | 0.524 | 0.389 |

## Ghi chú

- Lớp mất cân bằng (bỏ học chiếm thiểu số): khi huấn luyện dùng `class_weight` và chọn ngưỡng ưu tiên Recall.
- `avg_score`, `submission_rate` thiếu ở mốc sớm vì chưa có bài tới hạn; mô hình dùng thêm cờ `has_scores`, `has_due_assessments`.
- Thời gian dựng bộ dữ liệu: 12.2s.
