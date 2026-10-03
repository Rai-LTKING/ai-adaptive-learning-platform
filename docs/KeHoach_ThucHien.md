# Bảng kế hoạch thực hiện chính

**Đề tài:** AI-DRIVEN ADAPTIVE LEARNING PLATFORM WITH LEARNING ANALYTICS AND COLLABORATIVE WORKSPACE – NỀN TẢNG HỌC TẬP THÍCH ỨNG THÔNG MINH ỨNG DỤNG TRÍ TUỆ NHÂN TẠO, LEARNING ANALYTICS VÀ KHÔNG GIAN CỘNG TÁC HỌC TẬP

- **Thành viên thực hiện:** Lê Minh Tuấn, Lê Huỳnh Công Tiếp
- **Thời gian thực hiện:** 15 tuần, từ 03/08/2026 đến 15/11/2026
- **Phương pháp:** Agile/Scrum (Sprint 1 tuần), quản lý mã nguồn bằng Git (feature branch + Pull Request)
- **Cập nhật kế hoạch:** 03/10/2026 (cuối Tuần 09) – điều chỉnh theo tiến độ thực tế của mã nguồn

| STT | Tuần | Thời gian | Công việc | Giai đoạn | Trạng thái |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | Tuần 01 | 03/08/2026<br>-<br>09/08/2026 | 1. Đăng ký đề tài<br>2. Liên hệ và gặp GVHD để ký xác nhận<br>3. Tìm hiểu các nền tảng tương tự (Moodle, Canvas LMS, Coursera, Google Classroom, Khanmigo) để hiểu quy trình nghiệp vụ của đề tài<br>4. Lên kế hoạch thực hiện đề tài trong vòng 15 tuần (kèm bảng kế hoạch dự phòng)<br>5. Khảo sát yêu cầu, xác định phạm vi; phân tích ba vai trò Admin – Instructor – Student; lập Product Backlog và đặc tả SRS ban đầu<br>6. Nghiên cứu bộ dữ liệu OULAD/Moodle, các chỉ số Learning Analytics và chuẩn bị dữ liệu mẫu phục vụ phân tích | Thu thập và phân tích yêu cầu | Hoàn thành |
| 2 | Tuần 02 | 10/08/2026<br>-<br>16/08/2026 | 1. Xác định các chức năng chính theo 4 phân hệ: LMS, Collaborative Workspace, Learning Analytics, AI Learning Assistant<br>2. Phân tích yêu cầu chi tiết, xây dựng sơ đồ Use Case và đặc tả các ca sử dụng chính<br>3. Thiết kế kiến trúc tổng thể Microservices; xác định luồng REST API, WebSocket và Message Queue<br>4. Thiết kế cơ sở dữ liệu (ERD PostgreSQL) và mô hình dữ liệu sự kiện học tập (Activity Logs theo chuẩn xAPI rút gọn)<br>5. Thiết kế giao diện người dùng (wireframe Web/Mobile) và hợp đồng tích hợp API giữa Frontend – Backend<br>6. Lựa chọn công nghệ AI phù hợp: LLM, mô hình embedding, Vector Database và thuật toán Machine Learning | Phân tích yêu cầu<br>–<br>Thiết kế | Hoàn thành |
| 3 | Tuần 03 | 17/08/2026<br>-<br>23/08/2026 | 1. Khởi tạo dự án dạng monorepo (npm workspaces): `lms-api`, `collab-service`, `web`, `database`, `quiz-domain`<br>2. Thiết lập Prisma ORM, PostgreSQL và dữ liệu mẫu (seed)<br>3. Cấu hình Docker Compose cho môi trường phát triển: PostgreSQL, Redis, RabbitMQ, Qdrant<br>4. Thiết lập Git workflow: nhánh tính năng, Conventional Commits, Pull Request<br>5. Khởi tạo Next.js + Tailwind CSS; xây dựng design system, cấu trúc điều hướng và bộ giao diện dùng chung | Hiện thực<br>(Khởi tạo dự án) | Hoàn thành |
| 4 | Tuần 04 | 24/08/2026<br>-<br>30/08/2026 | 1. Hiện thực chức năng đăng ký/đăng nhập bằng email hoặc mã số: JWT Access Token + Refresh Token, xác thực email bằng OTP<br>2. Hiện thực phân quyền RBAC theo ba vai trò; quy trình duyệt tài khoản giảng viên; chính sách mật khẩu mạnh<br>3. Hiện thực chức năng quản lý thông tin cá nhân: hồ sơ, ảnh đại diện, đổi mật khẩu, quên mật khẩu, đổi email qua OTP, thiết lập khi đăng nhập lần đầu<br>4. Xây dựng chức năng quản lý người dùng cho Admin: tạo tài khoản, khóa/mở khóa/xóa, tự sinh mã số sinh viên, nhập danh sách sinh viên từ tệp CSV | Hiện thực<br>(Phân hệ LMS) | Hoàn thành |
| 5 | Tuần 05<br>-<br>Tuần 06 | 31/08/2026<br>-<br>13/09/2026 | 1. Xây dựng chức năng quản lý danh mục, khóa học (công khai/riêng tư) và ghi danh; nhập danh sách ghi danh từ CSV<br>2. Xây dựng chức năng quản lý bài học với trình soạn thảo rich text, tải video bài giảng, học liệu (Cloudinary) và học thử miễn phí<br>3. Phát triển chức năng bài tập: hạn nộp, phân loại điểm, tệp đính kèm, nộp bài và chấm điểm<br>4. Phát triển Quiz cơ bản: giới hạn thời gian, số lần làm lại, trộn đáp án, chấm tự động, khôi phục bài đang làm; nhập đề tự động từ DOCX/PDF/TXT/CSV/JSON<br>5. Xây dựng sổ điểm có trọng số theo 4 loại đánh giá; bảng điểm cá nhân của sinh viên<br>6. Xây dựng lịch học tập (Calendar) gắn với quiz, bài tập, lớp học trực tuyến; Notification Engine với chuông thông báo và bộ đếm chưa đọc<br>7. Tính tiến độ khóa học thống nhất theo bài học, bài tập và quiz; ghi nhận Activity Logs<br>8. Thống kê giảng dạy cơ bản cho giảng viên và cảnh báo sinh viên có nguy cơ theo ngưỡng điểm/tiến độ | Hiện thực<br>(Phân hệ LMS) | Hoàn thành |
| 6 | Tuần 07 | 14/09/2026<br>-<br>20/09/2026 | 1. Xây dựng `collab-service` với Socket.IO + Redis Adapter cho các sự kiện thời gian thực<br>2. Tự động tạo Workspace và nhóm chat theo khóa học; quản lý nhóm con, duyệt thành viên, phân vai trò<br>3. Phát triển chat nhóm và tin nhắn riêng: reaction, ghim, chuyển tiếp, xóa phía mình, chia sẻ media/tệp<br>4. Phát triển công cụ cộng tác: bảng trắng (Whiteboard), Live Docs (nhúng Google Docs/Sheets/Slides), bảng Kanban phân công công việc, bình chọn (Poll)<br>5. Tích hợp phòng họp trực tuyến Jitsi Meet trong Workspace và tạo link lớp học từ lịch<br>6. Thông báo cộng tác thời gian thực; phát sự kiện hoạt động dạng xAPI lên RabbitMQ | Hiện thực<br>(Phân hệ cộng tác) | Hoàn thành |
| 7 | Tuần 08 | 21/09/2026<br>-<br>27/09/2026 | **(Điều chỉnh)** Nâng cấp hệ thống Quiz:<br>1. Xây dựng domain model dùng chung (`quiz-domain`) cho nhiều dạng câu hỏi, hỗ trợ nội dung phong phú<br>2. Ngân hàng câu hỏi theo chủ đề/chuẩn đầu ra và ma trận đề (Blueprint)<br>3. Nhập/xuất đề dạng XML; thư viện đề dùng chung với quyền riêng tư/chia sẻ qua link<br>4. Trình tạo đề 3 bước có tự động lưu; quản lý phiên bản đề đã xuất bản và chấm lại khi sửa đáp án<br>5. Chấm thủ công, trộn đề ngẫu nhiên, kiểm soát hiển thị kết quả<br>6. Chấm câu hỏi lập trình bằng Docker worker (Node.js/TypeScript, Kotlin) thay cho Judge0; nhập test case từ CSV | Hiện thực<br>(Phân hệ LMS – Quiz nâng cao) | Hoàn thành |
| 8 | Tuần 09 | 28/09/2026<br>-<br>04/10/2026 | **(Điều chỉnh)** Hoàn thiện LMS và tính trung thực học tập:<br>1. Giám sát chuyển tab khi làm quiz; bắt buộc xem tối thiểu 50% video bài giảng, không cho tua<br>2. Nhập điểm từ Excel vào sổ điểm; thanh công cụ nhanh cho giảng viên<br>3. Theo dõi lịch sử chỉnh sửa bài nộp; tổ chức nội dung khóa học theo bài học, thiết kế lại trang học bài<br>4. Viết unit test cho các module quiz, sổ điểm, bài học, bài nộp<br>5. Tổng kết Sprint, rà soát tiến độ và cập nhật kế hoạch các tuần còn lại | Hiện thực<br>(Phân hệ LMS) | Đang thực hiện |
| 9 | Tuần 10 | 05/10/2026<br>-<br>11/10/2026 | 1. Xây dựng `analytics-service` nhận sự kiện học tập từ RabbitMQ; chuyển `lms-api` sang phát sự kiện thay vì ghi trực tiếp Activity Logs<br>2. Tính Engagement Score, Completion Rate, Learning Progress theo sinh viên và khóa học; ghi nhận điểm danh lớp học trực tuyến<br>3. Mở rộng Dashboard Learning Analytics cho Giảng viên/Sinh viên từ phần thống kê đã có<br>4. Khởi tạo `ai-service` bằng FastAPI; xây dựng pipeline nạp học liệu (PDF/DOCX/nội dung bài học) → chunking → embedding → Qdrant<br>5. Tiền xử lý dữ liệu OULAD, thiết kế đặc trưng tương thích với Activity Logs của hệ thống | Hiện thực<br>(Learning Analytics – AI) | Chưa thực hiện |
| 10 | Tuần 11 | 12/10/2026<br>-<br>18/10/2026 | 1. Xây dựng Semantic Search trên tài liệu khóa học<br>2. Xây dựng AI Tutor theo kỹ thuật RAG với LangChain/LLM: chỉ truy xuất tài liệu của khóa học đã ghi danh, dẫn nguồn câu trả lời, lưu lịch sử hội thoại<br>3. Huấn luyện và đánh giá mô hình dự đoán Dropout Risk/Performance Risk bằng Accuracy, Precision, Recall, F1-score, ROC-AUC; triển khai API suy luận<br>4. Thay cảnh báo rủi ro theo ngưỡng bằng kết quả dự đoán của mô hình trên Dashboard | Hiện thực<br>(AI Learning Assistant) | Chưa thực hiện |
| 11 | Tuần 12 | 19/10/2026<br>-<br>25/10/2026 | 1. Xây dựng Adaptive Learning Engine: cá nhân hóa lộ trình học theo tiến độ, kết quả quiz và mức rủi ro<br>2. Xây dựng Recommendation System: gợi ý tài liệu và bài luyện tập từ ngân hàng câu hỏi<br>3. Tự động tóm tắt bài học; sinh câu hỏi đưa vào ngân hàng câu hỏi (giảng viên duyệt trước khi dùng); sinh Flashcard ôn tập theo Spaced Repetition<br>4. Xây dựng giao diện AI Learning Assistant trên Web: chat với AI Tutor, Semantic Search, Flashcard, lộ trình gợi ý | Hiện thực<br>(AI Learning Assistant) | Chưa thực hiện |
| 12 | Tuần 13 | 26/10/2026<br>-<br>01/11/2026 | 1. Khởi tạo ứng dụng React Native (Expo), dùng lại API và kiểu dữ liệu chung<br>2. Hiện thực các luồng chính trên Mobile: đăng nhập, khóa học, học bài, làm quiz, theo dõi tiến độ, thông báo đẩy<br>3. Tích hợp các phân hệ; bổ sung API Gateway/Reverse Proxy; rà soát RBAC, luồng dữ liệu và xử lý lỗi<br>4. Thiết lập CI/CD (kiểm tra kiểu, chạy test, build) và Docker hóa toàn bộ service | Hiện thực (Mobile)<br>–<br>Tích hợp hệ thống | Chưa thực hiện |
| 13 | Tuần 14 | 02/11/2026<br>-<br>08/11/2026 | 1. Bổ sung unit test, integration test và kiểm thử API cho các service mới<br>2. Kiểm thử hệ thống: luồng người dùng đầu cuối (E2E) và kiểm thử chấp nhận (UAT) trên Web/Mobile<br>3. Kiểm thử AI/Analytics: đánh giá chất lượng gợi ý (NDCG), độ chính xác và khả năng dẫn nguồn của AI Tutor<br>4. Kiểm tra ràng buộc toàn vẹn dữ liệu, bảo mật (phân quyền, sandbox chấm code) và hiệu năng (WebSocket, API)<br>5. Sửa lỗi và cải tiến dựa trên kết quả kiểm thử | Kiểm thử hệ thống | Chưa thực hiện |
| 14 | Tuần 15 | 09/11/2026<br>-<br>15/11/2026 | 1. Triển khai hệ thống thử nghiệm lên VPS/Cloud bằng Docker<br>2. Hoàn thiện tài liệu SRS, UML, ERD, tài liệu kiến trúc, API, triển khai và hướng dẫn sử dụng<br>3. Hoàn thiện báo cáo dữ liệu và đánh giá mô hình AI<br>4. Chuẩn bị video demo, slide thuyết trình và kịch bản bảo vệ | Triển khai hệ thống | Chưa thực hiện |

## Tình hình thực hiện (cập nhật 03/10/2026)

| Mức độ | Hạng mục |
| :--- | :--- |
| **Đã hoàn thành** | Xác thực JWT/OTP, RBAC 3 vai trò, quản lý người dùng; khóa học, bài học, học liệu, ghi danh; bài tập, Quiz (gồm ngân hàng câu hỏi, ma trận đề, XML, chấm code bằng Docker), sổ điểm, lịch, thông báo; Collaborative Workspace (chat, bảng trắng, Live Docs, Kanban, Poll, Jitsi Meet); giám sát chuyển tab, bắt buộc xem video, nhập điểm từ Excel |
| **Hoàn thành một phần** | Learning Analytics: đã ghi Activity Logs, có thống kê giảng dạy và cảnh báo rủi ro theo ngưỡng; chưa có `analytics-service` và Engagement Score<br>RabbitMQ: `collab-service` đã phát sự kiện, chưa có service tiêu thụ<br>Lớp học trực tuyến: đã có Jitsi Meet, chưa ghi nhận điểm danh<br>Kiểm thử: đã có 40 tệp unit test, tập trung ở phân hệ Quiz |
| **Chưa thực hiện** | Ứng dụng Mobile React Native; `analytics-service`; `ai-service` (các bảng `Vector_Store_Chunks`, `AI_Tutor_*`, `AI_Analytics_Predictions`, `Adaptive_Learning_Paths`, `Flashcards` đã có trong lược đồ nhưng chưa sử dụng); API Gateway; CI/CD; triển khai |

## Các điều chỉnh so với kế hoạch ban đầu

| STT | Hạng mục | Kế hoạch ban đầu | Sau điều chỉnh | Ghi chú |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Nâng cấp hệ thống Quiz | Không có | Tuần 08 | Bổ sung ngân hàng câu hỏi, ma trận đề, XML, chấm câu hỏi lập trình |
| 2 | Tính trung thực học tập, nhập điểm Excel | Không có | Tuần 09 | Phát sinh từ nhu cầu sử dụng thực tế của giảng viên |
| 3 | Learning Analytics | Tuần 08 | Tuần 10 | Phần thống kê cơ bản đã làm ở Tuần 05 – 06 |
| 4 | Ứng dụng Mobile | Tuần 09 | Tuần 13 | Thu hẹp phạm vi về các luồng chính của sinh viên |
| 5 | CI/CD | Tuần 03 | Tuần 13 | Thực hiện cùng đợt Docker hóa toàn bộ service |
| 6 | Kiểm thử hệ thống | Tuần 13 – Tuần 14 | Tuần 14 | Unit test được viết song song trong quá trình hiện thực |
| 7 | Framework Backend | NestJS | Express.js + TypeScript | Hệ thống đã hiện thực bằng Express.js; cập nhật tài liệu cho thống nhất |

## Bảng kế hoạch dự phòng

| STT | Rủi ro | Ảnh hưởng | Phương án dự phòng | Thời điểm áp dụng |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Phân hệ AI không kịp tiến độ (Tuần 10 – 12 đã bị dồn việc) | Thiếu chức năng cốt lõi của đề tài | Ưu tiên theo thứ tự: AI Tutor (RAG) → dự đoán rủi ro → gợi ý. Nếu hết Tuần 11 chưa xong RAG, Recommendation dùng phương pháp content-based/luật thay cho mô hình học máy; tóm tắt và sinh câu hỏi giữ ở mức cơ bản | Tuần 10 – Tuần 12 |
| 2 | Ứng dụng React Native không hoàn thành trong Tuần 13 | Thiếu phiên bản Mobile khi demo | Chỉ giữ luồng xem khóa học, học bài, làm quiz, thông báo; tối ưu Web responsive/PWA làm phương án thay thế | Tuần 13 |
| 3 | Thời gian kiểm thử bị thu hẹp còn 1 tuần | Sót lỗi khi nghiệm thu | Viết test song song với chức năng mới từ Tuần 10; tận dụng bộ unit test hiện có; ưu tiên kiểm thử luồng chính, phân quyền và bảo mật | Tuần 10 – Tuần 14 |
| 4 | Dữ liệu hành vi từ hệ thống chưa đủ để huấn luyện | Mô hình dự báo kém chính xác | Huấn luyện trên OULAD và dữ liệu mô phỏng từ seed; dùng Logistic Regression/Random Forest làm baseline trước khi tối ưu | Tuần 10 – Tuần 11 |
| 5 | Giới hạn chi phí, quota hoặc rate limit của API LLM | AI Tutor, tóm tắt, sinh câu hỏi bị gián đoạn | Chuyển sang mô hình mã nguồn mở chạy cục bộ (Ollama) hoặc nhà cung cấp dự phòng; cache câu trả lời; giới hạn số lượt gọi trên mỗi người dùng | Tuần 11 – Tuần 12 |
| 6 | Câu trả lời RAG kém chính xác hoặc "ảo giác" (hallucination) | Giảm độ tin cậy của AI Tutor | Điều chỉnh chunking, reranking, ngưỡng tương đồng; bắt buộc dẫn nguồn và trả lời "không tìm thấy" khi thiếu ngữ cảnh | Tuần 11 |
| 7 | Máy chủ công khai meet.jit.si giới hạn khi nhúng vào hệ thống | Lớp học trực tuyến bị gián đoạn khi demo | Chuyển sang Jitsi as a Service (JaaS) hoặc tự triển khai Jitsi bằng Docker | Tuần 13 |
| 8 | Sandbox chấm code (Docker) quá tải hoặc thiếu an toàn | Chấm bài lập trình chậm, rủi ro bảo mật | Giới hạn CPU/RAM/thời gian chạy, xử lý qua hàng đợi job, chạy container không có mạng, giới hạn số ngôn ngữ hỗ trợ | Tuần 14 |
| 9 | Môi trường triển khai (VPS/Cloud) lỗi hoặc thiếu tài nguyên | Không demo được hệ thống trực tuyến | Duy trì Docker Compose chạy được trên máy cục bộ; chuẩn bị sẵn video demo dự phòng | Tuần 15 |
| 10 | Thành viên vắng mặt hoặc gặp sự cố cá nhân | Gián đoạn phân hệ đang phụ trách | Review chéo mã nguồn qua Pull Request; tài liệu hóa từng phân hệ để thành viên còn lại tiếp quản | Toàn bộ quá trình |
| 11 | Mất mã nguồn, dữ liệu hoặc lộ thông tin bí mật | Mất tiến độ, ảnh hưởng an toàn hệ thống | Lưu mã nguồn trên GitHub; sao lưu CSDL định kỳ (`pg_dump`); không commit tệp `.env`/secrets | Toàn bộ quá trình |

## Các công nghệ được sử dụng trong kế hoạch thực hiện trên

| Nhóm | Công nghệ sử dụng | Vai trò trong hệ thống | Trạng thái |
| :--- | :--- | :--- | :--- |
| **Backend** | Node.js + TypeScript (Express.js) | Xây dựng `lms-api` và `collab-service` | Đã áp dụng |
| | Prisma ORM | Truy xuất và quản lý lược đồ CSDL PostgreSQL | Đã áp dụng |
| | Socket.IO | Giao tiếp thời gian thực (chat, thông báo, cộng tác) | Đã áp dụng |
| | JWT, bcrypt, Zod | Xác thực, mã hóa mật khẩu, kiểm tra dữ liệu đầu vào | Đã áp dụng |
| | Mammoth, pdf-parse, fast-xml-parser | Đọc đề từ DOCX/PDF, nhập/xuất đề XML | Đã áp dụng |
| | FastAPI (Python) | Xây dựng `ai-service` | Tuần 10 |
| **Frontend** | Next.js 14 (App Router) | Ứng dụng Web cho Admin, Giảng viên, Sinh viên | Đã áp dụng |
| | ReactJS, Tailwind CSS | Xây dựng giao diện và design system | Đã áp dụng |
| | React Native (Expo) | Ứng dụng Mobile | Tuần 13 |
| **Database** | PostgreSQL 16 | CSDL quan hệ cho dữ liệu nghiệp vụ chính | Đã áp dụng |
| | Redis 7 | Cache, Pub/Sub cho Socket.IO và đồng bộ giữa các service | Đã áp dụng |
| | Qdrant | Vector Database phục vụ Semantic Search và RAG | Đã cấu hình, sử dụng từ Tuần 10 |
| **AI/ML** | LangChain + LLM | AI Tutor theo kỹ thuật RAG, tóm tắt, sinh câu hỏi và Flashcard | Tuần 11 – 12 |
| | Embedding Model | Vector hóa tài liệu học tập | Tuần 10 |
| | Scikit-learn, Pandas | Tiền xử lý dữ liệu, huấn luyện mô hình dự đoán Dropout/Performance Risk | Tuần 10 – 11 |
| **Service** | RabbitMQ | Message Broker cho kiến trúc hướng sự kiện | Đã áp dụng một phần |
| | Docker, Docker Compose | Chạy môi trường phát triển, đóng gói và triển khai | Đã áp dụng |
| | Docker Code Runtime | Sandbox chấm câu hỏi lập trình (Node.js/TypeScript, Kotlin) | Đã áp dụng |
| | Cloudinary | Lưu trữ tài liệu, hình ảnh và video bài giảng | Đã áp dụng |
| | Jitsi Meet | Lớp học và phòng họp nhóm trực tuyến | Đã áp dụng |
| | SMTP (Nodemailer) | Gửi email OTP và thông báo | Đã áp dụng |
| | Git, GitHub | Quản lý mã nguồn, review qua Pull Request | Đã áp dụng |
| | CI/CD | Kiểm tra kiểu, chạy test, build tự động | Tuần 13 |
| | VPS / Cloud | Triển khai hệ thống thử nghiệm | Tuần 15 |

## Mô hình tổng quan của hệ thống (System Overview)

> Khối và mũi tên nét đứt là thành phần sẽ hiện thực từ Tuần 10 trở đi.

```mermaid
flowchart TB
    subgraph CLIENT["Client Layer"]
        WEB["Web App<br/>Next.js 14 + Tailwind CSS"]
        MOB["Mobile App<br/>React Native (Expo)"]
    end

    GW["API Gateway / Reverse Proxy<br/>JWT · RBAC · Rate Limiting · CORS"]

    subgraph CORE["Core Services"]
        LMS["lms-api<br/>Auth · Course · Lesson · Quiz<br/>Assignment · Gradebook · Calendar · Notification"]
        COLLAB["collab-service<br/>Workspace · Chat · Whiteboard<br/>Live Docs · Kanban · Poll"]
        WORKER["Code Grading Worker<br/>Docker Sandbox"]
        ANA["analytics-service<br/>Activity Logs · Engagement Metrics"]
        AI["ai-service (FastAPI)<br/>AI Tutor (RAG) · Semantic Search<br/>Risk Prediction · Recommendation"]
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
    GW --> LMS & COLLAB
    GW -.-> ANA & AI
    WEB --> JITSI

    LMS --> PG
    LMS -->|Đồng bộ sự kiện| RD
    LMS -->|Code grading jobs| WORKER
    LMS --> CLD
    LMS --> SMTP
    LMS -.->|Learning events| MQ

    COLLAB --> PG
    COLLAB <-->|Socket.IO Adapter| RD
    COLLAB -->|xAPI events| MQ
    COLLAB --> CLD

    MQ -.->|Activity events| ANA
    ANA -.-> PG
    ANA -.->|Learning features| AI

    AI -.-> QD
    AI -.-> PG
    AI -.-> LLM

    classDef planned stroke-dasharray: 5 5
    class MOB,GW,ANA,AI,QD,LLM planned
```

Mô tả các tầng của hệ thống:

1. **Client Layer:** Web App (Next.js) dành cho Admin, Giảng viên, Sinh viên (đã có). Mobile App (React Native) dành cho Sinh viên (Tuần 13). Cả hai giao tiếp với Backend qua REST API và WebSocket.
2. **Gateway & Security:** Hiện xác thực JWT và kiểm tra RBAC tại middleware của từng service. Từ Tuần 13 bổ sung API Gateway để định tuyến tập trung, giới hạn tần suất truy cập và CORS.
3. **Core Services:**
   - `lms-api` (đã có): xác thực, khóa học, bài học, học liệu, bài tập, quiz, sổ điểm, lịch, thông báo và tiến độ học tập.
   - `collab-service` (đã có): không gian học nhóm, chat, bảng trắng, Live Docs, Kanban, bình chọn và thông báo thời gian thực.
   - `Code Grading Worker` (đã có): chấm câu hỏi lập trình trong Docker sandbox cô lập.
   - `analytics-service` (Tuần 10): nhận sự kiện học tập từ RabbitMQ, tính Engagement Score, Completion Rate, Learning Progress.
   - `ai-service` (Tuần 10 – 12): AI Tutor (RAG), Semantic Search, dự đoán Dropout/Performance Risk, Adaptive Learning và Recommendation.
4. **Data & Messaging Layer:** PostgreSQL lưu dữ liệu nghiệp vụ. Redis làm Pub/Sub cho Socket.IO và đồng bộ giữa `lms-api` – `collab-service`. RabbitMQ điều phối sự kiện bất đồng bộ. Qdrant lưu vector phục vụ tìm kiếm ngữ nghĩa.
5. **Dịch vụ bên ngoài:** Cloudinary (lưu trữ media), Jitsi Meet (lớp học trực tuyến), LLM Provider (mô hình ngôn ngữ), SMTP (gửi email).
