# Kế Hoạch Thiết Kế & Triển Khai Hệ Thống Không Gian Cộng Tác Học Tập Toàn Diện
## AI-Driven Collaborative Study Workspace & Realtime Communication Service

> **Đề tài Khóa Luận**: *AI-Driven Adaptive Learning Platform with Learning Analytics and Collaborative Workspace*  
> **Nhóm thực hiện**: Lê Minh Tuấn & Lê Huỳnh Công Tiếp  
> **Giai đoạn**: Tuần 07 (Hệ thống Realtime, Collab Service, Socket.IO, Redis & Collaborative Workspace)  
> **Nhánh Git**: `collab-services`  
> **⚠️ QUY ƯỚC QUAN TRỌNG VỀ AI**: Theo đúng kế hoạch tiến độ 15 tuần (`mucluctuan.txt`), phân hệ AI Service (FastAPI, LangChain, Qdrant, RAG, ML Model) sẽ được phát triển chính thức tại **Tuần 10 - Tuần 12**. Vì vậy, trong phạm vi Tuần 7 này, **mọi thành phần AI xuất hiện trong Collaborative Workspace (như widget @AI Tutor, nút tóm tắt nhóm, gợi ý task) CHỈ LÀ GIAO DIỆN DEMO / MOCKUP MÔ PHỎNG** để hoàn thiện trải nghiệm thị giác (UI/UX), **KHÔNG gọi backend AI thực tế**. Trọng tâm cốt lõi 100% của tuần này là **Hệ thống Realtime thật: Socket.IO, Redis, PostgreSQL, Bảng trắng tương tác Whiteboard, Soạn thảo trực tiếp Live Docs, Bảng Kanban, Chat Messenger và Jitsi Meet**.

---

## 1. Tầm Nhìn & Định Vị Phân Hệ Collaborative Workspace

Trong một nền tảng **LMS Thích ứng Thông minh (Smart Adaptive LMS)**, việc học tập không chỉ diễn ra đơn độc giữa cá nhân sinh viên và bài giảng số. Học tập mang tính xã hội và tương tác nhóm (Social & Collaborative Learning) đóng vai trò then chốt trong việc duy trì động lực, giảm tỷ lệ bỏ học (*Dropout Risk*), và cải thiện kết quả học tập (*Performance*).

Trước đây, phân hệ giao tiếp thường bị thu hẹp thành một ứng dụng chat thông thường (giống Messenger / Zalo). Tuy nhiên, để đáp ứng chuẩn mực một **Đề tài Khóa luận Tốt nghiệp Xuất sắc**, phân hệ này được nâng cấp toàn diện thành **Hệ sinh thái Không gian Học tập Cộng tác (AI-Powered Collaborative Study Workspace)** tích hợp chặt chẽ với:
1. **LMS Academic Context**: Gắn liền trực tiếp với Khóa học (`Courses`), Bài học (`Lessons`), và Bài tập nhóm (`Assignments / Projects`).
2. **Interactive Multi-Modal Collaboration**: Không chỉ có văn bản và tệp tin, mà sinh viên còn cùng nhau vẽ sơ đồ tư duy / giải thuật toán trên **Bảng trắng tương tác (Realtime Whiteboard)**, cùng viết báo cáo trên **Tài liệu trực tiếp (Collaborative Live Docs)**, phân chia tiến độ trên **Bảng Kanban (Task Board)**, và họp nhóm trực tiếp qua **Jitsi Meet**.
3. **AI Academic Co-pilot**: Trợ lý AI đồng hành trong phòng học nhóm, có khả năng tóm tắt biên bản họp, giải đáp thắc mắc chuyên sâu bằng RAG tài liệu khóa học, và gợi ý phân công công việc.
4. **Learning Analytics & Free-Rider Mitigation**: Thu thập toàn bộ sự kiện cộng tác (xAPI events) đưa vào pipeline phân tích, tính toán **Chỉ số Đóng góp Cá nhân (Individual Contribution Score)** nhằm giải quyết triệt để vấn nạn "người làm kẻ hưởng" trong bài tập nhóm.

---

## 2. Kiến Trúc Tổng Thể & Phân Tách Luồng Dữ Liệu (Data Flow Segregation)

```mermaid
flowchart TB
    subgraph ClientLayer ["1. Lớp Client (apps/web - Next.js & React Native)"]
        FCB["Floating Chat Bubble\n(Trợ lý chat nổi toàn trang)"]
        DWS["Dedicated Collaborative Workspace\n(/workspaces/:id - Toàn màn hình)"]
        MPG["Trang Tin Nhắn Tập Trung\n(/messages)"]
        WB["Interactive Whiteboard\n(HTML5 Canvas / Vector Sync)"]
        DOC["Collaborative Live Doc\n(Multi-cursor RichText)"]
        KB["Kanban Task Board"]
        JITSI["Jitsi Meet Video Conference"]
    end

    subgraph CollabGateway ["2. Dịch vụ Collab Service (services/collab-service - Node.js/Express + Socket.IO)"]
        SIO["Socket.IO Server Cluster\n(Port 5002)"]
        AUTH["JWT Handshake & RBAC Guard\n(Verify User & Enrollment)"]
        ROOMS["Room Manager\n- room:user_{id}\n- room:workspace_{id}\n- room:course_{id}"]
        ADAPTER["@socket.io/redis-adapter\n(Horizontal Scaling Support)"]
        
        SIO --> AUTH
        AUTH --> ROOMS
        ROOMS --> ADAPTER
    end

    subgraph DataSeparation ["3. Phân Cấp & Tối Ưu Lưu Trữ Dữ Liệu"]
        subgraph EphemeralTier ["Tần Số Cực Cao (Transient / In-Memory)"]
            REDIS_MEM[("Redis In-Memory State\n- Live Cursors\n- Whiteboard Stroke Stream\n- Typing Indicators\n- Active Presence")]
        end

        subgraph DebounceBuffer ["Đệm Lưu Trữ (Debounce & Batch Buffer)"]
            BUFF["Buffer Worker (3-5s Idle Timeout)\n- Gộp Stroke thành Canvas Snapshot\n- Gộp Text Delta thành Document Version"]
        end

        subgraph PersistentTier ["Dữ Liệu Vĩnh Viễn (Durable Storage)"]
            PG[("PostgreSQL via Prisma\n- Workspaces & Members\n- Messages & Polls\n- Document Snapshots\n- Kanban Tasks")]
            RABBIT[("RabbitMQ Exchange\n(amq.topic: learning.events)")]
            CLD[("File & Media Storage\n(Cloudinary / Local S3)")]
        end
    end

    subgraph IntelligenceTier ["4. Phân Hệ Trí Tuệ Nhân Tạo & Phân Tích"]
        AI_SVC["AI Service (FastAPI + LangChain + Qdrant)\n- Group Discussion Summarizer\n- RAG Course Knowledge Base"]
        LA_SVC["Learning Analytics Service\n- Contribution Score Calculator\n- Free-rider Detection & Risk Alert"]
    end

    %% Client Connections
    FCB <-->|WebSocket| SIO
    DWS <-->|WebSocket| SIO
    MPG <-->|WebSocket| SIO
    DWS -.-> WB & DOC & KB & JITSI

    %% Backend Routing
    SIO <-->|Transient Live Data| REDIS_MEM
    SIO -->|Debounce Snapshots| BUFF
    BUFF --> PG
    SIO -->|Durable Events: Chat/Task/Poll| PG
    SIO -->|Publish Event| RABBIT
    SIO -->|Upload Attachments| CLD

    %% Async & AI
    RABBIT --> LA_SVC
    SIO <-->|REST / gRPC| AI_SVC
```

### Chiến lược Phân Tách Dữ Liệu Đảm Bảo Performance:
- **Tầng Transient (Độ trễ < 20ms - Không ghi Database)**:
  - Tọa độ con trỏ chuột của các bạn trong nhóm khi cùng xem tài liệu (`cursor_move`).
  - Nét vẽ tự do (Pen stroke, Brush coordinate) khi đang kéo chuột trên Whiteboard (`wb_draw_stroke`).
  - Trạng thái người dùng đang gõ phím (`typing_start`, `typing_stop`).
  - Các sự kiện này được broadcast trực tiếp qua Socket.IO Room và lưu trữ tạm trong Redis với TTL 60 giây. **Không tạo bản ghi trong PostgreSQL**, giúp giảm hơn 95% áp lực I/O Database.
- **Tầng Debounce / Snapshot Buffer (Ghi nhận định kỳ 3-5 giây)**:
  - Khi nhóm vẽ bảng trắng hoặc cùng sửa văn bản, backend áp dụng thuật toán gom cụm (Throttling / Debounce): Chỉ khi người dùng dừng tương tác 3 giây hoặc định kỳ 10 giây một lần, hệ thống mới nén toàn bộ đối tượng Canvas / Tài liệu thành một bản snapshot và lưu vào PostgreSQL.
- **Tầng Durable (Lưu trữ quan hệ đảm bảo ACID)**:
  - Tin nhắn phòng chat, bài viết ghim, danh sách công việc Kanban, dữ liệu bình chọn (Polls), file đính kèm.
- **Tầng Asynchronous Event Streaming**:
  - Mỗi khi thành viên có hành động cộng tác (gửi tin nhắn, hoàn thành task, phát biểu trong phòng họp, sửa tài liệu), Collab Service đẩy một message xAPI vào **RabbitMQ** (`exchange: learning.events`, `routing_key: activity.workspace`) để phân hệ **Learning Analytics Service** tổng hợp chỉ số đóng góp của từng sinh viên mà không làm chậm socket realtime.

---

## 3. Thiết Kế Cơ Sở Dữ Liệu Chi Tiết (Prisma Schema)

Hệ thống nâng cấp và bổ sung các bảng dữ liệu trong `packages/database/prisma/schema.prisma` để hỗ trợ trọn vẹn cả **Học tập Nhóm (Workspaces)** lẫn **Nhắn tin Trực tiếp (Direct Messaging)**:

```mermaid
erDiagram
    Courses ||--o{ Workspaces : organizes
    Assignments ||--o{ Workspaces : targets
    Users ||--o{ Workspace_Members : joins
    Workspaces ||--o{ Workspace_Members : contains
    Workspaces ||--o{ Workspace_Channels : divides
    Workspace_Channels ||--o{ Messages : contains
    Workspaces ||--o{ Workspace_Canvas : maintains
    Workspaces ||--o{ Shared_Notes : writes
    Workspaces ||--o{ Workspace_Tasks : manages
    Users ||--o{ Workspace_Tasks : assigned
    Workspaces ||--o{ Polls : conducts
    Polls ||--o{ Poll_Options : includes
    Poll_Options ||--o{ Poll_Votes : receives
    Users ||--o{ Direct_Conversations : participates
```

### Đặc tả Chi Tiết Các Entity Chính:

#### 1. Entity `Workspaces` (Không Gian Học Tập Nhóm)
- `id`: UUID (Primary Key)
- `course_id`: String (Khóa ngoại trỏ đến `Courses` - Nhóm thuộc khóa học nào)
- `assignment_id`: String? (Khóa ngoại trỏ đến `Assignments` nếu đây là nhóm làm đồ án/bài tập cụ thể)
- `name`: String (Tên nhóm học tập, VD: *"Nhóm 04 - Đồ án Xây dựng Website LMS"*)
- `description`: String? (Mục tiêu học tập của nhóm)
- `avatar_url`: String? (Ảnh đại diện nhóm)
- `workspace_type`: Enum `COURSE_GROUP` (Nhóm môn học) | `ASSIGNMENT_TEAM` (Nhóm đồ án) | `STUDY_POD` (Nhóm tự học tự do)
- `created_by`: String (ID sinh viên tạo nhóm hoặc Giảng viên tạo)
- `is_archived`: Boolean (Đã hoàn thành và đóng lưu trữ)
- `jitsi_room_code`: String (Mã phòng họp Jitsi độc bản gắn liền với Workspace)
- `created_at`, `updated_at`: DateTime

#### 2. Entity `Workspace_Members` (Thành Viên & Đo Lường Đóng Góp)
- `id`: UUID
- `workspace_id`: String
- `user_id`: String
- `role`: Enum `OWNER` (Nhóm trưởng) | `DEPUTY` (Nhóm phó) | `MEMBER` (Thành viên) | `MENTOR` (Giảng viên / Trợ giảng giám sát)
- `nickname`: String? (Biệt danh trong nhóm)
- `contribution_points`: Float (Điểm tổng hợp tương tác: tin nhắn, số task xong, đóng góp tài liệu)
- `contribution_percentage`: Float (Tỷ lệ % đóng góp trong toàn bộ đồ án nhóm)
- `joined_at`: DateTime
- `last_active_at`: DateTime

#### 3. Entity `Workspace_Channels` & `Messages` (Kênh Thảo Luận & Tin Nhắn)
- `Workspace_Channels`:
  - `id`: UUID
  - `workspace_id`: String
  - `name`: String (VD: *"chung"*, *"trao-doi-bai-tap"*, *"tai-lieu-tham-khao"*)
  - `type`: Enum `TEXT` | `ANNOUNCEMENT` (Chỉ nhóm trưởng/giảng viên gửi bài) | `VOICE_ROOM`
- `Messages`:
  - `id`: UUID
  - `channel_id`: String? (Nếu là tin nhắn trong kênh Workspace)
  - `conversation_id`: String? (Nếu là tin nhắn trong Chat 1-1 / Direct Chat)
  - `sender_id`: String (ID người gửi)
  - `content`: String (Nội dung văn bản, hỗ trợ Markdown và Mention `@AI_Tutor`, `@username`)
  - `type`: Enum `TEXT` | `IMAGE` | `FILE` | `AUDIO` (Voice Note) | `SYSTEM` | `POLL` | `AI_RESPONSE`
  - `file_url`, `file_name`, `file_size`, `mime_type`: Thông tin tệp tin đính kèm
  - `reply_to_id`: UUID? (Hỗ trợ luồng thảo luận - Threads / Quote)
  - `is_pinned`: Boolean (Ghim thông báo lên banner)
  - `reactions`: Json? (Danh sách emoji thả cảm xúc: `{"👍": ["user_1", "user_2"], "❤️": ["user_3"]}`)
  - `is_deleted`: Boolean (Thu hồi tin nhắn)
  - `created_at`, `updated_at`: DateTime

#### 4. Entity `Workspace_Canvas` (Bảng Trắng Tương Tác - Interactive Whiteboard)
- `id`: UUID
- `workspace_id`: String (Unique)
- `title`: String (VD: *"Sơ đồ Kiến trúc & Luồng Dữ liệu"*)
- `canvas_data`: Json (Lưu toàn bộ vector nodes, paths, sticky notes, mindmap tree ở dạng JSON tối ưu)
- `thumbnail_url`: String? (Ảnh chụp preview bảng trắng)
- `last_modified_by`: String (ID người chỉnh sửa cuối)
- `updated_at`: DateTime

#### 5. Entity `Shared_Notes` (Tài Liệu & Ghi Chú Cộng Tác Trực Tiếp)
- `id`: UUID
- `workspace_id`: String
- `title`: String (VD: *"Biên bản họp nhóm Tuần 7"*, *"Dự thảo Báo cáo Đồ án"*)
- `content_html`: String (HTML phục vụ hiển thị)
- `content_state`: Json (Dữ liệu delta / JSON block phục vụ cộng tác multi-cursor)
- `last_edited_by`: String
- `is_locked`: Boolean (Khóa chỉnh sửa khi chuẩn bị nộp bài)
- `exported_to_assignment_id`: String? (Ghi nhận tài liệu này đã được nộp cho bài tập nào)
- `created_at`, `updated_at`: DateTime

#### 6. Entity `Workspace_Tasks` (Bảng Phân Công Nhiệm Vụ - Kanban Board)
- `id`: UUID
- `workspace_id`: String
- `title`: String (Tên đầu việc: *"Thiết kế ERD PostgreSQL"*, *"Viết API Đăng nhập"*)
- `description`: String? (Mô tả chi tiết yêu cầu)
- `status`: Enum `TODO` | `IN_PROGRESS` | `REVIEW` | `DONE`
- `priority`: Enum `LOW` | `MEDIUM` | `HIGH` | `URGENT`
- `assignee_id`: String? (Thành viên được giao phụ trách)
- `due_date`: DateTime? (Hạn chót hoàn thành)
- `attachments`: Json? (Link tài liệu tham khảo)
- `order_index`: Int (Vị trí sắp xếp trong cột Kanban)
- `completed_at`: DateTime?
- `created_at`, `updated_at`: DateTime

#### 7. Entity `Polls` & `Poll_Options` & `Poll_Votes` (Bình Chọn Lấy Ý Kiến Nhóm)
- `Polls`: `id`, `workspace_id`, `question`, `created_by`, `is_anonymous`, `is_multiple_choice`, `expires_at`, `is_closed`
- `Poll_Options`: `id`, `poll_id`, `option_text`, `vote_count`
- `Poll_Votes`: `id`, `option_id`, `user_id`, `voted_at`

---

## 4. Đặc Tả Socket.IO Events & Giao Thức Realtime

Hệ thống sử dụng namespace chính `/collab` với cổng mặc định `5002` (kèm fallback HTTP Long Polling khi mạng trường học bị chặn WebSocket).

### A. Authentication & Handshake:
- Client truyền JWT qua `io({ auth: { token: "<ACCESS_TOKEN>" } })`.
- Server giải mã JWT, đối chiếu quyền:
  - Nếu hợp lệ: Socket tự động join các room:
    1. `user:{userId}` (Nhận thông báo cá nhân, lời mời vào nhóm, tin nhắn 1-1)
    2. Các phòng `course:{courseId}` mà người dùng đã ghi danh.
- Khi người dùng truy cập một Workspace cụ thể:
  - Client phát `join_workspace` với payload `{ workspaceId }`.
  - Server kiểm tra quan hệ trong `Workspace_Members`:
    - Nếu là thành viên hoặc Giảng viên phụ trách khóa học -> Cho phép join room `workspace:{workspaceId}`.
    - Phát thông báo `member_presence_update` tới toàn bộ người đang có mặt.

### B. Bảng Danh Mục Sự Kiện Realtime Đầy Đủ:

| Phân Vùng | Tên Event (Client -> Server) | Tên Event (Server -> Client) | Mô Tả & Tối Ưu Hiệu Năng |
| :--- | :--- | :--- | :--- |
| **Phòng Chat** | `send_message` | `new_message` | Gửi nhận tin nhắn tức thì < 30ms, cập nhật unread badge |
| **Phòng Chat** | `typing_start` / `typing_stop` | `user_typing_status` | Hiển thị avatar mini và tên người đang soạn thảo |
| **Phòng Chat** | `pin_message` | `message_pinned_banner` | Cập nhật banner thông báo quan trọng trên đầu nhóm |
| **Phòng Chat** | `react_message` | `message_reaction_updated` | Thả cảm xúc emoji realtime (Like, Tim, Cười, ...) |
| **Con Trỏ** | `cursor_move` | `remote_cursors` | Throttled 50ms, truyền tọa độ `{ x, y, userId, color }` để thấy chuột bạn bè |
| **Bảng Trắng** | `wb_draw_stroke` | `wb_stroke_broadcast` | Truyền nét vẽ tự do dạng tọa độ vector nén, không ghi DB |
| **Bảng Trắng** | `wb_object_change` | `wb_object_updated` | Di chuyển hình khối, tạo sticky note, vẽ hình mũi tên |
| **Bảng Trắng** | `wb_save_snapshot` | `wb_snapshot_persisted` | Lưu trạng thái bảng trắng vĩnh viễn (Debounced) |
| **Tài Liệu Sống** | `doc_delta_update` | `doc_remote_delta` | Đồng bộ nội dung sửa đổi văn bản theo thời gian thực |
| **Tài Liệu Sống** | `doc_selection_change` | `doc_remote_selection` | Hiển thị vị trí con trỏ văn bản của người khác trong tài liệu |
| **Kanban Board** | `task_status_change` | `task_moved_column` | Kéo thả thẻ việc (To-do -> In-Progress -> Done) nảy ngay lập tức |
| **Kanban Board** | `create_task` | `task_created_sync` | Thêm việc mới, tự động thông báo cho người được giao |
| **Jitsi Meet** | `meeting_call_initiate` | `meeting_incoming_banner` | Hiển thị banner *"Cuộc họp nhóm đang diễn ra - Bấm để tham gia"* |
| **AI Co-pilot** | `ai_ask_copilot` | `ai_copilot_stream` | Streaming câu trả lời từ AI Tutor trực tiếp vào phòng nhóm |
| **Bình Chọn** | `cast_vote` | `poll_results_updated` | Cập nhật thanh % bình chọn thời gian thực |

---

## 5. Đặc Tả Nghiệp Vụ Học Thuật & Tính Năng Chuyên Sâu (Academic Logic)

### 5.1. Mô Hình Tạo & Quản Trị Nhóm Học Tập (Group Lifecycle)
1. **Phân nhóm theo bài tập lớn (Assignment-driven Groups)**:
   - Khi Giảng viên tạo một Bài tập lớn (Assignment) dạng nhóm:
     - Giảng viên có thể chọn: *"Cho phép sinh viên tự lập nhóm (Tối đa N người)"* hoặc *"Hệ thống tự động chia nhóm ngẫu nhiên / cân bằng học lực (dựa theo điểm trung bình môn trước)"*.
     - Hệ thống tự động khởi tạo các `Workspaces` tương ứng gắn với `assignment_id`.
   - Giảng viên có quyền `MENTOR`: Có thể vào bất kỳ Workspace nào xem lịch sử thảo luận, bảng trắng, tiến độ Kanban để kịp thời tháo gỡ khó khăn cho sinh viên.
2. **Nhóm tự học tự do (Self-directed Study Pods)**:
   - Sinh viên có thể tự bấm nút *"Tạo Nhóm Tự Học"*, đặt tên, thêm mô tả môn học và mời bạn bè trong cùng khóa học qua MSSV hoặc Email.

### 5.2. Chức Năng Bảng Trắng Tương Tác (Realtime Interactive Whiteboard)
- **Công cụ đồ họa**:
  - Bút vẽ tự do (Pen/Pencil) với độ dày và màu sắc tùy biến.
  - Hình học cơ bản: Hình chữ nhật, hình tròn, đường thẳng, mũi tên luồng dữ liệu (Flowchart arrows).
  - Giấy ghi chú (Sticky Notes) nhiều màu sắc: Hỗ trợ brainstorming ý tưởng nhóm.
  - Hộp văn bản (Text box) và chèn ảnh minh họa.
- **Cơ chế chống nghẽn (Anti-lag Canvas Engine)**:
  - Canvas được dựng trên công nghệ HTML5 Canvas với cấu trúc dữ liệu phẳng (Flat JSON Object Tree).
  - Khi một sinh viên đang vẽ nét bút kéo dài, socket chỉ gửi chuỗi delta points `{ dx, dy }` với tần suất tối đa 20 gói tin/giây (50ms Throttling).
  - Khi thả chuột (`mouseup`), đối tượng hoàn thiện được gán UUID duy nhất và cập nhật vào cây đối tượng chung của phòng.

### 5.3. Tài Liệu Cộng Tác & Nộp Bài Tập Nhóm Trực Tiếp
- Cung cấp trình soạn thảo Markdown / Rich-Text hỗ trợ: Tiêu đề, danh sách việc cần làm (`[ ] Checklist`), khối trích dẫn, khối mã nguồn có tô màu cú pháp (Code Syntax Highlighting) và công thức toán học LaTeX (`KaTeX`).
- **Nút "Nộp Bài Vào Assignment"**:
  - Nhóm trưởng có quyền bấm nút **"Hoàn thiện & Nộp bài tập lớn"**:
    - Hệ thống sẽ tự động đóng gói Tài liệu báo cáo thành file PDF / Markdown chuẩn, chụp lại ảnh Thumbnail của Bảng trắng Whiteboard, và tự động tạo bản ghi nộp bài vào bảng `Assignment_Submissions` của môn học cho tất cả thành viên trong nhóm!
    - Giúp quy trình học tập khép kín hoàn hảo: Thảo luận -> Lên ý tưởng -> Viết báo cáo -> Nộp bài ngay tại một nơi duy nhất.

### 5.4. Trợ Lý AI Co-Pilot Trong Phòng Nhóm Học Tập (UI Mockup / Mô Phỏng Phản Hồi)
> ⚠️ **Lưu ý tiến độ**: Tuần 7 chỉ hoàn thiện **Giao diện Demo / Mẫu phản hồi mô phỏng (Simulated Responses)** cho AI Co-pilot trên Frontend (đáp ứng đúng wireframe và trải nghiệm người dùng). Việc kết nối mô hình LLM, RAG và Vector DB thực tế sẽ được thực hiện khi phát triển AI Service ở Tuần 10-12 theo đúng `mucluctuan.txt`.

- Trong khung chat của Workspace, thành viên có thể gõ `@AI Tutor <câu hỏi>`:
  - **Tóm tắt cuộc thảo luận (Meeting Summary Demo)**: Bấm nút "Tóm tắt cuộc họp", giao diện hiển thị hộp thoại demo tóm tắt các quyết định và đầu việc cần làm (action items) từ lịch sử thảo luận.
  - **Hỏi đáp kiến thức theo tài liệu môn học (RAG Academic Support Demo)**: Gõ `@AI Tutor`, giao diện trả về câu trả lời mẫu có trích dẫn tài liệu giáo trình để minh họa luồng UX.
  - **Đề xuất phân rã công việc (Task Decomposition Demo)**: Nút "Gợi ý phân công việc", AI mô phỏng tạo nhanh 3-4 thẻ việc mẫu vào cột To-do của bảng Kanban.

### 5.5. Thuật Toán Đo Lường Đóng Góp & Giải Quyết "Free-Rider" (Contribution Analytics)
- Mỗi hoạt động trong Workspace đều được chấm điểm trọng số:
  - Gửi tin nhắn thảo luận hữu ích (> 10 ký tự): +1 điểm (tối đa giới hạn chống spam).
  - Hoàn thành một thẻ việc Kanban đúng hạn: +15 điểm.
  - Soạn thảo tài liệu / bổ sung nội dung báo cáo: +10 điểm.
  - Vẽ và đóng góp vào bảng trắng sơ đồ tư duy: +5 điểm.
  - Tham gia cuộc họp Jitsi Meet (> 15 phút): +10 điểm.
- Công thức tính **Tỷ lệ Đóng góp Cá nhân (Contribution Ratio - $C_i$)**:
  $$C_i = \frac{Score_i}{\sum_{k=1}^{n} Score_k} \times 100\%$$
- **Ứng dụng thực tiễn**:
  - Trên giao diện của Giảng viên, hệ thống hiển thị biểu đồ tròn (Pie Chart) đóng góp của từng sinh viên trong đồ án nhóm.
  - Nếu một thành viên có $C_i < 10\%$ trong một nhóm 4 người, hệ thống AI Learning Analytics tự động phát cảnh báo: *"Sinh viên [Tên] có nguy cơ ỷ lại (Free-riding risk) trong đồ án môn học"*. Giảng viên có thể can thiệp sớm hoặc điều chỉnh thang điểm bài tập nhóm công bằng nhất.

---

## 6. Thiết Kế Giao Diện Người Dùng (UI/UX)

Hệ thống được thiết kế theo 3 cấp độ giao diện bổ trợ lẫn nhau một cách mạch lạc:

### Cấp độ 1: Bong Bóng Chat Nổi Toàn Trang (Floating Chat Bubble)
- **Vị trí**: Cố định ở góc dưới cùng bên phải màn hình trên toàn bộ hệ thống (`apps/web/app/layout.tsx`), không che khuất nội dung học tập.
- **Trạng thái thu gọn**: Nút tròn màu gradient Indigo/Violet sang trọng, có badge số tin nhắn chưa đọc màu đỏ nhấp nháy khi có tin mới.
- **Trạng thái mở rộng (Mini Popover - 400px x 560px)**:
  - Cho phép chuyển đổi nhanh 2 tab: **Chat Cá Nhân (Direct)** và **Nhóm Học Tập (Workspaces)**.
  - Có thể nhắn tin, gửi ảnh, gửi ghi âm nhanh mà không cần rời khỏi trang đang đọc bài giảng hay đang xem video.
  - Có nút *"Mở rộng không gian làm việc"* chuyển thẳng tới trang Workspace toàn màn hình.

### Cấp độ 2: Không Gian Cộng Tác Chuyên Sâu Toàn Màn Hình (`/workspaces/[id]`)
Thiết kế tối ưu theo phong cách hiện đại (kết hợp những ưu điểm xuất sắc của Notion, Miro và Slack):

```
+---------------------------------------------------------------------------------------------------------+
| [Logo] AI Adaptive LMS  |  Môn: Kiến Trúc Phần Mềm  >  Nhóm 04: Đồ Án Cuối Kỳ         [Họp Jitsi 📞] [Rời] |
+-----------------------+-------------------------------------------------------------+-------------------+
| DANH MỤC              |  [ 💬 Thảo Luận ]  [ 🎨 Bảng Trắng ]  [ 📝 Ghi Chú ]  [ 📋 Kanban ]  | AI CO-PILOT &     |
| - Kênh:               +-------------------------------------------------------------+ ĐÓNG GÓP THÀNH VIÊN|
|   # chung             |                                                             |                   |
|   # chia-se-tai-lieu  |  (Nội dung hiển thị tương ứng theo Tab đang chọn)           | 🤖 AI Tutor:      |
|   # code-review       |                                                             | "Chào nhóm, tôi đã|
|                       |  - Nếu chọn Bảng trắng: Hiện Canvas tương tác               | tóm tắt 3 đầu việc|
| - Thành viên (4):     |  - Nếu chọn Ghi chú: Hiện RichText Editor soạn thảo         | cần làm tuần này."|
|   👑 Tuấn (Leader)    |  - Nếu chọn Kanban: Hiện các cột To-do / In-Progress / Done |                   |
|   🛡️ Tiếp             |  - Nếu chọn Thảo luận: Hiện khung chat, media, threads      | 📊 Đóng góp:      |
|   🟢 Nam (Online)     |                                                             | - Tuấn: 38%       |
|   ⚪ Hương (Offline)   |                                                             | - Tiếp: 35%       |
|                       |                                                             | - Nam: 20%        |
| [⚙️ Cài đặt nhóm]     | [ Thanh công cụ / Thanh nhập tin nhắn ]                     | - Hương: 7% ⚠️    |
+-----------------------+-------------------------------------------------------------+-------------------+
```

### Cấp độ 3: Trang Tin Nhắn Tập Trung (`/messages`)
- Bố cục 3 cột chuẩn Messenger / Zalo chuyên nghiệp:
  - **Cột trái**: Hộp thư đến, danh mục cuộc trò chuyện ghim, thanh tìm kiếm thông minh (tìm theo Tên, Email, MSSV, Mã giảng viên), bộ lọc (Chưa đọc, Nhóm, 1-1).
  - **Cột giữa**: Khung hội thoại trung tâm, banner tin nhắn ghim, danh sách tin nhắn kèm bong bóng vai trò (Giảng viên, Trưởng nhóm), trình phát ghi âm giọng nói (Voice Player), thanh soạn thảo đầy đủ tiện ích.
  - **Cột phải**: Drawer thông tin cuộc trò chuyện, danh sách thành viên, quản lý quyền hạn (Trưởng nhóm, Nhóm phó, Duyệt thành viên mới), kho lưu trữ Media tập trung (Ảnh/Video, Tệp tài liệu, Liên kết web).

---

## 7. Phân Kỳ Công Việc Chi Tiết (Khớp Nối Tuần 7 - Tuần 8)

Triển khai theo phương pháp Agile/Scrum, phân chia rõ ràng giữa 2 thành viên:

### Giai đoạn 1: Database Schema & Socket.IO Core Gateway (Tuần 7.1)
- [ ] **Database**: Cập nhật `schema.prisma` với các bảng: `Workspaces`, `Workspace_Members`, `Workspace_Channels`, `Messages`, `Workspace_Canvas`, `Shared_Notes`, `Workspace_Tasks`, `Polls`, `Poll_Options`, `Poll_Votes`.
- [ ] Chạy lệnh `npm run db:push` và sinh Prisma Client `npm run db:generate`.
- [ ] **Collab Service**: Khởi tạo thư mục `services/collab-service` (Node.js, Express, Socket.IO, TypeScript).
- [ ] Cài đặt `@socket.io/redis-adapter` và cấu hình Redis kết nối mượt mà.
- [ ] Triển khai middleware xác thực JWT Handshake và phân quyền RBAC cho Socket.
- [ ] Xây dựng các REST API phụ trợ trong `collab-service`: Upload file/ảnh/voice, lấy lịch sử tin nhắn phân trang cuộn ngược (cursor-based pagination), quản lý thành viên nhóm.

### Giai đoạn 2: Trải Nghiệm Giao Tiếp Nền Tảng (Chat & Floating Bubble) (Tuần 7.2)
- [ ] Cài đặt `socket.io-client` vào `apps/web`.
- [ ] Xây dựng Custom Hook `useSocketChat`: Quản lý kết nối, tự động reconnect, xử lý sự kiện ngắt mạng, phát âm thanh thông báo.
- [ ] Xây dựng Component `FloatingChatBubble` (Bong bóng nổi góc phải màn hình) tích hợp toàn cục vào layout chính.
- [ ] Xây dựng trang Tin nhắn tập trung `/messages` (3 cột chuẩn Messenger/Zalo).
- [ ] Tích hợp ghi âm giọng nói trực tiếp qua `MediaRecorder API` và audio player nghe lại trực tiếp trên chat.
- [ ] Hoàn thiện tính năng Ghim tin nhắn, thả cảm xúc emoji và tìm kiếm sinh viên/giảng viên theo MSSV.

### Giai đoạn 3: Không Gian Cộng Tác Học Tập Toàn Diện (`/workspaces/:id`) (Tuần 7.3 - Tuần 8.1)
- [ ] Xây dựng trang Dedicated Collaborative Workspace `/workspaces/[id]`.
- [ ] **Module 1: Realtime Whiteboard**: Xây dựng Canvas bảng trắng tương tác, hỗ trợ vẽ nét, hình học, sticky notes, đồng bộ nét vẽ realtime qua Socket.IO và debounce lưu vào DB.
- [ ] **Module 2: Collaborative Live Docs**: Tích hợp trình soạn thảo ghi chú chung, hiển thị con trỏ nhiều người gõ đồng thời, nút nộp bài trực tiếp vào LMS Assignment.
- [ ] **Module 3: Kanban Task Board**: Bảng kéo thả nhiệm vụ phân công bài tập nhóm, đồng bộ tức thì trạng thái công việc.
- [ ] **Module 4: Tích hợp Jitsi Meet**: Nút bắt đầu cuộc gọi video nhóm với phòng riêng bảo mật, hỗ trợ chia sẻ màn hình làm bài tập.

### Giai đoạn 4: AI Co-Pilot Demo UI Mockup, Đo Lường Đóng Góp & Kiểm Thử Hiệu Năng
- [ ] Xây dựng giao diện mô phỏng (UI Mockup) cho `@AI Tutor` trong phòng nhóm: Trả lời mẫu, mô phỏng tóm tắt cuộc họp và gợi ý phân rã việc Kanban (không gọi backend Python AI).
- [ ] Ghi nhận sự kiện cộng tác xAPI (Message count, Task completed, Whiteboard active) sẵn sàng để gửi RabbitMQ (`exchange: learning.events`).
- [ ] Xây dựng thuật toán tính toán **Chỉ số Đóng góp Cá nhân (Contribution Score)** mô phỏng trực quan dạng biểu đồ thanh/tròn trên giao diện nhóm.
- [ ] Kiểm thử chịu tải (Stress Test) WebSocket với kết nối đồng thời và kiểm tra độ trễ < 50ms.
- [ ] Tối ưu hóa bộ nhớ, kiểm tra toàn diện lỗi TypeScript (`tsc --noEmit`) trên cả `apps/web` và `services/collab-service`.

---

## 8. Kế Hoạch Kiểm Thử & Tiêu Chuẩn Nghiệm Thu (Acceptance Criteria)

### 1. Tiêu Chuẩn Hiệu Năng (Performance Benchmarks):
- Độ trễ gửi nhận tin nhắn văn bản và di chuyển thẻ Kanban: `< 30ms`.
- Độ trễ nét vẽ Whiteboard giữa 2 màn hình: `< 50ms`.
- Tần suất I/O Database khi vẽ tự do hoặc gõ phím liên tục được giảm thiểu `> 90%` nhờ cơ chế Redis Buffer & Debounce Snapshot.
- Không xảy ra hiện tượng tràn RAM (Memory Leak) khi phòng họp mở liên tục trong 2 giờ.

### 2. Tiêu Chuẩn Nghiệp Vụ (Academic Functional Checks):
- **Phân quyền chặt chẽ**: Sinh viên không thể tự ý xem hoặc tham gia vào Workspace của nhóm khác nếu không được mời hoặc không phải thành viên khóa học. Giảng viên khóa học luôn có quyền vào giám sát mọi nhóm của lớp mình.
- **Nộp bài tập nhóm thành công**: Tài liệu và sơ đồ từ Workspace được nộp thẳng vào `Assignment_Submissions`, Giảng viên mở giao diện chấm điểm thấy đầy đủ sản phẩm nhóm kèm bảng thống kê mức đóng góp của từng thành viên.
- **Bình chọn & Ghim tin nhắn**: Hoạt động chính xác, dữ liệu cập nhật theo thời gian thực cho mọi thành viên đang mở phòng.

---
*Kế hoạch này đã được tinh chỉnh nhằm nâng tầm đề tài Khóa Luận Tốt Nghiệp, bảo đảm cân bằng giữa tính năng hiện đại, hiệu năng kỹ thuật cao và giá trị học thuật thực tiễn.*
