# Collaborative Workspace & Realtime Service (`services/collab-service`)

Service thời gian thực của hệ thống, giữ mọi kết nối Socket.IO. Nó lo không gian học nhóm (workspace: kênh chat, bảng trắng, ghi chú Live Docs, Kanban, bình chọn, nhóm con, họp Jitsi), chat riêng và chat nhóm, đo mức đóng góp từng thành viên. Ngoài ra nó là điểm phát realtime chung cho các service khác (thông báo, dashboard analytics) và là nơi gửi push notification tới app mobile.

| Mục | Giá trị |
| --- | --- |
| Package | `@khoaluanlms/collab-service` |
| Công nghệ | Node.js 20, Express 4, Socket.IO 4 + `@socket.io/redis-adapter`, Prisma, `ioredis`, `amqplib`, Cloudinary, `multer` + `file-type` |
| Cổng mặc định | `5002` (`COLLAB_PORT` hoặc `PORT`). REST và WebSocket cùng một cổng |
| Phụ thuộc hạ tầng | PostgreSQL (bắt buộc), Redis (adapter nhiều instance, kênh `collab:sync`, presence, chống push trùng), RabbitMQ (sự kiện học tập), Cloudinary (tệp đính kèm), Expo Push API |
| Gói dùng chung | `@khoaluanlms/database`, `@khoaluanlms/learning-events` |

## 1. Cấu trúc thư mục

| File | Vai trò |
| --- | --- |
| `src/index.ts` | Dựng Express + HTTP server, gắn Socket.IO trước rồi mới gắn REST (để route phát được sự kiện), tạo bảng `push_tokens` nếu chưa có |
| `src/socket/index.ts` | Xác thực socket, vào / rời phòng, toàn bộ sự kiện chat, bảng trắng, Kanban, bình chọn, họp, presence |
| `src/socket/learning-analytics.ts` | Phòng `course:<id>:staff` cho dashboard giảng viên, nhịp `learning:ping` của sinh viên |
| `src/routes/workspace.routes.ts` | REST của workspace |
| `src/routes/conversation.routes.ts` | REST của chat riêng / chat nhóm |
| `src/routes/upload.routes.ts` | Tải tệp đính kèm lên Cloudinary |
| `src/routes/push.routes.ts` | Đăng ký / gỡ Expo push token |
| `src/services/access.service.ts`, `room-access.ts` | Kiểm tra quyền vào phòng, cache quyền 5 phút, đá socket khỏi phòng khi bị xóa khỏi nhóm |
| `src/services/workspace-sync.service.ts` | Tạo trọn bộ workspace (kênh mặc định, canvas, ghi chú) và đồng bộ thành viên workspace ↔ nhóm chat liên kết |
| `src/services/contribution.service.ts` | Cộng điểm đóng góp và tính lại phần trăm |
| `src/services/presence.service.ts` | Ai đang học trong khóa (Redis sorted set) |
| `src/services/push.service.ts` | Gửi Expo Push |
| `src/services/message-rules.ts`, `poll-rules.ts`, `message-page.ts`, `user-directory.ts`, `upload-check.ts` | Quy tắc thuần, có unit test |
| `src/redis.ts` | Client pub/sub cho adapter và client nghe kênh `collab:sync` |
| `src/rabbitmq.ts` | Phát sự kiện học tập (`MESSAGE_SENT`, `TASK_COMPLETED`…) và `PRESENCE_PING` |

## 2. Mô hình dữ liệu và quyền

- **Workspace** có 3 loại:
  - `COURSE_GROUP`: workspace chung của khóa học, do lms-api tự tạo khi tạo khóa, giảng viên là `OWNER`, thành viên đồng bộ theo ghi danh. Sinh viên không tự tạo loại này được.
  - `STUDY_POD` và các loại nhóm khác: sinh viên / giảng viên tự tạo, có thể gắn với bài tập.
  - Mỗi workspace có kênh chat mặc định, canvas bảng trắng, ghi chú dùng chung và mã phòng Jitsi riêng (`lms-xxxxxxx`).
- **Vai trò trong nhóm**: `OWNER`, `DEPUTY` (phó nhóm), `MEMBER`. Quản lý nhóm được khi là người tạo, giảng viên của khóa, `OWNER`, `DEPUTY` hoặc Admin hệ thống. Nhóm có thể bật duyệt thành viên (yêu cầu tham gia → chờ duyệt).
- **Nhóm con (subgroups)**: chia lớp thành các nhóm nhỏ theo số thành viên tối đa, tự sinh hoặc tạo tay, thành viên tự vào / rời.
- **Chat**: chat 1-1 và chat nhóm (`Direct_Conversations`). Nhóm chat có thể liên kết với một workspace để thành viên hai bên luôn khớp. Mỗi người có thể ghim, tắt tiếng, ẩn cuộc trò chuyện, xóa tin nhắn phía mình.
- **Tin nhắn**: loại `TEXT`, `IMAGE`, `FILE`, `AUDIO`, dài tối đa 4000 ký tự, liên kết tệp phải là `http(s)`, tên tệp tối đa 255 ký tự. Có ghim, thả cảm xúc, xóa cho mọi người, trả lời.
- **Thu hồi quyền tức thì**: khi một người bị xóa khỏi nhóm hoặc cuộc trò chuyện, mọi socket của họ bị đưa ra khỏi phòng ngay và cache quyền bị xóa.

## 3. Điểm đóng góp (Individual Contribution Score)

Mỗi hành động trong workspace cộng điểm cho người làm. Sau mỗi lần cộng, `contribution_percentage` của mọi thành viên được tính lại theo công thức `điểm của người đó / tổng điểm cả nhóm × 100`.

| Hành động | Điểm |
| --- | --- |
| Gửi tin nhắn trong kênh workspace | +1 |
| Lưu bảng trắng (snapshot) | +5 |
| Thêm liên kết vào ghi chú | +5 |
| Cập nhật link tài liệu chung của nhóm | +10 |
| Hoàn thành task Kanban (cộng cho người được giao) | +15 |

Xem qua `GET /api/workspaces/:id/contribution`. Giảng viên dùng số này để phát hiện thành viên không đóng góp (free-rider).

## 4. REST API

Mọi route đều yêu cầu JWT (`authenticateToken`). Qua Gateway, `/api/workspaces/*` và `/api/conversations/*` giữ nguyên đường dẫn, còn `/api/collab/*` được đổi thành `/api/*`.

### `/api/workspaces`
| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| GET / POST | `/` | Workspace của mình / tạo workspace |
| GET / PUT / DELETE | `/:id` | Chi tiết, sửa, xóa |
| PUT | `/:id/settings` | Cài đặt nhóm (duyệt thành viên…) |
| GET | `/:id/subgroups` | Danh sách nhóm con |
| POST | `/:id/subgroups/generate` | Tự chia nhóm con theo số thành viên tối đa |
| POST / DELETE | `/:id/subgroups` | Tạo nhóm con / xóa toàn bộ nhóm con |
| POST | `/:id/subgroups/:subgroupId/join`, `/leave` | Vào / rời nhóm con |
| GET | `/:id/channels/:channelId/messages`, `/pinned-messages` | Tin nhắn kênh (phân trang), tin ghim |
| GET | `/:id/media` | Ảnh / tệp đã gửi trong nhóm |
| POST | `/:id/members` | Thêm thành viên |
| POST | `/:id/join-requests` | Xin vào nhóm |
| GET | `/:id/members/pending` | Yêu cầu đang chờ duyệt |
| POST | `/:id/members/:targetUserId/approve`, `/reject` | Duyệt / từ chối |
| DELETE | `/:id/members/:targetUserId` | Xóa thành viên hoặc tự rời nhóm |
| PUT | `/:id/members/:targetUserId/role` | Đổi vai trò (`OWNER` / `DEPUTY` / `MEMBER`) |
| POST / PUT | `/:id/notes[/:noteId]` | Tạo / sửa ghi chú Live Docs |
| POST / DELETE | `/:id/notes/:noteId/links[/:linkId]` | Thêm / xóa liên kết trong ghi chú |
| PUT / DELETE | `/:id/tasks/:taskId` | Sửa / xóa task Kanban |
| GET / POST | `/:id/polls` | Bình chọn của nhóm |
| GET | `/:id/contribution` | Bảng điểm đóng góp |

### `/api/conversations`
| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| GET | `/` | Danh sách cuộc trò chuyện |
| GET | `/users/search` | Tìm người để nhắn |
| POST | `/` | Mở chat 1-1 |
| POST | `/group` | Tạo chat nhóm (có thể đồng bộ với workspace) |
| PUT / DELETE | `/:id` | Sửa tên, ảnh / xóa |
| POST | `/:id/members` | Thêm thành viên |
| GET | `/:id/members/pending` | Chờ duyệt |
| POST | `/:id/members/:targetUserId/approve`, `/reject` | Duyệt / từ chối |
| DELETE | `/:id/members/:targetUserId` | Xóa thành viên / rời nhóm |
| PUT | `/:id/members/:targetUserId/role` | Đổi vai trò |
| POST | `/:id/pin`, `/:id/mute`, `/:id/hide` | Ghim, tắt tiếng, ẩn (theo từng người) |
| GET | `/hidden/list` | Cuộc trò chuyện đã ẩn |
| GET | `/:id/messages` | Tin nhắn (phân trang) |
| POST | `/:id/messages/:msgId/pin`, `/react` | Ghim, thả cảm xúc |
| DELETE | `/:id/messages/:msgId` | Xóa tin nhắn |
| GET | `/:id/pinned-messages`, `/:id/media` | Tin ghim, tệp đã gửi |
| GET / POST | `/:id/polls` | Bình chọn trong cuộc trò chuyện |
| POST | `/polls/:pollId/vote` | Bỏ phiếu |

### Khác
| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| POST | `/api/upload` (qua Gateway: `/api/collab/upload`) | Tải tệp đính kèm lên Cloudinary, tối đa 50MB, kiểm tra loại tệp thật |
| POST / DELETE | `/api/push-tokens` (qua Gateway: `/api/collab/push-tokens`) | Đăng ký / gỡ Expo push token của thiết bị |
| GET | `/health` | Health check |

## 5. Socket.IO

Client kết nối tới `/socket.io` (qua Gateway), gửi JWT khi bắt tay. Mỗi socket tự vào phòng `user:<id>`. Transport: `websocket`, dự phòng `polling`. Ping 25 giây, timeout 60 giây.

### Phòng
| Phòng | Ai vào | Dùng cho |
| --- | --- | --- |
| `user:<id>` | Mọi socket của người đó | Thông báo cá nhân, task được giao, cuộc gọi đến |
| `workspace:<id>` | Thành viên workspace | Chat kênh, bảng trắng, Kanban, ghi chú, bình chọn |
| `conv:<id>` | Thành viên cuộc trò chuyện | Chat riêng / nhóm |
| `course:<id>:staff` | Giảng viên phụ trách và Admin | Số liệu dashboard analytics realtime |

### Sự kiện client gửi lên
| Sự kiện | Mô tả |
| --- | --- |
| `join_workspace`, `leave_workspace`, `join_conversation`, `leave_conversation` | Vào / rời phòng (kiểm tra quyền) |
| `send_message`, `pin_message`, `delete_message`, `delete_message_for_me`, `react_message` | Chat |
| `typing_start`, `typing_stop` | Đang gõ |
| `cast_vote` | Bỏ phiếu |
| `cursor_move`, `wb_draw_stroke`, `wb_object_change`, `wb_save_snapshot` | Bảng trắng cộng tác (con trỏ, nét vẽ, đối tượng, lưu) |
| `create_task`, `task_status_change`, `update_task`, `delete_task` | Kanban |
| `meeting_call_initiate` | Mời cả nhóm vào phòng họp Jitsi |
| `join_course_analytics`, `leave_course_analytics` | Giảng viên mở / đóng dashboard khóa |
| `learning:ping`, `learning:leave` | Trang học bài báo sinh viên đang học (60 giây một lần khi tab hiển thị và có thao tác) |

### Sự kiện server phát xuống (chính)
`new_message`, `message_deleted`, `message_reaction_updated`, `message_pinned_banner`, `user_typing_status`, `member_presence_update`, `member_added`, `member_removed`, `member_role_changed`, `conversation_created` / `updated` / `deleted` / `members_added` / `member_removed` / `member_role_changed` / `setting_updated`, `workspace_updated`, `workspace_deleted`, `workspace_settings_updated`, `subgroups_generated`, `subgroups_cleared`, `subgroup_membership_changed`, `note_created`, `note_updated`, `note_link_added`, `note_link_removed`, `task_created_sync`, `task_updated`, `task_moved_column`, `task_deleted`, `task_assigned_to_me`, `poll_created`, `poll_results_updated`, `remote_cursors`, `wb_stroke_broadcast`, `wb_object_updated`, `wb_snapshot_persisted`, `meeting_incoming_banner`, `notification:new`, cùng `workspace_error`, `conversation_error`, `error_event` khi thao tác bị từ chối.

## 6. Giao tiếp với service khác

| Kênh | Hướng | Nội dung |
| --- | --- | --- |
| Redis pub/sub `collab:sync` | lms-api, analytics-service, ai-service → collab | Tin `{ room, event, data }` được phát lại nguyên vào phòng Socket.IO tương ứng. Đây là cách các service không giữ socket đẩy được realtime (thông báo, `risk:updated`, số liệu dashboard) |
| `@socket.io/redis-adapter` | collab ↔ collab | Chạy nhiều instance mà sự kiện vẫn tới đủ client. Redis lỗi thì tự chạy chế độ 1 instance |
| RabbitMQ `learning.events` | collab → analytics-service | `MESSAGE_SENT`, `TASK_COMPLETED`, `WHITEBOARD_SAVED`, `POLL_VOTED`, `MEETING_JOINED`, `PRESENCE_PING` (tính Engagement Score) |
| Redis sorted set `presence:course:<id>` | collab | Sinh viên ping trong 2 phút gần nhất được coi là đang học. Redis lỗi thì giữ trong bộ nhớ |
| Expo Push API | collab → app mobile | Mỗi `notification:new` (của bất kỳ service nào) và tin nhắn mới được đẩy tới thiết bị đã đăng ký. Khóa Redis `push:sent:<id>` để chạy nhiều instance vẫn chỉ đẩy một lần. Chi tiết: [`../PUSH_NOTIFICATIONS.md`](../PUSH_NOTIFICATIONS.md) |

## 7. Biến môi trường

| Biến | Bắt buộc | Mặc định / ghi chú |
| --- | --- | --- |
| `DATABASE_URL` | có | PostgreSQL dùng chung |
| `JWT_SECRET` | có | Giống lms-api, dùng xác thực REST và socket |
| `COLLAB_PORT` / `PORT` | không | `5002` |
| `REDIS_URL` | nên có | `redis://localhost:6379`. Phải là cùng Redis mà lms-api dùng cho `COLLAB_SYNC_REDIS_URL`. Trên Railway thêm `?family=0` |
| `RABBITMQ_URL` | nên có | Phát sự kiện học tập |
| `CORS_ORIGINS` | không | Cùng quy tắc với Gateway, áp dụng cho cả REST và Socket.IO |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` | có nếu gửi tệp | Tệp đính kèm chat |
| `PUSH_NOTIFICATIONS` | không | `off` để tắt push |
| `EXPO_ACCESS_TOKEN` | không | Cần khi bật "Enhanced push security" trên Expo |
| `QUERY_STATS` | không | `1` để bật `/__debug/query-count` |

## 8. Chạy, kiểm thử, triển khai

```powershell
npm run dev:collab           # tsx watch, cổng 5002
npm run build:collab
npm run start:collab
npm test --workspace=services/collab-service
```

- Unit test: quyền truy cập, phân trang tin nhắn, danh bạ người dùng, quy tắc bình chọn và tin nhắn, thu hồi quyền phòng, push, middleware bảo mật.
- Railway: Root Directory `/`, build `npm run build:collab`, start `npm run start:collab`, không cần public domain vì WebSocket đi qua Gateway.
