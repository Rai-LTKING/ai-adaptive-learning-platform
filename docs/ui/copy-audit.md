# Đo chữ và lỗi trình bày (copy audit)

Sinh bằng `node scripts/ui-copy-audit.mjs`. Số liệu thô: `copy-audit.baseline.json` (trước mọi thay đổi giao diện, commit `0b4dcea`), `copy-audit.before.json` (sau bước token/font của G0, trước khi làm gọn từng màn), `copy-audit.after.json` (sau G2).

**Cách đếm.** "Câu giải thích" là đoạn chữ tiếng Việt ≥ 6 từ trong JSX (giữa hai thẻ) hoặc trong prop hiển thị (`description`, `subtitle`, `hint`, `helperText`, `body`, `placeholder`…). Thông báo lỗi trong code không tính. `components/ui` và test không tính. Đây là chỉ số so sánh, không phải số chữ chính xác trên màn hình.

## Trước (baseline, commit 0b4dcea)

| Nhóm | Câu giải thích | Từ | Emoji | font-black/extrabold | Chữ < 12px | Gradient | Hộp tô màu có viền | window.confirm/alert | uppercase |
|---|---|---|---|---|---|---|---|---|---|
| Web — tổng | 419 | 4 312 | 63 | 385 | 698 | 69 | 270 | 5 | 138 |
| Web — giảng viên | 187 | 2 096 | 6 | 121 | 219 | 5 | 78 | 2 | 30 |
| Web — sinh viên | 136 | 1 402 | 17 | 202 | 279 | 41 | 127 | 3 | 75 |
| Web — quản trị | 26 | 219 | 9 | 45 | 43 | 1 | 34 | 0 | 13 |
| Web — khung chung (chat, nhóm, lịch, navbar) | 70 | 595 | 31 | 17 | 157 | 22 | 31 | 0 | 20 |
| Mobile — tổng | 125 | 1 234 | 15 | 0 | 5 | 15 | 0 | 0 | 1 |

## Sau G0 (token web, font, chữ ≥ 12px)

| Nhóm | Câu giải thích | Emoji | font-black | Chữ < 12px | Gradient | Hộp tô màu | uppercase |
|---|---|---|---|---|---|---|---|
| Web — tổng | 421 | 61 | 0 | 8 | 69 | 267 | 1 |
| Mobile — tổng | 125 | 15 | 0 | 5 | 15 | 0 | 1 |

## Mục tiêu G2

- Câu giải thích luôn hiện giảm ≥ 70% ở web (419 → ≤ 126).
- 0 emoji trong UI, 0 chữ < 12px, 0 `font-black` ngoài h1, 0 `window.confirm`.

## Sau G2

_(cập nhật khi xong G2)_
