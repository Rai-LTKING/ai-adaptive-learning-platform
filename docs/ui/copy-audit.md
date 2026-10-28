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

Số liệu thô: `copy-audit.after.json`. Từ lần đo này, chữ nằm trong `<InfoTip>` (chỉ hiện khi bấm ⓘ) được đếm riêng ở cột "Khi bấm ⓘ" và không cộng vào "Câu giải thích"; `FirstUseHint` và `Disclosure` vẫn tính là luôn hiện. Baseline không có InfoTip nên so sánh vẫn công bằng.

| Nhóm | Câu giải thích (luôn hiện) | Trước → sau | Khi bấm ⓘ | Emoji | font-black | Chữ < 12px | Gradient | window.confirm/alert | uppercase |
|---|---|---|---|---|---|---|---|---|---|
| Web — tổng | 111 | 419 → 111 (−73%) | 17 | 12¹ | 0 | 0 | 22 | 0 | 1² |
| Web — giảng viên | 39 | 187 → 39 (−79%) | 10 | 0 | 0 | 0 | 4 | 0 | 1² |
| Web — sinh viên | 39 | 136 → 39 (−71%) | 3 | 0 | 0 | 0 | 5 | 0 | 0 |
| Web — quản trị | 7 | 26 → 7 (−73%) | 4 | 0 | 0 | 0 | 0 | 0 | 0 |
| Web — khung chung | 26 | 70 → 26 (−63%) | 0 | 12¹ | 0 | 0 | 13 | 0 | 0 |
| Mobile — tổng | 79 | 125 → 79 (−37%) | 0 | 0 | 0 | 0 | 9³ | 0 | 0 |

¹ Bảng chọn biểu cảm trong chat/nhóm (👍 ❤️ 😂 😮 😢 🔥) là nội dung tin nhắn người dùng gửi, không phải trang trí; giữ nguyên.
² `uppercase` còn lại nằm trong mẫu ô ghi chú mà trình soạn chèn vào nội dung bài học, không phải nhãn giao diện.
³ Gradient còn lại trên mobile là ảnh bìa/hero của thẻ khóa học và logo; mobile không thuộc mục tiêu bỏ gradient của web.

**Đạt mục tiêu G2:** câu giải thích luôn hiện ở web giảm 73% (mục tiêu ≥ 70%, ≤ 126); giảng viên 39 (mục tiêu ≤ 60), sinh viên 39 (≤ 80); 0 `font-black`, 0 chữ < 12px, 0 `window.confirm/alert` ở cả hai app; emoji chỉ còn bảng chọn biểu cảm.

Chưa làm trong G2 (ghi nhận, không chặn): tách file `workspaces/[id]/page.tsx` theo tab và đổi sang nền sáng; `FloatingStack` riêng (chồng nút đã xử lý bằng thanh quiz dở dưới navbar).

## Sau khi khôi phục bố cục cũ (28/10/2026)

Bố cục G2 bị đánh giá là quá đơn giản. Các màn đã dựng lại trong G2 được đưa về bố cục và kiểu dáng trước G2 (thẻ, màu, gradient, emoji, phụ đề ngắn) trên cả web và mobile. Sau đó chỉ cắt các đoạn giải thích dài hoặc lặp lại.

Phần được giữ từ các đợt sau:

- **Không đưa lại nội dung giả.** Số liệu trang chủ lấy từ `/api/stats/public`. Thẻ gợi ý AI ở hồ sơ lấy dữ liệu thật. Không còn AI Co-pilot mô phỏng, cũng không còn giá trị bịa như "K26-CNTT".
- **Bảo mật đăng nhập.** Tài khoản demo chỉ hiện ở bản dev hoặc khi `NEXT_PUBLIC_DEMO=1`. Mobile không gợi ý mật khẩu mặc định.
- **Luật video chung với mobile.** Được tua lùi, tốc độ tối đa 2×, không tua vượt phần đã xem.
- **Font Be Vietnam Pro.**
- **Các thay đổi G3** (dữ liệu, realtime, hiệu năng): TanStack Query, đẩy kết quả chấm `quiz:graded`, tải bù khi socket kết nối lại, tải lười các tab và modal nặng, chip "bài chờ chấm".

Số liệu thô nằm trong `copy-audit.restored.json`. Công cụ chỉ đếm câu nằm trên một dòng. Các đoạn dài xuống nhiều dòng (phần lớn chữ đã cắt) không được tính vào cột câu, nên số từ phản ánh lượng cắt rõ hơn.

| Nhóm | Câu giải thích | Số từ | Baseline (câu / từ) |
|---|---|---|---|
| Web — tổng | 296 | 2503 | 419 / — |
| Mobile — tổng | 122 | 1198 | 125 / — |

So với ngay sau khi khôi phục (chưa cắt chữ), web giảm từ 317 xuống 296 câu và từ 2935 xuống 2503 từ. Khoảng 40 đoạn trên 15 từ được rút còn một câu ngắn hoặc bỏ hẳn. Ví dụ:

- Hộp "khóa học riêng tư" 46 từ.
- Đoạn chờ duyệt giảng viên 50 từ.
- Mô tả bốn loại bài tập kèm trọng số.
- Câu quy chế quiz nhắc đến một nút không tồn tại.

Các tiêu chí G2 về số câu, emoji và gradient không còn áp dụng cho bố cục đã khôi phục.
