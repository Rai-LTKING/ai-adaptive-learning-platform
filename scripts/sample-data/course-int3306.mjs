/** Khóa "Kiến Trúc Microservices & Cloud-Native Systems" (INT3306). Nội dung bài là HTML như trình soạn thảo bài học lưu. */

export default {
  code: 'INT3306',
  title: 'Kiến Trúc Microservices & Cloud-Native Systems',
  instructorEmail: 'giangvien@lms.edu.vn',
  categorySlug: 'kien-truc-he-thong',
  level: 'INTERMEDIATE',
  description:
    'Thiết kế và triển khai hệ thống microservices thực tế: tách dịch vụ theo miền nghiệp vụ, API Gateway, giao tiếp đồng bộ và bất đồng bộ qua hàng đợi thông điệp, realtime, container hóa với Docker và quan sát hệ thống.',
  thumbnail: 'https://images.unsplash.com/photo-1667372393119-3d4c48d07fc9?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'Từ monolith đến microservices',
      summary: 'Ưu nhược điểm của monolith và microservices, khi nào nên tách dịch vụ, định luật Conway.',
      html: `
<h2>Monolith</h2>
<p>Ứng dụng monolith gói mọi chức năng trong một tiến trình, một cơ sở dữ liệu. Ưu điểm: đơn giản để phát triển, kiểm thử và triển khai khi đội nhỏ. Nhược điểm: khi hệ thống lớn, mỗi thay đổi nhỏ phải triển khai lại toàn bộ, khó mở rộng riêng phần chịu tải cao.</p>
<h2>Microservices</h2>
<p>Microservices chia hệ thống thành các dịch vụ nhỏ, <strong>độc lập triển khai</strong>, mỗi dịch vụ sở hữu dữ liệu riêng và giao tiếp qua mạng. Ví dụ một LMS: dịch vụ học vụ và xác thực, dịch vụ cộng tác realtime, dịch vụ phân tích học tập, dịch vụ AI.</p>
<h3>Cái giá phải trả</h3>
<ul>
  <li>Gọi qua mạng chậm hơn và có thể lỗi: cần timeout, retry, circuit breaker.</li>
  <li>Dữ liệu phân tán: không còn giao dịch ACID xuyên dịch vụ, phải chấp nhận nhất quán cuối cùng.</li>
  <li>Vận hành phức tạp: nhiều tiến trình, nhiều log, cần giám sát tập trung.</li>
</ul>
<p>Định luật Conway: kiến trúc hệ thống phản ánh cấu trúc giao tiếp của tổ chức. Chỉ nên tách dịch vụ khi có ranh giới nghiệp vụ rõ và đội ngũ đủ lớn để sở hữu riêng.</p>`,
    },
    {
      title: 'Thiết kế API Gateway & Service Discovery',
      summary: 'Điểm vào duy nhất, định tuyến, xác thực tập trung, giới hạn tần suất, cân bằng tải và kiểm tra sức khỏe.',
      html: `
<h2>API Gateway</h2>
<p>API Gateway là điểm vào duy nhất của client: nhận mọi request, định tuyến tới dịch vụ phù hợp theo đường dẫn (<code>/api/ai/*</code> sang dịch vụ AI, <code>/api/conversations/*</code> sang dịch vụ cộng tác). Gateway gom các mối quan tâm chung: CORS, giới hạn tần suất (rate limit), ghi log truy cập, nén phản hồi.</p>
<h3>Giới hạn tần suất</h3>
<p>Thuật toán token bucket cấp một số "thẻ" mỗi giây cho mỗi người dùng hoặc IP; hết thẻ thì trả <code>429 Too Many Requests</code>. Các đường dẫn nhạy cảm như đăng nhập, gửi OTP và AI có hạn mức chặt hơn.</p>
<h3>Cân bằng tải và kiểm tra sức khỏe</h3>
<p>Mỗi dịch vụ có thể chạy nhiều instance; gateway phân phối request theo round-robin hoặc ít kết nối nhất, và định kỳ gọi <code>/health</code> để loại instance hỏng khỏi danh sách.</p>
<h3>Service discovery</h3>
<p>Trên nền tảng container (Kubernetes, Railway), dịch vụ tìm nhau qua tên miền nội bộ (DNS) thay vì địa chỉ IP cố định, vì instance có thể được tạo mới bất kỳ lúc nào.</p>`,
    },
    {
      title: 'Message Queue & Realtime Collaboration',
      summary: 'Giao tiếp bất đồng bộ với RabbitMQ, sự kiện miền, WebSocket/Socket.IO và Redis pub/sub nhiều instance.',
      html: `
<h2>Giao tiếp bất đồng bộ</h2>
<p>Thay vì gọi trực tiếp, dịch vụ phát <strong>sự kiện</strong> (sinh viên nộp bài, hoàn thành bài học) vào hàng đợi thông điệp như RabbitMQ. Các dịch vụ quan tâm (phân tích học tập, thông báo) tự tiêu thụ. Bên phát không cần biết bên nhận, và hàng đợi giữ thông điệp khi bên nhận tạm ngừng.</p>
<h3>Đảm bảo giao nhận</h3>
<p>Hầu hết hàng đợi đảm bảo "ít nhất một lần" (at-least-once): một sự kiện có thể đến hai lần. Bên nhận phải <strong>idempotent</strong>, ví dụ lưu <code>event_id</code> đã xử lý và bỏ qua bản trùng.</p>
<h2>Realtime</h2>
<p>WebSocket giữ kết nối hai chiều để máy chủ đẩy tin nhắn, cập nhật Kanban, con trỏ bảng trắng ngay lập tức. Socket.IO bổ sung phòng (room), tự kết nối lại và xác nhận (ack).</p>
<p>Khi chạy nhiều instance, người gửi và người nhận có thể nối vào hai instance khác nhau; adapter Redis pub/sub phát sự kiện tới mọi instance để phòng chat luôn nhận đủ tin.</p>`,
    },
    {
      title: 'Dữ liệu phân tán và nhất quán',
      summary: 'Database per service, Saga, outbox pattern, CQRS và nhất quán cuối cùng.',
      html: `
<h2>Mỗi dịch vụ một cơ sở dữ liệu</h2>
<p>Nguyên tắc <em>database per service</em> giúp dịch vụ độc lập thay đổi lược đồ. Dịch vụ khác muốn dữ liệu phải gọi API hoặc nhận sự kiện, không đọc trực tiếp bảng của nhau.</p>
<h3>Saga</h3>
<p>Một nghiệp vụ trải qua nhiều dịch vụ (ghi danh khóa học có phí: tạo đơn, thanh toán, ghi danh) không thể dùng một giao dịch. Saga chia thành các bước cục bộ, mỗi bước có <strong>hành động bù</strong> (hoàn tiền, hủy đơn) khi bước sau thất bại.</p>
<h3>Outbox pattern</h3>
<p>Ghi dữ liệu và phát sự kiện là hai thao tác riêng nên có thể chỉ thành công một nửa. Outbox ghi sự kiện vào bảng <code>outbox</code> trong <strong>cùng giao dịch</strong> với dữ liệu nghiệp vụ; một tiến trình riêng đọc bảng này và đẩy lên hàng đợi.</p>
<h3>CQRS</h3>
<p>Tách mô hình ghi và mô hình đọc: dịch vụ phân tích dựng sẵn bảng thống kê theo ngày từ các sự kiện để dashboard đọc nhanh, thay vì tính lại từ log mỗi lần mở trang.</p>`,
    },
    {
      title: 'Container hóa với Docker',
      summary: 'Image, container, Dockerfile nhiều giai đoạn, docker compose và biến môi trường.',
      html: `
<h2>Image và container</h2>
<p><strong>Image</strong> là gói chỉ đọc chứa ứng dụng cùng mọi phụ thuộc; <strong>container</strong> là một tiến trình chạy từ image, cô lập về file hệ thống, mạng và tài nguyên. Nhờ vậy "chạy được trên máy tôi" cũng chạy được trên máy chủ.</p>
<pre><code>FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
CMD ["node", "dist/index.js"]</code></pre>
<h3>Build nhiều giai đoạn</h3>
<p>Giai đoạn build cài công cụ biên dịch; giai đoạn cuối chỉ chép kết quả, giúp image nhỏ và ít lỗ hổng. Thứ tự lệnh COPY ảnh hưởng tới cache: chép <code>package.json</code> và cài thư viện trước, mã nguồn sau.</p>
<h3>docker compose</h3>
<p>File <code>compose.yaml</code> khai báo nhiều dịch vụ (API, PostgreSQL, Redis, RabbitMQ), mạng nội bộ và volume lưu dữ liệu; một lệnh <code>docker compose up</code> dựng cả hệ thống để phát triển.</p>`,
    },
    {
      title: 'Quan sát và vận hành hệ thống',
      summary: 'Log có cấu trúc, metrics, tracing phân tán, health check, cảnh báo và triển khai không gián đoạn.',
      html: `
<h2>Ba trụ cột quan sát</h2>
<ul>
  <li><strong>Log</strong> có cấu trúc (JSON) kèm <code>request_id</code> để lần theo một request qua nhiều dịch vụ.</li>
  <li><strong>Metrics</strong>: số request, độ trễ p95/p99, tỷ lệ lỗi, độ dài hàng đợi; vẽ dashboard và đặt ngưỡng cảnh báo.</li>
  <li><strong>Tracing</strong> phân tán (OpenTelemetry): thấy request đi qua gateway, dịch vụ học vụ, cơ sở dữ liệu tốn bao nhiêu thời gian ở từng bước.</li>
</ul>
<h3>Health check</h3>
<p><em>Liveness</em> cho biết tiến trình còn sống, <em>readiness</em> cho biết đã sẵn sàng nhận request (đã nối được cơ sở dữ liệu). Nền tảng chỉ chuyển traffic tới instance ready.</p>
<h3>Triển khai không gián đoạn</h3>
<p>Rolling update thay dần từng instance; blue-green dựng song song phiên bản mới rồi chuyển traffic một lần; canary chỉ cho một phần nhỏ người dùng dùng thử trước. Migration cơ sở dữ liệu phải tương thích ngược để phiên bản cũ và mới cùng chạy được trong lúc chuyển đổi.</p>`,
    },
  ],
  quizzes: [
    {
      title: 'Kiểm tra 15 phút: Microservices và API Gateway',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Đặc điểm cốt lõi của microservices là gì?', options: ['Dùng chung một cơ sở dữ liệu', 'Các dịch vụ nhỏ triển khai độc lập, sở hữu dữ liệu riêng', 'Viết bằng một ngôn ngữ duy nhất', 'Chạy trong một tiến trình'], answer: 'B', explanation: 'Độc lập triển khai và sở hữu dữ liệu là đặc trưng chính.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Microservices luôn phù hợp hơn monolith cho mọi dự án.', answer: 'false', explanation: 'Đội nhỏ, nghiệp vụ chưa rõ thì monolith thường hợp lý hơn.', topic: 0 },
        { content: 'Gọi qua mạng giữa các dịch vụ cần cơ chế nào để tránh lỗi lan rộng?', options: ['Tăng RAM', 'Timeout, retry và circuit breaker', 'Bỏ kiểm tra lỗi', 'Gộp lại thành monolith'], answer: 'B', explanation: 'Circuit breaker ngắt gọi tới dịch vụ đang lỗi để không kéo sập cả hệ thống.', topic: 0 },
        { content: 'Gateway trả mã nào khi người dùng vượt giới hạn tần suất?', options: ['401', '403', '429', '503'], answer: 'C', explanation: '429 Too Many Requests.', topic: 1 },
        { content: 'Vì sao các dịch vụ tìm nhau bằng tên miền nội bộ thay vì IP cố định?', options: ['Tên miền ngắn hơn', 'Instance có thể được tạo lại với IP mới bất kỳ lúc nào', 'IP không hỗ trợ HTTPS', 'Bắt buộc của HTTP'], answer: 'B', explanation: 'Service discovery qua DNS chịu được việc instance thay đổi.', topic: 1 },
        { type: 'TRUE_FALSE', content: 'Health check giúp gateway loại instance hỏng khỏi danh sách cân bằng tải.', answer: 'true', explanation: 'Instance không trả lời /health bị tạm loại.', topic: 1 },
      ],
    },
    {
      title: 'Kiểm tra: Bất đồng bộ, dữ liệu phân tán và Docker',
      lessons: [2, 4],
      openDay: 34,
      dueDay: 44,
      timeLimit: 20,
      questions: [
        { content: 'Hàng đợi đảm bảo "ít nhất một lần" thì bên nhận cần làm gì?', options: ['Xử lý idempotent, bỏ qua sự kiện trùng', 'Tắt xác nhận', 'Xử lý song song không kiểm tra', 'Xóa hàng đợi'], answer: 'A', explanation: 'Sự kiện có thể đến hai lần nên phải chống xử lý trùng.', topic: 2 },
        { content: 'Vì sao chạy nhiều instance Socket.IO cần Redis adapter?', options: ['Để lưu mật khẩu', 'Để phát sự kiện tới client nối vào instance khác', 'Để nén ảnh', 'Để thay thế cơ sở dữ liệu'], answer: 'B', explanation: 'Pub/sub đồng bộ sự kiện giữa các instance.', topic: 2 },
        { content: 'Outbox pattern giải quyết vấn đề gì?', options: ['Giảm dung lượng log', 'Ghi dữ liệu thành công nhưng phát sự kiện thất bại', 'Tăng tốc truy vấn', 'Mã hóa dữ liệu'], answer: 'B', explanation: 'Sự kiện được ghi cùng giao dịch với dữ liệu rồi mới đẩy lên hàng đợi.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'Saga dùng hành động bù để hoàn tác các bước đã xong khi bước sau thất bại.', answer: 'true', explanation: 'Thay cho giao dịch phân tán.', topic: 3 },
        { content: 'Build nhiều giai đoạn trong Dockerfile mang lại lợi ích gì?', options: ['Image cuối nhỏ hơn, ít công cụ thừa', 'Chạy nhiều container cùng lúc', 'Không cần cài thư viện', 'Tự động mở cổng mạng'], answer: 'A', explanation: 'Chỉ chép kết quả build sang image chạy thật.', topic: 4 },
        { content: 'Vì sao nên COPY package.json và cài thư viện trước khi COPY mã nguồn?', options: ['Bắt buộc theo cú pháp', 'Tận dụng cache: sửa mã không phải cài lại thư viện', 'Để image chạy nhanh hơn', 'Để giảm số tầng'], answer: 'B', explanation: 'Tầng cài thư viện chỉ build lại khi package.json đổi.', topic: 4 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Thiết kế kiến trúc và API Gateway cho hệ thống đặt vé',
      lessonIndex: 1,
      dueDay: 22,
      weight: 15,
      description:
        'Phân tích nghiệp vụ hệ thống đặt vé xem phim, tách thành các dịch vụ theo miền, vẽ sơ đồ kiến trúc và luồng gọi qua API Gateway. Viết gateway đơn giản định tuyến tới 2 dịch vụ mẫu, có giới hạn tần suất và health check. Nộp sơ đồ, mã nguồn và giải thích lựa chọn thiết kế.',
    },
    {
      title: 'Bài tập 2: Docker compose cho hệ thống nhiều dịch vụ',
      lessonIndex: 4,
      dueDay: 46,
      weight: 15,
      description:
        'Container hóa 3 dịch vụ (API, worker xử lý hàng đợi, frontend) cùng PostgreSQL, Redis và RabbitMQ bằng Dockerfile nhiều giai đoạn và docker compose. Worker phải xử lý sự kiện idempotent. Nộp file cấu hình, ảnh chụp các container đang chạy và báo cáo kích thước image trước/sau khi tối ưu.',
    },
  ],
  tasks: ['Phân tích miền nghiệp vụ và tách dịch vụ', 'Viết API Gateway có rate limit', 'Tích hợp RabbitMQ cho sự kiện đặt vé', 'Viết Dockerfile nhiều giai đoạn', 'Cấu hình docker compose và health check', 'Viết báo cáo kiến trúc nhóm'],
  chat: [
    'Mọi người tách dịch vụ thanh toán riêng hay gộp với đặt vé?',
    'Mình tách riêng, thanh toán cần mở rộng và bảo mật riêng.',
    'Rate limit làm token bucket hay sliding window vậy?',
    'Token bucket dễ làm hơn, lưu trong Redis là đủ.',
    'Worker của mình bị xử lý trùng sự kiện khi restart RabbitMQ.',
    'Lưu event_id đã xử lý vào bảng riêng rồi check trước khi xử lý nha.',
    'Image Node của mình 1.2GB, giảm sao mọi người?',
    'Dùng alpine với multi-stage, mình còn khoảng 180MB.',
    'Compose chạy lên nhưng API không nối được Postgres.',
    'Đổi host thành tên service trong compose, đừng dùng localhost nha.',
  ],
};
