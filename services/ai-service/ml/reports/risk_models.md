# Mô hình dự đoán nguy cơ (OULAD)

Sinh tự động bởi `python -m ml.train` lúc 2026-11-12T07:37:31Z (scikit-learn 1.9.1).
Chi tiết đầy đủ trong `ml/models/model_card.json`.

## Thiết kế

- **Dữ liệu:** OULAD, huấn luyện trên 2013B, 2013J, 2014B, kiểm thử trên 2014J (chia theo thời gian).
- **Feature (15):** chỉ hành vi học tập và kết quả đánh giá; không dùng nhân khẩu học. Bỏ `events_per_active_day` vì phụ thuộc thang đo (OULAD đếm click, LMS đếm sự kiện).
- **Chọn tham số:** GroupKFold 4 phần theo học phần (`code_module`), chấm ROC-AUC, để mô hình dùng được cho học phần mới.
- **Thuật toán so sánh (4):** Logistic Regression, Random Forest, HistGradientBoosting, XGBoost (XGBoost 3.4.1, `tree_method=hist`).
- **Chọn thuật toán:** quy tắc 1-SE — mô hình đơn giản nhất (LR → HistGB → XGBoost → RF) có ROC-AUC CV không thấp hơn mô hình tốt nhất quá một sai số chuẩn.
- **Mất cân bằng lớp:** `class_weight=balanced` (LR, RF, HistGB), `scale_pos_weight` = số mẫu âm / số mẫu dương (XGBoost); sau đó hiệu chỉnh xác suất bằng isotonic (CalibratedClassifierCV, 5 phần).
- **Ngưỡng** (chọn trên dự đoán out-of-fold của tập huấn luyện): MEDIUM = ngưỡng cao nhất giữ Recall ≥ 0.80; HIGH = ngưỡng cao nhất giữ Recall ≥ 0.50 (nhóm xác suất cao nhất, Precision cao hơn).

## Bỏ học — lớp dương: Withdrawn (rút khỏi học phần sau mốc)

### So sánh thuật toán trên tập test 2014J

| Mốc | Thuật toán | CV ROC-AUC (± độ lệch) | ROC-AUC | PR-AUC | Precision | Recall | F1 |
| --: | :-- | --: | --: | --: | --: | --: | --: |
| 28 | Logistic Regression **(chọn)** | 0.642 ± 0.044 | 0.664 | 0.307 | 0.271 | 0.692 | 0.389 |
| 28 | Random Forest | 0.647 ± 0.040 | 0.677 | 0.360 | 0.268 | 0.727 | 0.391 |
| 28 | HistGradientBoosting | 0.633 ± 0.042 | 0.657 | 0.303 | 0.246 | 0.771 | 0.373 |
| 28 | XGBoost | 0.639 ± 0.026 | 0.663 | 0.301 | 0.246 | 0.797 | 0.376 |
| 56 | Logistic Regression **(chọn)** | 0.665 ± 0.026 | 0.698 | 0.318 | 0.256 | 0.682 | 0.372 |
| 56 | Random Forest | 0.670 ± 0.029 | 0.700 | 0.324 | 0.247 | 0.746 | 0.371 |
| 56 | HistGradientBoosting | 0.664 ± 0.034 | 0.685 | 0.268 | 0.244 | 0.750 | 0.368 |
| 56 | XGBoost | 0.662 ± 0.036 | 0.691 | 0.280 | 0.234 | 0.779 | 0.359 |
| 84 | Logistic Regression **(chọn)** | 0.680 ± 0.032 | 0.701 | 0.267 | 0.190 | 0.803 | 0.308 |
| 84 | Random Forest | 0.676 ± 0.029 | 0.709 | 0.284 | 0.185 | 0.844 | 0.304 |
| 84 | HistGradientBoosting | 0.668 ± 0.034 | 0.697 | 0.257 | 0.186 | 0.837 | 0.305 |
| 84 | XGBoost | 0.667 ± 0.038 | 0.702 | 0.271 | 0.183 | 0.838 | 0.301 |

### Mô hình dùng trong hệ thống (đã hiệu chỉnh)

| Mốc | Thuật toán | ROC-AUC | PR-AUC | Ngưỡng MEDIUM | Precision / Recall / F1 | Ngưỡng HIGH | Precision / Recall | Brier (trước → sau) | ECE (trước → sau) |
| --: | :-- | --: | --: | --: | :-- | --: | :-- | :-- | :-- |
| 28 | Logistic Regression | 0.664 | 0.307 | 0.154 | 0.271 / 0.689 / 0.389 | 0.259 | 0.338 / 0.434 | 0.232 → 0.151 | 0.272 → 0.040 |
| 56 | Logistic Regression | 0.697 | 0.316 | 0.124 | 0.245 / 0.711 / 0.365 | 0.222 | 0.344 / 0.421 | 0.210 → 0.126 | 0.281 → 0.022 |
| 84 | Logistic Regression | 0.701 | 0.265 | 0.089 | 0.188 / 0.817 / 0.306 | 0.152 | 0.250 / 0.453 | 0.213 → 0.108 | 0.314 → 0.011 |

Ma trận nhầm lẫn tại ngưỡng MEDIUM (test):

- Ngày 28: TP 1,228, FP 3,304, FN 555, TN 4,127 (tỷ lệ dương 19.4%).
- Ngày 56: TP 1,029, FP 3,163, FN 418, TN 4,269 (tỷ lệ dương 16.3%).
- Ngày 84: TP 930, FP 4,007, FN 208, TN 3,426 (tỷ lệ dương 13.3%).

Feature quan trọng nhất (permutation importance, mốc giữa): Độ đều đặn so với lớp (0.097), Điểm trung bình (0.044), Tỷ lệ nộp muộn (0.023), Tỷ lệ nộp bài (0.021), Mức gần đây so với lớp (0.015).

![roc_pr_dropout.png](figures/roc_pr_dropout.png)
![compare_dropout.png](figures/compare_dropout.png)
![calibration_dropout.png](figures/calibration_dropout.png)
![importance_dropout.png](figures/importance_dropout.png)

## Trượt môn — lớp dương: Fail (so với Pass / Distinction, bỏ SV đã rút)

### So sánh thuật toán trên tập test 2014J

| Mốc | Thuật toán | CV ROC-AUC (± độ lệch) | ROC-AUC | PR-AUC | Precision | Recall | F1 |
| --: | :-- | --: | --: | --: | --: | --: | --: |
| 28 | Logistic Regression **(chọn)** | 0.754 ± 0.046 | 0.737 | 0.515 | 0.372 | 0.805 | 0.509 |
| 28 | Random Forest | 0.768 ± 0.030 | 0.753 | 0.568 | 0.407 | 0.742 | 0.526 |
| 28 | HistGradientBoosting | 0.763 ± 0.029 | 0.744 | 0.546 | 0.392 | 0.774 | 0.520 |
| 28 | XGBoost | 0.760 ± 0.032 | 0.748 | 0.551 | 0.391 | 0.797 | 0.524 |
| 56 | Logistic Regression **(chọn)** | 0.821 ± 0.026 | 0.808 | 0.661 | 0.491 | 0.730 | 0.587 |
| 56 | Random Forest | 0.823 ± 0.028 | 0.813 | 0.675 | 0.468 | 0.771 | 0.582 |
| 56 | HistGradientBoosting | 0.819 ± 0.026 | 0.814 | 0.671 | 0.471 | 0.774 | 0.585 |
| 56 | XGBoost | 0.816 ± 0.028 | 0.814 | 0.667 | 0.477 | 0.770 | 0.589 |
| 84 | Logistic Regression **(chọn)** | 0.854 ± 0.019 | 0.835 | 0.716 | 0.489 | 0.789 | 0.604 |
| 84 | Random Forest | 0.858 ± 0.017 | 0.840 | 0.729 | 0.482 | 0.800 | 0.601 |
| 84 | HistGradientBoosting | 0.855 ± 0.017 | 0.832 | 0.713 | 0.478 | 0.804 | 0.600 |
| 84 | XGBoost | 0.853 ± 0.021 | 0.829 | 0.703 | 0.475 | 0.801 | 0.596 |

### Mô hình dùng trong hệ thống (đã hiệu chỉnh)

| Mốc | Thuật toán | ROC-AUC | PR-AUC | Ngưỡng MEDIUM | Precision / Recall / F1 | Ngưỡng HIGH | Precision / Recall | Brier (trước → sau) | ECE (trước → sau) |
| --: | :-- | --: | --: | --: | :-- | --: | :-- | :-- | :-- |
| 28 | Logistic Regression | 0.737 | 0.513 | 0.230 | 0.380 / 0.795 / 0.514 | 0.442 | 0.495 / 0.492 | 0.209 → 0.175 | 0.190 → 0.066 |
| 56 | Logistic Regression | 0.808 | 0.658 | 0.306 | 0.488 / 0.731 / 0.585 | 0.613 | 0.761 / 0.352 | 0.167 → 0.144 | 0.146 → 0.036 |
| 84 | Logistic Regression | 0.835 | 0.713 | 0.276 | 0.487 / 0.791 / 0.603 | 0.602 | 0.770 / 0.469 | 0.156 → 0.132 | 0.144 → 0.041 |

Ma trận nhầm lẫn tại ngưỡng MEDIUM (test):

- Ngày 28: TP 1,571, FP 2,561, FN 404, TN 2,895 (tỷ lệ dương 26.6%).
- Ngày 56: TP 1,443, FP 1,512, FN 532, TN 3,945 (tỷ lệ dương 26.6%).
- Ngày 84: TP 1,563, FP 1,644, FN 413, TN 3,813 (tỷ lệ dương 26.6%).

Feature quan trọng nhất (permutation importance, mốc giữa): Độ đều đặn so với lớp (0.052), Điểm so với lớp (0.032), Điểm trung bình (0.025), Tỷ lệ nộp bài (0.016), Xu hướng điểm (0.013).

![roc_pr_performance.png](figures/roc_pr_performance.png)
![compare_performance.png](figures/compare_performance.png)
![calibration_performance.png](figures/calibration_performance.png)
![importance_performance.png](figures/importance_performance.png)

## Giới hạn

- Huấn luyện trên OULAD (đại học mở ở Anh, học từ xa); hành vi sinh viên LMS của trường có thể khác. Feature phân vị trong lớp giảm lệch thang đo nhưng không loại bỏ hoàn toàn.
- Hệ thống chưa có nhãn thật từ LMS: cần thu thập kết quả cuối khóa để đánh giá lại và huấn luyện bổ sung.
- Xác suất chỉ là tín hiệu hỗ trợ giảng viên, không dùng để xếp loại hay ra quyết định tự động về sinh viên; sinh viên không thấy điểm nguy cơ thô.
- Không dùng thông tin nhân khẩu học nên không đánh giá được công bằng theo nhóm nhân khẩu; cần theo dõi tỷ lệ báo nhầm theo khóa / lớp khi triển khai.
- Mỗi mốc có một mô hình; sinh viên nằm giữa hai mốc dùng mô hình của mốc gần nhất đã qua.
