# Bảng kế hoạch thực hiện chính

**Đề tài:** AI-DRIVEN ADAPTIVE LEARNING PLATFORM WITH LEARNING ANALYTICS AND COLLABORATIVE WORKSPACE – NỀN TẢNG HỌC TẬP THÍCH ỨNG THÔNG MINH ỨNG DỤNG TRÍ TUỆ NHÂN TẠO, LEARNING ANALYTICS VÀ KHÔNG GIAN CỘNG TÁC HỌC TẬP

- **Thành viên thực hiện:** Lê Minh Tuấn, Lê Huỳnh Công Tiếp
- **Thời gian thực hiện:** 15 tuần, từ 03/08/2026 đến 15/11/2026
- **Phương pháp:** Agile/Scrum (Sprint 1 tuần), quản lý mã nguồn bằng Git và tích hợp liên tục (CI/CD)

| STT | Tuần | Thời gian | Công việc | Giai đoạn |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Tuần 01 | 03/08/2026<br>-<br>09/08/2026 | 1. Đăng ký đề tài<br>2. Liên hệ và gặp GVHD để ký xác nhận<br>3. Tìm hiểu các nền tảng tương tự (Moodle, Canvas LMS, Coursera, Google Classroom, Khanmigo) để hiểu quy trình nghiệp vụ của đề tài<br>4. Lên kế hoạch thực hiện đề tài trong vòng 15 tuần (kèm bảng kế hoạch dự phòng)<br>5. Khảo sát yêu cầu, xác định phạm vi; phân tích ba vai trò Admin – Instructor – Student; lập Product Backlog và đặc tả SRS ban đầu<br>6. Nghiên cứu bộ dữ liệu OULAD/Moodle, các chỉ số Learning Analytics và chuẩn bị dữ liệu mẫu phục vụ phân tích | Thu thập và phân tích yêu cầu |
| 2 | Tuần 02 | 10/08/2026<br>-<br>16/08/2026 | 1. Xác định các chức năng chính theo 4 phân hệ: LMS, Collaborative Workspace, Learning Analytics, AI Learning Assistant<br>2. Phân tích yêu cầu chi tiết, xây dựng sơ đồ Use Case và đặc tả các ca sử dụng chính<br>3. Thiết kế kiến trúc tổng thể Microservices; xác định luồng REST API, WebSocket và Message Queue<br>4. Thiết kế cơ sở dữ liệu (ERD PostgreSQL) và mô hình dữ liệu sự kiện học tập (Activity Logs theo chuẩn xAPI rút gọn)<br>5. Thiết kế giao diện người dùng (wireframe Web/Mobile) và hợp đồng tích hợp API giữa Frontend – Backend<br>6. Lựa chọn công nghệ AI phù hợp: LLM, mô hình embedding, Vector Database và thuật toán Machine Learning | Phân tích yêu cầu<br>–<br>Thiết kế |
| 3 | Tuần 03 | 17/08/2026<br>-<br>23/08/2026 | 1. Khởi tạo dự án dạng monorepo: `lms-api`, `collab-service`, `web`, `database`, `quiz-domain`<br>2. Thiết lập Prisma ORM, PostgreSQL và dữ liệu mẫu (seed)<br>3. Cấu hình Docker Compose cho môi trường phát triển: PostgreSQL, Redis, RabbitMQ, Qdrant<br>4. Cấu hình Git workflow (nhánh tính năng, Conventional Commits, Pull Request) và CI/CD<br>5. Khởi tạo Next.js, React Native; xây dựng design system, cấu trúc điều hướng và bộ giao diện dùng chung | Hiện thực<br>(Khởi tạo dự án) |
| 4 | Tuần 04 | 24/08/2026<br>-<br>30/08/2026 | 1. Hiện thực chức năng đăng ký/đăng nhập: JWT Access Token, Refresh Token và xác thực email bằng OTP<br>2. Hiện thực phân quyền RBAC theo ba vai trò; duyệt tài khoản giảng viên; áp dụng chính sách mật khẩu mạnh<br>3. Hiện thực chức năng quản lý thông tin cá nhân: hồ sơ, ảnh đại diện, đổi/quên mật khẩu, thiết lập khi đăng nhập lần đầu<br>4. Xây dựng chức năng quản lý người dùng cho Admin: khóa/kích hoạt tài khoản, nhập danh sách sinh viên từ tệp CSV | Hiện thực<br>(Phân hệ LMS) |
| 5 | Tuần 05<br>-<br>Tuần 06 | 31/08/2026<br>-<br>13/09/2026 | 1. Xây dựng chức năng quản lý danh mục, khóa học và ghi danh; tổ chức nội dung khóa học theo từng bài học<br>2. Xây dựng chức năng quản lý bài học, học liệu; tải lên và quản lý tài liệu, video bài giảng<br>3. Xây dựng giao diện quản lý khóa học cho Admin/Giảng viên và giao diện khám phá, đăng ký khóa học cho Sinh viên<br>4. Phát triển chức năng bài tập: tạo bài tập, nộp bài, chấm điểm, phản hồi và lưu lịch sử chỉnh sửa bài nộp<br>5. Phát triển hệ thống Quiz: ngân hàng câu hỏi, ma trận đề, nhập/xuất XML, thư viện đề dùng chung, trộn đề, chấm tự động/thủ công và chấm câu hỏi lập trình bằng Docker worker<br>6. Xây dựng sổ điểm (Gradebook), nhập điểm từ Excel; ghi nhận tiến độ hoàn thành bài học và khóa học<br>7. Đảm bảo tính trung thực học tập: giám sát chuyển tab khi làm quiz, yêu cầu xem tối thiểu 50% video bài giảng không tua<br>8. Hoàn thiện giao diện học bài, xem tài liệu, làm quiz/bài tập, xem điểm và theo dõi tiến độ cá nhân | Hiện thực<br>(Phân hệ LMS) |
| 6 | Tuần 07 | 14/09/2026<br>-<br>20/09/2026 | 1. Tích hợp Redis, RabbitMQ và WebSocket (Socket.IO + Redis Adapter) cho các sự kiện thời gian thực<br>2. Xây dựng Notification Engine: thông báo và nhắc nhở hạn nộp bài, lịch học theo thời gian thực; lịch học tập (Calendar)<br>3. Xây dựng Collaborative Workspace: nhóm học tập, kênh trao đổi, chat nhóm và tin nhắn riêng<br>4. Phát triển ghi chú chia sẻ, bảng cộng tác (Canvas), phân công công việc nhóm và bình chọn (Poll)<br>5. Tích hợp lớp học trực tuyến Jitsi Meet và ghi nhận điểm danh | Hiện thực<br>(Phân hệ cộng tác) |
| 7 | Tuần 08 | 21/09/2026<br>-<br>27/09/2026 | 1. Xây dựng cơ chế thu thập hành vi học tập (Activity Logs) thông qua RabbitMQ<br>2. Xây dựng pipeline tổng hợp dữ liệu và API Learning Analytics<br>3. Phát triển Dashboard cho Giảng viên/Sinh viên: Engagement Score, Completion Rate, Learning Progress<br>4. Hiển thị cảnh báo rủi ro học tập và báo cáo thống kê lớp học cho giảng viên | Hiện thực<br>(Learning Analytics) |
| 8 | Tuần 09 | 28/09/2026<br>-<br>04/10/2026 | 1. Hoàn thiện API và cơ chế đồng bộ dữ liệu cho ứng dụng Mobile<br>2. Phát triển ứng dụng React Native: đăng nhập, tham gia khóa học, học bài, làm quiz và theo dõi tiến độ<br>3. Tích hợp thông báo đẩy (Push Notification) trên Mobile | Hiện thực<br>(Ứng dụng Mobile) |
| 9 | Tuần 10<br>-<br>Tuần 11 | 05/10/2026<br>-<br>18/10/2026 | 1. Khởi tạo AI Service bằng FastAPI; xây dựng pipeline nạp tài liệu, embedding, lưu trữ vào Qdrant và Semantic Search<br>2. Tiền xử lý dữ liệu OULAD/Moodle, thiết kế đặc trưng và huấn luyện mô hình dự đoán Dropout Risk/Performance Risk<br>3. Xây dựng AI Tutor theo kỹ thuật RAG với LangChain/LLM; phân quyền truy cập tài liệu và dẫn nguồn câu trả lời<br>4. Tối ưu và đánh giá mô hình dự báo bằng Accuracy, Precision, Recall, F1-score, ROC-AUC; triển khai API suy luận | Hiện thực<br>(AI Learning Assistant) |
| 10 | Tuần 12 | 19/10/2026<br>-<br>25/10/2026 | 1. Xây dựng Adaptive Learning Engine để cá nhân hóa lộ trình học tập<br>2. Xây dựng Recommendation System: gợi ý lộ trình, tài liệu và bài luyện tập<br>3. Phát triển chức năng tự động tóm tắt bài học, tạo Quiz/Flashcard (ôn tập theo Spaced Repetition)<br>4. Xây dựng giao diện AI Learning Assistant và Semantic Search trên Web – Mobile | Hiện thực<br>(AI Learning Assistant) |
| 11 | Tuần 13<br>-<br>Tuần 14 | 26/10/2026<br>-<br>08/11/2026 | 1. Tích hợp các phân hệ; rà soát RBAC, luồng dữ liệu và xử lý lỗi<br>2. Kiểm thử đơn vị (Unit Test), kiểm thử tích hợp (Integration Test) và kiểm thử API<br>3. Kiểm thử hệ thống: luồng người dùng đầu cuối (E2E) và kiểm thử chấp nhận (UAT) trên Web/Mobile<br>4. Kiểm thử AI/Analytics: đánh giá chất lượng gợi ý (NDCG), độ chính xác câu trả lời của AI Tutor<br>5. Kiểm tra ràng buộc toàn vẹn dữ liệu, tính bảo mật và hiệu năng của hệ thống<br>6. Sửa lỗi và cải tiến dựa trên kết quả kiểm thử | Kiểm thử hệ thống |
| 12 | Tuần 15 | 09/11/2026<br>-<br>15/11/2026 | 1. Đóng gói Docker và triển khai hệ thống thử nghiệm<br>2. Hoàn thiện tài liệu SRS, UML, ERD, tài liệu kiến trúc, API, triển khai và hướng dẫn sử dụng<br>3. Hoàn thiện báo cáo dữ liệu và đánh giá mô hình AI<br>4. Chuẩn bị video demo, slide thuyết trình và kịch bản bảo vệ | Triển khai hệ thống |

## Bảng kế hoạch dự phòng

| STT | Rủi ro | Ảnh hưởng | Phương án dự phòng | Thời điểm áp dụng |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Trễ tiến độ do khối lượng chức năng LMS/cộng tác lớn | Dồn việc sang giai đoạn AI và kiểm thử | Ưu tiên chức năng cốt lõi theo MoSCoW, đưa chức năng nâng cao về backlog; dành 1–2 ngày cuối mỗi Sprint làm thời gian đệm; có thể rút ngắn Tuần 13 để bù tiến độ | Tuần 04 – Tuần 09 |
| 2 | Ứng dụng React Native phát triển chậm | Thiếu phiên bản Mobile khi demo | Giữ các luồng chính trên Mobile (đăng nhập, học bài, quiz, thông báo); tối ưu Web responsive/PWA làm phương án thay thế | Tuần 09 |
| 3 | Dữ liệu hành vi từ LMS chưa đủ để huấn luyện mô hình | Mô hình dự báo kém chính xác | Huấn luyện trên OULAD và dữ liệu mô phỏng; dùng mô hình đơn giản (Logistic Regression, Random Forest) làm baseline trước khi tối ưu | Tuần 10 – Tuần 11 |
| 4 | Giới hạn chi phí, quota hoặc rate limit của API LLM | AI Tutor, tóm tắt, tạo Quiz/Flashcard bị gián đoạn | Chuyển sang mô hình mã nguồn mở chạy cục bộ (Ollama) hoặc nhà cung cấp dự phòng; cache câu trả lời; giới hạn số lượt gọi trên mỗi người dùng | Tuần 11 – Tuần 12 |
| 5 | Câu trả lời RAG kém chính xác hoặc "ảo giác" (hallucination) | Giảm độ tin cậy của AI Tutor | Điều chỉnh chunking, reranking, ngưỡng tương đồng; bắt buộc dẫn nguồn và trả lời "không tìm thấy" khi thiếu ngữ cảnh | Tuần 11 |
| 6 | Máy chủ Jitsi Meet gặp sự cố | Không tổ chức được lớp học trực tuyến | Dùng máy chủ công khai meet.jit.si hoặc dịch vụ Jitsi as a Service (JaaS) | Tuần 07 |
| 7 | Sandbox chấm code (Docker) quá tải hoặc thiếu an toàn | Chấm bài lập trình chậm, rủi ro bảo mật | Giới hạn CPU/RAM/thời gian chạy, xử lý qua hàng đợi job, giới hạn số ngôn ngữ hỗ trợ, chạy container không có mạng | Tuần 05 – Tuần 06 |
| 8 | Môi trường triển khai (VPS/Cloud) lỗi hoặc thiếu tài nguyên | Không demo được hệ thống trực tuyến | Duy trì Docker Compose chạy được trên máy cục bộ; chuẩn bị sẵn video demo dự phòng | Tuần 15 |
| 9 | Thành viên vắng mặt hoặc gặp sự cố cá nhân | Gián đoạn phân hệ đang phụ trách | Review chéo mã nguồn qua Pull Request; tài liệu hóa từng phân hệ để thành viên còn lại tiếp quản | Toàn bộ quá trình |
| 10 | Mất mã nguồn, dữ liệu hoặc lộ thông tin bí mật | Mất tiến độ, ảnh hưởng an toàn hệ thống | Lưu trữ mã nguồn trên Git remote; sao lưu CSDL định kỳ (`pg_dump`); không commit tệp `.env`/secrets | Toàn bộ quá trình |

## Các công nghệ được sử dụng trong kế hoạch thực hiện trên

| Nhóm | Công nghệ sử dụng | Vai trò trong hệ thống |
| :--- | :--- | :--- |
| **Backend** | Node.js + TypeScript (Express.js) | Xây dựng `lms-api` và `collab-service` |
| | Prisma ORM | Truy xuất và quản lý lược đồ CSDL PostgreSQL |
| | Socket.IO | Giao tiếp thời gian thực (chat, thông báo, cộng tác) |
| | JWT, bcrypt, Zod | Xác thực, mã hóa mật khẩu, kiểm tra dữ liệu đầu vào |
| | FastAPI (Python) | Xây dựng AI Service |
| **Frontend** | Next.js 14 (App Router) | Ứng dụng Web cho Admin, Giảng viên, Sinh viên |
| | ReactJS, Tailwind CSS | Xây dựng giao diện và design system |
| | React Native (Expo) | Ứng dụng Mobile |
| **Database** | PostgreSQL 16 | CSDL quan hệ cho dữ liệu nghiệp vụ chính |
| | Redis 7 | Cache, session, Pub/Sub cho Socket.IO |
| | Qdrant | Vector Database phục vụ Semantic Search và RAG |
| **AI/ML** | LangChain + LLM | AI Tutor theo kỹ thuật RAG, tóm tắt, tạo Quiz/Flashcard |
| | Embedding Model | Vector hóa tài liệu học tập |
| | Scikit-learn, Pandas | Tiền xử lý dữ liệu, huấn luyện mô hình dự đoán Dropout/Performance Risk |
| **Service** | RabbitMQ | Message Broker cho kiến trúc hướng sự kiện |
| | Docker, Docker Compose | Đóng gói, chạy môi trường phát triển và triển khai |
| | Docker Code Runtime | Sandbox chấm điểm câu hỏi lập trình |
| | Cloudinary | Lưu trữ tài liệu, hình ảnh và video bài giảng |
| | Jitsi Meet | Lớp học trực tuyến |
| | SMTP (Nodemailer) | Gửi email OTP và thông báo |
| | Git, GitHub, CI/CD | Quản lý mã nguồn và tích hợp liên tục |
| | VPS / Cloud | Triển khai hệ thống thử nghiệm |

## Mô hình tổng quan của hệ thống (System Overview)

```mermaid
flowchart TB
    subgraph CLIENT["Client Layer"]
        WEB["Web App<br/>Next.js 14 + Tailwind CSS"]
        MOB["Mobile App<br/>React Native (Expo)"]
    end

    GW["API Gateway / Reverse Proxy<br/>JWT · RBAC · Rate Limiting · CORS"]

    subgraph CORE["Core Services"]
        LMS["lms-api<br/>Auth · Course · Lesson · Quiz<br/>Assignment · Gradebook · Progress"]
        COLLAB["collab-service<br/>Workspace · Chat · Shared Notes<br/>Notification · Virtual Class"]
        ANA["analytics-service<br/>Activity Logs · Engagement Metrics"]
        AI["ai-service (FastAPI)<br/>AI Tutor (RAG) · Semantic Search<br/>Risk Prediction · Recommendation"]
        WORKER["Code Grading Worker<br/>Docker Sandbox"]
    end

    subgraph DATA["Data & Messaging Layer"]
        PG[("PostgreSQL 16")]
        RD[("Redis 7")]
        MQ[["RabbitMQ"]]
        QD[("Qdrant<br/>Vector DB")]
    end

    subgraph EXT["Dịch vụ bên ngoài"]
        CLD["Cloudinary"]
        JITSI["Jitsi Meet"]
        LLM["LLM Provider"]
        SMTP["SMTP Email"]
    end

    WEB & MOB -->|REST API / WebSocket| GW
    GW --> LMS & COLLAB & ANA & AI

    LMS --> PG
    LMS --> RD
    LMS -->|Learning events| MQ
    LMS -->|Code grading jobs| WORKER
    LMS --> CLD
    LMS --> SMTP

    COLLAB --> PG
    COLLAB <-->|Pub/Sub| RD
    MQ -->|Notification events| COLLAB
    COLLAB --> CLD
    COLLAB --> JITSI

    MQ -->|Activity events| ANA
    ANA --> PG
    ANA -->|Learning features| AI

    AI --> QD
    AI --> PG
    AI --> LLM
```

Mô tả các tầng của hệ thống:

1. **Client Layer:** Web App (Next.js) dành cho Admin, Giảng viên, Sinh viên và Mobile App (React Native) dành cho Sinh viên; giao tiếp với Backend qua REST API và WebSocket.
2. **Gateway & Security:** Định tuyến yêu cầu, xác thực JWT tập trung, kiểm tra phân quyền RBAC, giới hạn tần suất truy cập và CORS.
3. **Core Services:**
   - `lms-api`: xác thực, khóa học, bài học, học liệu, bài tập, quiz, sổ điểm và tiến độ học tập.
   - `collab-service`: không gian học nhóm, chat, ghi chú chia sẻ, thông báo thời gian thực và lớp học trực tuyến.
   - `analytics-service`: thu thập Activity Logs và tính các chỉ số Engagement Score, Completion Rate, Learning Progress.
   - `ai-service`: AI Tutor (RAG), Semantic Search, dự đoán Dropout/Performance Risk, Adaptive Learning và Recommendation.
   - `Code Grading Worker`: chấm câu hỏi lập trình trong Docker sandbox cô lập.
4. **Data & Messaging Layer:** PostgreSQL lưu dữ liệu nghiệp vụ, Redis làm cache và Pub/Sub, RabbitMQ điều phối sự kiện bất đồng bộ giữa các service, Qdrant lưu vector phục vụ tìm kiếm ngữ nghĩa.
5. **Dịch vụ bên ngoài:** Cloudinary (lưu trữ media), Jitsi Meet (lớp học trực tuyến), LLM Provider (mô hình ngôn ngữ), SMTP (gửi email).
