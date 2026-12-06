# API Gateway (`services/api-gateway`)

Cổng vào duy nhất của hệ thống. Web (Next.js), app mobile (Expo) và script đều gọi vào Gateway. Gateway quyết định request thuộc microservice nào, giới hạn tần suất, gắn danh tính người gọi rồi chuyển tiếp (reverse proxy), kể cả WebSocket của Socket.IO và luồng SSE của AI Tutor.

| Mục | Giá trị |
| --- | --- |
| Package | `@khoaluanlms/api-gateway` |
| Công nghệ | Node.js 20, Express 4, `http`/`https` thuần để proxy, `ioredis`, `jsonwebtoken`, `helmet`, `cors` |
| Cổng mặc định | `8080` (`GATEWAY_PORT` hoặc `PORT`) |
| Phụ thuộc hạ tầng | Redis (đếm rate limit). Mất Redis thì Gateway vẫn chạy, đếm tạm bằng bộ nhớ |
| Database | Không dùng |

## 1. Cấu trúc thư mục

| File | Vai trò |
| --- | --- |
| `src/index.ts` | Khởi động server, kết nối Redis, in bảng upstream, xử lý `SIGINT`/`SIGTERM` |
| `src/app.ts` | Dựng Express app: health check, đổi upstream nóng, rate limiter, proxy, nâng cấp WebSocket |
| `src/config.ts` | Đọc biến môi trường (`.env` gốc monorepo và `.env` riêng), tách danh sách URL upstream |
| `src/router.ts` | Bảng định tuyến đường dẫn → service, đường dẫn upstream và nhóm rate limit |
| `src/load-balancer.ts` | Cân bằng tải Round-Robin + Least-Active, ngắt mạch thụ động (passive circuit breaker) |
| `src/rate-limit.ts` | Giới hạn tần suất theo nhóm, lưu trên Redis, tự chuyển sang bộ nhớ khi Redis lỗi |
| `src/security.ts` | `helmet`, CORS, gắn `X-Request-Id`, giải mã JWT để lấy danh tính |
| `src/proxy.ts` | Chuyển tiếp HTTP (REST, SSE, multipart) và WebSocket upgrade, thử lại instance khác khi lỗi |
| `src/*.test.ts` | Unit test (load balancer, rate limit, router, security) và integration test toàn Gateway |

## 2. Luồng xử lý một request

```
Client ──► helmet + CORS ──► gắn X-Request-Id, giải mã JWT
       ──► /health, /api/health/services, PUT /api/gateway/upstreams/:service (Gateway tự trả lời)
       ──► Rate limiter (theo nhóm của route)
       ──► resolveRoute() ──► LoadBalancer.selectTarget() ──► proxy tới microservice
                                    ▲ lỗi kết nối + method an toàn: thử instance khác trong pool
```

1. **Bảo mật**: `helmet` (cho phép `cross-origin` resource để ảnh/tệp hiển thị được ở web khác origin) và CORS. Request không có header `Origin` (app mobile, curl, service gọi nhau) luôn được nhận. Request từ trình duyệt phải có origin trong `CORS_ORIGINS`. Để trống biến này thì chỉ nhận `localhost` và IP mạng nội bộ (`10.x`, `192.168.x`, `172.16–31.x`).
2. **Ngữ cảnh**: dùng lại `X-Request-Id` client gửi lên hoặc tạo UUID mới, trả về trong response. Nếu có `Authorization: Bearer <jwt>` hợp lệ (ký bằng `JWT_SECRET`), Gateway lấy `userId` (`id` / `userId` / `sub`), `role`, `email`. Token sai hoặc hết hạn không bị chặn ở đây: header vẫn được chuyển nguyên để microservice trả đúng `401`/`403`.
3. **Rate limit** (mục 4).
4. **Proxy**: chọn instance bằng load balancer rồi chuyển tiếp. Header gửi xuống service gồm `X-Forwarded-For/Proto/Host`, `X-Request-Id` và `X-User-Id`, `X-User-Role` khi đã giải mã được JWT. Response trả về có thêm `X-Gateway-Service`, và ngoài production có thêm `X-Gateway-Target`. Với `text/event-stream`, Gateway tắt buffer (`X-Accel-Buffering: no`) để token AI Tutor chảy liên tục.
5. **Lỗi**: không khớp route → `404 ROUTE_NOT_FOUND`. Không kết nối được service → `503` với mã `LMS_UNAVAILABLE` / `COLLAB_UNAVAILABLE` / `ANALYTICS_UNAVAILABLE` / `AI_UNAVAILABLE` kèm câu báo tiếng Việt. Quá thời gian `GATEWAY_PROXY_TIMEOUT_MS` (mặc định 120 giây) cũng tính là lỗi kết nối.

## 3. Bảng định tuyến (`router.ts`)

Thứ tự kiểm tra từ trên xuống, khớp quy tắc đầu tiên thì dừng.

| Đường dẫn từ client | Service | Đường dẫn upstream | Nhóm rate limit |
| --- | --- | --- | --- |
| `/socket.io/*` | collab | giữ nguyên | không giới hạn |
| `/__debug/query-count[/lms\|/collab\|/analytics]` | lms / collab / analytics | `/__debug/query-count` | không giới hạn |
| `/api/health`, `/api/health/lms` | lms | `/api/health` | không giới hạn |
| `/api/collab/health`, `/api/health/collab` | collab | `/health` | không giới hạn |
| `/api/analytics/health`, `/api/health/analytics` | analytics | `/health` | không giới hạn |
| `/api/ai/health`, `/api/health/ai` | ai | `/health` | không giới hạn |
| `/api/workspaces/*`, `/api/conversations/*` | collab | giữ nguyên | general |
| `/api/collab/upload/*` | collab | `/api/upload/*` | upload |
| `/api/collab/*` | collab | `/api/*` | general |
| `/api/analytics/*` | analytics | giữ nguyên | general |
| `/api/ai/*` | ai | giữ nguyên | ai |
| `/internal/*` | ai | giữ nguyên | không giới hạn |
| `/api/auth/login`, `register`, `register/verify`, `register/resend-otp`, `forgot-password`, `reset-password`, `first-login/send-otp`, `first-login/verify-otp` | lms | giữ nguyên | auth |
| `/api/upload/*` (trừ `/api/upload/download`), `/api/quizzes/parse-file`, `/api/quiz-templates/import-xml` | lms | giữ nguyên | upload |
| `/api/*` còn lại (courses, lessons, quizzes, assignments, grades, calendar, notifications, admin…) | lms | giữ nguyên | general |

## 4. Giới hạn tần suất (`rate-limit.ts`)

- Cửa sổ cố định `GATEWAY_RATE_LIMIT_WINDOW_SECONDS` (mặc định 60 giây), đếm bằng `INCR` + `EXPIRE` trên Redis.
- Hạn mức mỗi cửa sổ:

  | Nhóm | Biến | Mặc định |
  | --- | --- | --- |
  | general | `GATEWAY_RATE_LIMIT_MAX` | 600 |
  | auth | `GATEWAY_RATE_LIMIT_AUTH_MAX` | 60 |
  | ai | `GATEWAY_RATE_LIMIT_AI_MAX` | 120 |
  | upload | `GATEWAY_RATE_LIMIT_UPLOAD_MAX` | 40 |

- Đối tượng đếm: nhóm `auth` luôn đếm theo IP để chống dò mật khẩu. Các nhóm khác đếm theo `userId` nếu đã đăng nhập, chưa thì theo IP.
- Mỗi response có `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. Vượt hạn mức thì trả `429` với `code: RATE_LIMITED`, `retryAfterSeconds` và header `Retry-After`.
- Redis chưa sẵn sàng hoặc lỗi thì chuyển sang đếm trong bộ nhớ của tiến trình (fail-open), không chặn người dùng.
- Tự tắt khi `NODE_ENV=test`, `QUERY_STATS=1` hoặc `GATEWAY_RATE_LIMIT_DISABLED=1` (phục vụ test và đo hiệu năng). Đặt `GATEWAY_RATE_LIMIT_ENABLED=1` để ép bật.

## 5. Cân bằng tải (`load-balancer.ts`)

- Mỗi service có một pool URL, khai báo bằng danh sách cách nhau dấu phẩy (`LMS_SERVICE_URLS=http://a:4000,http://b:4000`).
- Chọn instance: xoay vòng Round-Robin trong các instance khỏe. Nếu hai instance khỏe chênh nhau số request đang xử lý thì ưu tiên instance rảnh hơn (Least-Active).
- Ngắt mạch thụ động: một instance lỗi kết nối (mặc định 1 lần) bị đánh dấu không khỏe trong 15 giây, sau đó tự mở lại để thử (half-open). Nếu cả pool đều đang bị đánh dấu thì vẫn chọn theo vòng tròn để service tự hồi phục ngay khi bật lại.
- Thử lại: chỉ với `GET`, `HEAD`, `OPTIONS`, và chỉ khi pool còn instance chưa thử trong cùng request. `POST`/`PUT`/`DELETE` không thử lại để tránh ghi trùng dữ liệu.
- WebSocket upgrade (`/socket.io`) cũng đi qua load balancer tới pool `collab`.

## 6. Endpoint riêng của Gateway

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/health`, `/api/gateway/health` | Trạng thái Gateway, cấu hình rate limit, Redis đã kết nối chưa, snapshot từng instance (khỏe, số request, số lỗi, độ trễ gần nhất) |
| `GET` | `/api/health/services` | Gọi health check của cả 4 service (timeout 3 giây, thử lần lượt các instance trong pool). Trả `status: ok` nếu tất cả khỏe, ngược lại `degraded` |
| `PUT` | `/api/gateway/upstreams/:service` | Chỉ `ADMIN`. Body `{ "urls": [...] }` hoặc `{ "url": "..." }`. Đổi nóng pool của `lms` / `collab` / `analytics` / `ai` mà không cần khởi động lại, dùng khi chuyển `ai-service` sang máy khác (ví dụ laptop qua tunnel). Thay đổi mất khi Gateway khởi động lại |

## 7. Biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `GATEWAY_PORT` / `PORT` | `8080` | Cổng lắng nghe |
| `JWT_SECRET` | rỗng | Dùng để giải mã JWT. Phải giống `lms-api`. Thiếu thì Gateway không nhận diện được user (rate limit chỉ theo IP, API admin của Gateway bị từ chối) |
| `REDIS_URL` | `redis://localhost:6379` | Redis cho rate limit. Trên Railway thêm `?family=0` để `ioredis` đi được mạng nội bộ IPv6 |
| `CORS_ORIGINS` | rỗng | Danh sách origin web, cách nhau dấu phẩy, hoặc `*` |
| `LMS_SERVICE_URLS` / `LMS_SERVICE_URL` | `http://127.0.0.1:${LMS_PORT:-4000}` | Pool `lms-api` |
| `COLLAB_SERVICE_URLS` / `COLLAB_SERVICE_URL` | `http://127.0.0.1:${COLLAB_PORT:-5002}` | Pool `collab-service` |
| `ANALYTICS_SERVICE_URLS` / `ANALYTICS_SERVICE_URL` | `http://127.0.0.1:${ANALYTICS_PORT:-5003}` | Pool `analytics-service` |
| `AI_SERVICE_URLS` / `AI_SERVICE_URL` | `http://127.0.0.1:${AI_SERVICE_PORT:-8000}` | Pool `ai-service` |
| `GATEWAY_PROXY_TIMEOUT_MS` | `120000` (tối thiểu 5000) | Thời gian chờ tối đa một request upstream |
| `GATEWAY_RATE_LIMIT_*` | xem mục 4 | Cấu hình rate limit |

## 8. Chạy, kiểm thử, triển khai

```powershell
npm run dev:gateway          # tsx watch, cổng 8080
npm run build:gateway        # tsc → dist/
npm run start:gateway        # node dist/index.js
npm test --workspace=services/api-gateway
```

- Test dùng `node --test` trên bản build: `load-balancer`, `rate-limit`, `router`, `security` và `gateway.integration` (dựng upstream giả để kiểm tra proxy, thử lại và lỗi 503).
- Triển khai trên Railway: Root Directory để `/` (cả monorepo), build `npm run build:gateway`, start `npm run start:gateway`. Đây là service duy nhất cần public domain. Các biến `*_SERVICE_URLS` trỏ tới domain nội bộ của từng service (`http://<tên-service>.railway.internal:<cổng>`). Web trên Vercel và app mobile trỏ `NEXT_PUBLIC_GATEWAY_URL` / `EXPO_PUBLIC_GATEWAY_URL` về domain này.
