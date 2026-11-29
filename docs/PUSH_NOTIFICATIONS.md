# Thông báo đẩy (khi app mobile đã tắt)

## Cách hoạt động

| Khi nào | Ai lo | Hiện ra sao |
| --- | --- | --- |
| App đang mở | `HeadsUp` trong app (Socket.IO) | Bong bóng nổi ở đầu màn hình, chạm để mở |
| App chạy nền / đã tắt | collab-service → Expo Push → Firebase (FCM) | Thông báo hệ thống nổi trên màn hình (kênh mức HIGH) |

- **Tin nhắn mới** (chat riêng, nhóm): gửi cho các thành viên khác trong cuộc trò chuyện. Không gửi cho người đã tắt thông báo cuộc trò chuyện đó.
- **Mọi thông báo trong chuông** (nhắc hạn 12h, chấm điểm, lịch học, mời vào nhóm…): gửi tới người nhận.
  - Thông báo do lms-api, ai-service hay analytics tạo đều đi qua collab-service, nên chỉ collab-service gửi đẩy.
- **Kênh Android** (người dùng chỉnh được trong Cài đặt → Thông báo của máy):
  - `messages`: Tin nhắn
  - `reminders`: Nhắc hạn nộp bài & lịch học
  - `default`: Thông báo chung
- **Chạm vào thông báo:** app mở đúng cuộc trò chuyện hoặc bài tập/quiz, kể cả khi app đang tắt hẳn. Thông báo được đánh dấu đã đọc.
- **Khi nào ngừng nhận:**
  - Tắt "Thông báo đẩy" ở trang Cá nhân.
  - Đăng xuất: máy đó thôi nhận thông báo của tài khoản.
- **Lưu token:** bảng `push_tokens` (migration `202611290001_push_tokens`). collab-service tự tạo bảng khi khởi động nếu DB chưa chạy migration.

## Việc cần làm một lần (chủ dự án)

Android chỉ nhận được thông báo khi app tắt nếu bản build có Firebase. Bản build không có Firebase vẫn chạy bình thường, chỉ là không có thông báo đẩy.

1. **Tạo app Android trên Firebase.** Vào <https://console.firebase.google.com>, tạo project (hoặc dùng project có sẵn), rồi **Add app → Android**:
   - Package name: `vn.edu.iuh.smartlms`
   - Tải `google-services.json` về.
2. **Đưa file vào bản build EAS.** Chọn một trong hai cách:
   - Đặt file vào `apps/mobile/google-services.json` (file này không phải bí mật, có thể commit).
   - Hoặc lưu thành biến môi trường dạng file trên EAS:
     ```powershell
     eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --environment production --visibility secret
     ```
3. **Cho Expo quyền gửi qua FCM.** Trên Firebase: **Project settings → Service accounts → Generate new private key** (tải file JSON). Sau đó trong `apps/mobile` chạy:
   ```powershell
   eas credentials
   ```
   Chọn **Android → profile build (preview/production) → Google Service Account → Manage your Google Service Account Key for Push Notifications (FCM V1)**, rồi tải file JSON vừa tạo lên.
4. **Build lại APK và cài lên máy.** Lần đầu đăng nhập, Android 13+ sẽ hỏi quyền thông báo, chọn **Cho phép**.
5. **Kiểm tra máy.** Với realme/OPPO/Xiaomi, nên cho Smart LMS "Cho phép chạy nền" / tắt tối ưu pin để thông báo đến đúng lúc.

## Biến môi trường (collab-service)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PUSH_NOTIFICATIONS` | bật | `off` để tắt gửi đẩy |
| `EXPO_ACCESS_TOKEN` | trống | Chỉ cần khi bật "Enhanced push security" trên expo.dev |

lms-api có `DEADLINE_REMINDERS=off` để tắt nhắc hạn 12h.
