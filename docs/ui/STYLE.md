# Giao diện: quy tắc chữ và trình bày

Áp dụng cho web (`apps/web`) và mobile (`apps/mobile`). Nhãn, màu và icon của mọi trạng thái lấy từ `packages/ui-semantics`; thành phần web ở `apps/web/components/ui`, mobile ở `apps/mobile/src/components/ui`. Đo bằng `node scripts/ui-copy-audit.mjs` (kết quả: [copy-audit.md](copy-audit.md)).

## 1. Chữ

| Loại | Giới hạn | Ví dụ |
|---|---|---|
| Tiêu đề trang, khối | ≤ 4 từ, không phụ đề | "Khóa học", "Sổ điểm" |
| Nút, mục menu | Động từ + đối tượng, ≤ 3 từ, viết hoa chữ đầu | "Tạo khóa học", "Giao bài", "Lưu" |
| Trạng thái | Icon + ≤ 2 từ | "Quá hạn", "Chờ chấm" |
| Trống | Tiêu đề ≤ 6 từ + 1 câu ≤ 12 từ + 1 nút | "Chưa có bài tập" · "Bài tập giao sẽ hiện ở đây." · [Giao bài] |
| Toast | ≤ 10 từ | "Đã lưu bài học" |
| Xác nhận | Tiêu đề = hành động + đối tượng; thân ≤ 20 từ, chỉ nêu hệ quả | "Xóa bài học “Giới thiệu”?" · "Tài liệu và bài tập gắn với bài sẽ thành tài nguyên chung." |
| Lỗi | Nói chuyện gì xảy ra + cách xử lý, không đổ lỗi | "Không tải được bài học. Thử lại." |

- Mỗi thông tin xuất hiện **một lần** trên một màn.
- **Trạng thái bình thường im lặng**: chỉ hiện điều bất thường (bị khóa, quá hạn, chờ chấm, lỗi).
- Không song ngữ trong ngoặc ("(Instructor Studio)", "Cơ bản (Beginner)"), không thuật ngữ kỹ thuật (Docker, worker, schema, 429, mã ID), không emoji, không Title Case ("Tạo Khóa Học Mới" → "Tạo khóa học").
- Thuật ngữ thống nhất theo `GLOSSARY` trong ui-semantics: Sinh viên, MSSV, Bài kiểm tra, Sổ điểm, Điểm gắn kết, Nhóm học tập.

## 2. Ba tầng giải thích (thay hộp chữ tô màu luôn hiện)

1. **Hint dưới ô nhập** — ≤ 8 từ, chỉ khi sai sẽ mất dữ liệu hoặc không làm tiếp được.
2. **`InfoTip` ⓘ** — quy tắc, cách tính: trọng số 20/30/50, mô hình nguy cơ, luật xem video, quy chế giám sát.
3. **`FirstUseHint`** — hướng dẫn thao tác lần đầu (dán điểm từ Excel, bảng trong trình soạn); đóng là nhớ (localStorage).

Hướng dẫn dài, nhiều bước: đưa vào `Disclosure` ("Nâng cao", "Quy chế").

## 3. Ngân sách chữ giải thích mỗi màn

| Loại màn | Tối đa |
|---|---|
| Dashboard | 2 câu |
| Danh sách | 1 câu |
| Chi tiết | 3 câu |
| Form | 1 hint/ô khi thật cần + 3 ⓘ |
| Modal | 1 câu |

## 4. Thị giác

- **Màu**: brand (`brand-600`) chỉ cho hành động chính; nút phụ trung tính (`secondary`, `ghost`); phá hủy = rose (`danger`). Màu ngữ nghĩa (success/warning/orange/danger/info/violet/cyan) **chỉ trên chip trạng thái**, lấy từ ui-semantics.
- **≤ 1 banner** mỗi màn (`Alert` 1 dòng + "Chi tiết").
- **Số liệu là hình**: `StatTile`, `ProgressRing`, `ProgressBar`, `SegmentedBar`, `StackedProgress` thay cho câu mô tả số.
- Không gradient, bóng màu, hiệu ứng ping trang trí. Ảnh bìa khóa học được phép.

## 5. Chữ, khoảng cách, bo góc

| | Giá trị |
|---|---|
| Cỡ chữ | 12 / 14 / 16 / 18 / 22 / 28 px (không dưới 12) |
| Độ đậm | 400 thường, 600 nhãn/nút, 700 tiêu đề/số liệu (không 800/900) |
| Chữ phụ | tối thiểu `slate-500` |
| Font | Be Vietnam Pro (web `next/font`, mobile `expo-font`) |
| Khoảng cách | 4 / 8 / 12 / 16 / 24 / 32 |
| Bo góc | 8 ô nhập/nút (`rounded-control`) · 12 chip (`rounded-chip`) · 20 card (`rounded-card`) · 28 sheet/modal (`rounded-sheet`) |

## 6. Icon theo đối tượng (`OBJECT_ICONS`)

Khóa học `BookOpen` · Bài học `PlayCircle` · Tài liệu `FileText` · Bài tập `ClipboardList` · Bài kiểm tra `FileQuestion` · Sinh viên `Users` · Sổ điểm `Table2` · Lịch `CalendarDays` · Tin nhắn `MessageSquare` · Nhóm `UsersRound` · AI `Sparkles`.

## 7. Trước → sau

| Trước | Sau |
|---|---|
| Badge "Bảng điều khiển Giảng viên (Instructor Studio)" + phụ đề 18 từ | H1 "Khóa học" + nút "Tạo khóa học" |
| "Thêm 1 Học Viên (Nhập Mã Số Học Viên)" | "Thêm sinh viên", placeholder "MSSV" |
| "Giao Bài Tập & Đồng Bộ Sổ Điểm" | "Giao bài" |
| 4 thẻ loại bài, mỗi thẻ "(chiếm 20% điểm môn học)" | Nút chọn 4 đoạn "Thường kỳ 20% · Giữa kỳ 30% · Cuối kỳ 50% · Ôn tập 0%" |
| Gợi ý LessonPicker 20 từ lặp ở 3 form | Bỏ (lựa chọn "Chung của khóa" đã tự nói) |
| Banner gradient "Chế Độ Xem Trước Đề Thi (Giảng Viên / Quản Trị Viên)" | Thanh trung tính: chip "Xem trước" · "15 phút · 20 câu · đạt 60%" · "Sửa" |
| "Chấm Code tự động chưa hoàn tất… Kiểm tra Docker và worker…" | "Chưa chấm được bài code" + "Chấm lại" |
| "Giám sát: không ghi nhận rời trang hay sao chép…" | Icon khiên xanh; khi có vi phạm: chip "Rời trang 3" · "Dán 1" |
| Hộp khóa "Khóa học riêng tư: Sẽ không xuất hiện…" (40 từ) | Công tắc "Riêng tư" + ⓘ |
| Alert web nút "Đồng ý" | "Đóng" |
| "Bạn có chắc chắn muốn xóa…?" | "Xóa “Tên bài”?" + 1 câu hệ quả |
| Hộp ℹ️ 40 từ định dạng MSSV | ⓘ cạnh ô MSSV |

## Tài khoản demo trên web

Trang đăng nhập web chỉ hiện menu "Tài khoản demo" khi `NEXT_PUBLIC_DEMO=1` hoặc khi chạy `next dev`. Bản build để chấm đồ án cần đặt biến này trong môi trường của `apps/web` (ví dụ `NEXT_PUBLIC_DEMO=1 npm run build --workspace=apps/web`). Mobile vẫn hiện danh sách tài khoản mẫu như trước.
