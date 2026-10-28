# Chuyển động và class không có tác dụng (motion audit)

Đo bằng `node scripts/ui-motion-audit.mjs` (chỉ đọc mã nguồn web). Số liệu thô nằm trong `motion-audit.before.json` và `motion-audit.after.json`. Quy tắc chuyển động xem `STYLE.md` §4.

| Chỉ số | Ý nghĩa | Trước | Sau |
|---|---|---|---|
| `deadEnter` | Class kiểu `animate-in`, `fade-in`, `zoom-in-95`, `slide-in-from-*`. Các class này không sinh CSS vì chưa cài tailwindcss-animate | 185 | 0 |
| `deadV4` | Class chỉ có ở Tailwind v4 nên vô hiệu trên v3.4: `shadow-xs/2xs`, `backdrop-blur-xs`, `py-0.2`, `outline-hidden`, `w-88` | 151 | 0 |
| `bounceOrPing` | `animate-bounce`, `animate-ping` lặp vô hạn | 6 | 0 |
| `decorativePulse` | `animate-pulse` | 10 | 5 |
| `bigScale` | Rê chuột phóng từ `scale-105` trở lên (trừ `scale-110` của nút biểu cảm) | 13 | 0 |
| `liftOver2px` | Rê chuột nhấc lên quá 2px | 1 | 0 |
| `longDuration` | Thời lượng từ 500ms trở lên | 9 | 0 |
| `transitionAll` | `transition-all` | 222 | 0 |
| `overlaysWithoutEsc` | Overlay `fixed inset-0` không đóng được bằng Esc | 58 | 0 |

**Cách xử lý từng nhóm:**

- `deadEnter`: chuyển sang keyframe tự định nghĩa trong `tailwind.config.js`.
  - Nền mờ dùng `animate-fade-in` (180ms).
  - Modal, menu dùng `animate-pop` (scale 0.98, 180ms).
  - Thẻ dùng `animate-fade-up` (8px, 220ms).
  - Drawer dùng `animate-slide-in-right-sm` (12px).
- `deadV4`: định nghĩa thêm token `shadow-xs`, `shadow-2xs`, `backdrop-blur-xs`; các class còn lại đổi sang class v3 tương đương.
- `decorativePulse`: 5 chỗ còn lại đều báo trạng thái đang chạy thật (đang tìm, đang ghi âm, đang soạn tin), nên giữ. Skeleton giờ dùng hiệu ứng `shimmer`.
- `transitionAll`: đổi sang `transition-ui`, chỉ chuyển màu, viền, bóng, transform và độ mờ. Riêng thanh tiến độ dùng `transition-bar` (chuyển width).
- `overlaysWithoutEsc`: dùng `useDialogA11y` cho Modal, hộp alert/confirm và Navbar, gồm giữ focus, Esc, trả focus, khóa cuộn. Các overlay viết tay dùng `useEscapeClose`. Hai thông báo "tài khoản bị khóa" và "phiên hết hạn" cố ý không cho đóng bằng Esc, có đánh dấu `overlay-esc: blocking` trong mã.

Khi hệ điều hành bật "giảm chuyển động", `globals.css` rút mọi animation và transition xuống 1ms và chỉ chạy một lần.

Trên mobile:

- `PressableScale` vẫn giữ nguyên thông số (0.97 / 0.94).
- Thêm `PressableFade` cho link và các dòng danh sách.
- Thanh tiến độ không còn chạy lại từ 0 mỗi lần vào màn.
- Confetti nhẹ hơn: 20 mảnh, khoảng 1,3 giây, xoay nửa vòng.
- Các khối trên màn tổng quan xuất hiện qua `Enter`: dịch 8px trong 220ms, lệch nhau 40ms. `Enter` tự tắt khi bật "giảm chuyển động".
