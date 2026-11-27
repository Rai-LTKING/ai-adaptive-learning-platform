# HƯỚNG DẪN DEPLOY TOÀN BỘ HỆ THỐNG CHỈ VỚI $5/THÁNG (HYBRID CLOUD)

Tài liệu này hướng dẫn từng bước triển khai toàn bộ hệ thống **Smart LMS (Web + Mobile + API Gateway + 4 Microservices + 4 Databases/Brokers + Model Embedding 4GB `multilingual-e5-large`)** theo kiến trúc **Hybrid Cloud tối ưu chi phí**:

- **Vercel ($0 - Free)**: Chạy `apps/web` (Next.js 14) tốc độ cao, CDN toàn cầu.
- **Hugging Face Spaces ($0 - Free 16GB RAM + 2 vCPU)**: Chạy `services/ai-service` (gánh trọn model `intfloat/multilingual-e5-large` ~4GB và mô hình dự báo nguy cơ OULAD mà không tốn 1 xu RAM của Railway).
- **Qdrant Cloud ($0 - Free 1GB RAM + 4GB Disk vĩnh viễn)**: Chạy cơ sở dữ liệu Vector `lms_chunks` có sẵn HTTPS & API Key.
- **Railway Hobby Plan ($5/tháng, khóa trần $5)**: Chạy `PostgreSQL`, `Redis`, `RabbitMQ` và 4 Node.js services (`lms-api`, `collab-service`, `analytics-service`, `api-gateway`). Tổng RAM chỉ ~0.75 GB, kết hợp **App Sleeping** giúp chạy cả tháng không bao giờ vượt quá $5.

```mermaid
flowchart LR
  subgraph Users["Người dùng"]
    Browser["Web Browser"]
    Mobile["App Mobile (Expo)"]
  end

  subgraph Vercel["Vercel ($0 Free)"]
    Web["apps/web (Next.js 14)"]
  end

  subgraph Railway["Railway Hobby ($5 Hard Limit)"]
    GW["api-gateway (Public HTTPS)"]
    LMS["lms-api (Private)"]
    CO["collab-service (Private WS)"]
    AN["analytics-service (Private)"]
    PG[("PostgreSQL")]
    RD[("Redis")]
    MQ[("RabbitMQ")]
  end

  subgraph HF["Hugging Face Spaces ($0 - 16GB RAM)"]
    AI["ai-service (Docker :7860 + e5-large 4GB)"]
  end

  subgraph QC["Qdrant Cloud ($0 - 1GB Free)"]
    QD[("Qdrant Vector DB")]
  end

  Browser --> Web
  Web & Mobile -->|"HTTPS + WSS"| GW
  GW -->|"Private Network"| LMS & CO & AN
  GW -->|"HTTPS + SSE"| AI
  LMS & CO & AN --> PG & RD & MQ
  AI -->|"TCP Proxy"| PG & RD & MQ
  AI -->|"HTTPS + API Key"| QD
```

---

## BƯỚC 0. Chuẩn bị 3 chuỗi khóa bảo mật dùng chung

Mở Terminal trên máy tính, chạy lệnh sau 3 lần để lấy 3 chuỗi ngẫu nhiên (lưu ra Notepad để lát dán vào Railway và Hugging Face):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Đặt tên cho 3 chuỗi đó là:
1. `JWT_SECRET` = `<chuỗi 1>`
2. `JWT_REFRESH_SECRET` = `<chuỗi 2>`
3. `INTERNAL_SERVICE_TOKEN` = `<chuỗi 3>`

---

## BƯỚC 1. Tạo Qdrant Vector DB miễn phí ($0) trên Qdrant Cloud

*(Đặt Qdrant trên Qdrant Cloud giúp bạn tiết kiệm thêm ~150MB RAM trên Railway và có sẵn HTTPS + API Key cho Hugging Face Spaces gọi sang cực nhanh).*

1. Đăng nhập [https://cloud.qdrant.io](https://cloud.qdrant.io) (bằng GitHub/Google).
2. Chọn **Clusters** ➔ **Create** ➔ chọn gói **Free Tier (0$ - 1GB RAM)** ➔ tạo Cluster.
3. Sau khi tạo xong, vào mục **API Keys** ➔ bấm **Create API Key** và lưu lại 2 thông số:
   - `QDRANT_URL`: dạng `https://xxxxxxxx-xxxx.aws.cloud.qdrant.io:6333`
   - `QDRANT_API_KEY`: `<mã key vừa tạo>`

---

## BƯỚC 2. Thiết lập Railway ($5) & Khóa trần chi phí không bao giờ lố tiền

1. Đăng nhập [https://railway.com](https://railway.com) bằng tài khoản GitHub (chứa repo `ai-adaptive-learning-platform`) và nâng cấp gói **Hobby ($5/month — tặng sẵn $5 Usage Credit)**.
2. **KHÓA TRẦN $5 NGAY LẬP TỨC**:
   - Vào **Account Settings** (góc trên phải) ➔ tab **Usage** (hoặc **Billing**) ➔ mục **Usage Limits**.
   - Bật **Hard Limit** và nhập **`5`** ($5.00) ➔ bấm **Save**. *(Từ lúc này Railway cam kết không bao giờ trừ quá $5)*.
3. Bấm **New Project** ➔ **Empty Project** (đặt tên `smart-lms`).

### 2.1. Tạo 3 cơ sở dữ liệu hạ tầng trên Railway (1-Click)

Trong giao diện Project trên Railway:
1. **PostgreSQL**: Bấm **+ Create** ➔ **Database** ➔ **Add PostgreSQL**.
   - Bấm vào card `Postgres` ➔ tab **Settings** ➔ mục **Networking** ➔ đảm bảo đã có **TCP Proxy** (Railway thường bật sẵn, lưu lại biến `DATABASE_PUBLIC_URL` để lát dùng cho Hugging Face và seed dữ liệu).
2. **Redis**: Bấm **+ Create** ➔ **Database** ➔ **Add Redis**.
   - Vào tab **Settings** ➔ **Networking** ➔ bật **TCP Proxy** cho cổng `6379` (sẽ sinh ra `REDIS_PUBLIC_URL`).
3. **RabbitMQ**: Bấm **+ Create** ➔ **Template** ➔ gõ tìm `RabbitMQ` (chọn template chính chủ RabbitMQ) **HOẶC** chọn **Docker Image** và nhập `rabbitmq:3-management-alpine`.
   - Nếu tạo bằng Docker Image `rabbitmq:3-management-alpine`:
     - Tab **Variables**: thêm:
       ```env
       RABBITMQ_DEFAULT_USER=lms_mq
       RABBITMQ_DEFAULT_PASS=MatKhauRabbitMqManh123
       ```
     - Tab **Settings** ➔ **Networking** ➔ **TCP Proxy** ➔ nhập cổng **`5672`** (Railway sẽ cấp 1 địa chỉ kiểu `monorail.proxy.rlwy.net:39124`).
     - Khi đó:
       - URL nội bộ (cho các Node service trên Railway): `amqp://lms_mq:MatKhauRabbitMqManh123@${{RabbitMQ.RAILWAY_PRIVATE_DOMAIN}}:5672`
       - URL công khai (cho `ai-service` trên Hugging Face): `amqp://lms_mq:MatKhauRabbitMqManh123@<domain-tcp-proxy>:<port-tcp-proxy>`

### 2.2. Đặt Shared Variables (Biến dùng chung toàn Project Railway)

Trong Project Railway, bấm **Project Settings** (biểu tượng bánh răng góc phải) ➔ **Shared Variables** ➔ thêm các biến sau rồi tick **Share with all services**:

```env
NODE_ENV=production
JWT_SECRET=<chuỗi 1 ở Bước 0>
JWT_REFRESH_SECRET=<chuỗi 2 ở Bước 0>
INTERNAL_SERVICE_TOKEN=<chuỗi 3 ở Bước 0>
ADMIN_SECRET_KEY=KhoaLuanAdmin@2026
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
COLLAB_SYNC_REDIS_URL=${{Redis.REDIS_URL}}
RABBITMQ_URL=amqp://lms_mq:MatKhauRabbitMqManh123@${{RabbitMQ.RAILWAY_PRIVATE_DOMAIN}}:5672
CORS_ORIGINS=*
```
*(Ghi chú: Tạm để `CORS_ORIGINS=*` lúc mới dựng, sau khi có domain Vercel ở Bước 4 bạn đổi thành `https://ten-web-cua-ban.vercel.app` để bảo mật chuẩn).*
*(Nếu bạn cũng dùng Cloudinary upload file/ảnh hoặc Gmail SMTP gửi OTP, thêm luôn `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` vào Shared Variables này).*

---

## BƯỚC 3. Deploy `ai-service` (Model 4GB `e5-large`) lên Hugging Face Spaces ($0 - 16GB RAM)

1. Đăng nhập [https://huggingface.co](https://huggingface.co) ➔ bấm avatar góc phải ➔ **New Space**:
   - **Space name**: `smart-lms-ai`
   - **Select the Space SDK**: chọn **Docker** ➔ chọn mẫu **Blank**.
   - **Space hardware**: giữ mặc định **CPU basic · 2 vCPU · 16 GB · FREE**.
   - **Visibility**: chọn **Public** (gói Free bắt buộc Public code, nhưng toàn bộ API key nằm an toàn tuyệt đối trong mục **Secrets** ẩn!).
   - Bấm **Create Space**.
2. Vào tab **Settings** của Space vừa tạo ➔ kéo xuống mục **Variables and secrets** ➔ bấm **New secret** để thêm lần lượt các khóa sau (lấy URL Public TCP Proxy từ Railway ở Bước 2.1):
   - `DATABASE_URL` = `<giá trị DATABASE_PUBLIC_URL của Postgres trên Railway>`
   - `COLLAB_SYNC_REDIS_URL` = `<giá trị REDIS_PUBLIC_URL của Redis trên Railway>`
   - `RABBITMQ_URL` = `amqp://lms_mq:MatKhauRabbitMqManh123@<domain-tcp-proxy-rabbitmq>:<port-tcp-proxy>`
   - `QDRANT_URL` = `<QDRANT_URL từ Bước 1>`
   - `QDRANT_API_KEY` = `<QDRANT_API_KEY từ Bước 1>`
   - `JWT_SECRET` = `<chuỗi 1 ở Bước 0>`
   - `INTERNAL_SERVICE_TOKEN` = `<chuỗi 3 ở Bước 0>`
   - `LLM_BASE_URL` = `https://gcli.ggchan.dev/v1`
   - `PROXY_API_KEY` = `<key proxy LLM của bạn>`
   - `LLM_MODEL_CHAT` = `pg-gemini-3.8-flash`
   - `LLM_MODEL_FAST` = `pg-gemini-3.8-flash`
   - `CORS_ORIGINS` = `*`
3. Lấy **Access Token** của Hugging Face:
   - Vào [https://huggingface.co/settings/tokens](https://huggingface.co/settings/tokens) ➔ **Create new token** ➔ chọn loại **Write** ➔ Copy mã `hf_...`.
4. Tại thư mục gốc của project trên máy tính của bạn, chạy **đúng 1 lệnh duy nhất** đã được viết sẵn:

   ```bash
   npm run deploy:hf -- https://huggingface.co/spaces/<ten-tai-khoan-hf>/smart-lms-ai
   ```
   *(Khi Git hỏi Username thì nhập tên tài khoản Hugging Face, khi hỏi Password thì dán mã `hf_...` vừa tạo).*

5. Chờ khoảng 5–8 phút để Hugging Face build Docker image và tải sẵn model 4GB `multilingual-e5-large`. Khi trạng thái Space hiện màu xanh **`Running`**, URL trực tiếp của `ai-service` sẽ là:
   - `https://<ten-tai-khoan-hf>-smart-lms-ai.hf.space`
   - Mở thử `https://<ten-tai-khoan-hf>-smart-lms-ai.hf.space/health` trên trình duyệt ➔ thấy `"status": "ok"` là thành công mỹ mãn!

---

## BƯỚC 4. Deploy 4 Node.js Microservices lên Railway

Quay lại Project trên Railway, chúng ta tạo lần lượt 4 service từ cùng GitHub repo `ai-adaptive-learning-platform`.

> [!IMPORTANT]
> **Lưu ý cực kỳ quan trọng cho Monorepo trên Railway**:
> Ở cả 4 service bên dưới, mục **Root Directory** trong Settings **PHẢI ĐỂ TRỐNG (`/`)** để trình build đọc được thư mục `packages/*` ở gốc dự án!

### 4.1. Service 1: `lms-api`
1. Bấm **+ Create** ➔ **GitHub Repo** ➔ chọn `ai-adaptive-learning-platform` ➔ đổi tên service thành `lms-api`.
2. Vào tab **Variables** ➔ bấm **Add All Shared Variables**, và thêm biến riêng:
   ```env
   PORT=4000
   ```
3. Vào tab **Settings**:
   - **Build** ➔ **Custom Build Command**: `npm run build:api`
   - **Deploy** ➔ **Custom Start Command**: `npm run start:api`
   - **Deploy** ➔ bật nút **Enable Serverless (App Sleeping)** *(tự ngủ khi không dùng để tiết kiệm RAM)*.
   - *Không cần bật Public Domain (vì chỉ nhận gọi nội bộ từ `api-gateway`).*

### 4.2. Service 2: `collab-service`
1. Bấm **+ Create** ➔ **GitHub Repo** ➔ chọn `ai-adaptive-learning-platform` ➔ đổi tên thành `collab-service`.
2. Vào tab **Variables** ➔ bấm **Add All Shared Variables**, thêm:
   ```env
   PORT=5002
   ```
3. Vào tab **Settings**:
   - **Custom Build Command**: `npm run build:collab`
   - **Custom Start Command**: `npm run start:collab`
   - Bật **Enable Serverless (App Sleeping)**.

### 4.3. Service 3: `analytics-service`
1. Bấm **+ Create** ➔ **GitHub Repo** ➔ chọn `ai-adaptive-learning-platform` ➔ đổi tên thành `analytics-service`.
2. Vào tab **Variables** ➔ bấm **Add All Shared Variables**, thêm:
   ```env
   PORT=5003
   AI_SERVICE_INTERNAL_URL=https://<ten-tai-khoan-hf>-smart-lms-ai.hf.space
   ```
3. Vào tab **Settings**:
   - **Custom Build Command**: `npm run build:analytics`
   - **Custom Start Command**: `npm run start:analytics`
   - Bật **Enable Serverless (App Sleeping)**.

### 4.4. Service 4: `api-gateway` (Cổng Public duy nhất cho cả Web & Mobile)
1. Bấm **+ Create** ➔ **GitHub Repo** ➔ chọn `ai-adaptive-learning-platform` ➔ đổi tên thành `api-gateway`.
2. Vào tab **Variables** ➔ bấm **Add All Shared Variables**, và thêm 4 dòng định tuyến nội bộ:
   ```env
   PORT=8080
   LMS_SERVICE_URLS=http://${{lms-api.RAILWAY_PRIVATE_DOMAIN}}:4000
   COLLAB_SERVICE_URLS=http://${{collab-service.RAILWAY_PRIVATE_DOMAIN}}:5002
   ANALYTICS_SERVICE_URLS=http://${{analytics-service.RAILWAY_PRIVATE_DOMAIN}}:5003
   AI_SERVICE_URLS=https://<ten-tai-khoan-hf>-smart-lms-ai.hf.space
   ```
3. Vào tab **Settings**:
   - **Custom Build Command**: `npm run build:gateway`
   - **Custom Start Command**: `npm run start:gateway`
   - **Networking** ➔ **Public Networking** ➔ bấm **Generate Domain** (chọn port `8080`).
   - Railway sẽ cấp cho bạn 1 link HTTPS dạng: `https://api-gateway-production-xxxx.up.railway.app`.
   - Mở thử `https://api-gateway-production-xxxx.up.railway.app/api/health/services` trên trình duyệt: thấy cả 4 dịch vụ `lms`, `collab`, `analytics`, `ai` đều báo `"ok": true`!

---

## BƯỚC 5. Đẩy bảng Database & Dữ liệu mẫu lên Cloud (Chạy 1 lần từ máy bạn)

Trên máy tính cá nhân của bạn, mở PowerShell tại thư mục gốc dự án, thay `<DATABASE_PUBLIC_URL>` bằng URL Public của Postgres trên Railway và chạy:

```powershell
# 1. Đẩy toàn bộ 56 bảng Prisma lên PostgreSQL trên Railway
$env:DATABASE_URL="<DATABASE_PUBLIC_URL>"
npm run db:push

# 2. Tạo tài khoản Admin, Giảng viên, Sinh viên và khóa học gốc
npm run db:seed

# 3. (Tùy chọn) Tạo 36 sinh viên + dữ liệu học tập 6 tuần + nạp chỉ mục vào Qdrant Cloud
$env:QDRANT_URL="<QDRANT_URL>"
$env:QDRANT_API_KEY="<QDRANT_API_KEY>"
$env:AI_SERVICE_INTERNAL_URL="https://<ten-tai-khoan-hf>-smart-lms-ai.hf.space"
$env:INTERNAL_SERVICE_TOKEN="<chuỗi 3 ở Bước 0>"
npm run seed:sample

# 4. Nạp 5 mẫu đề thi XML vào Ngân hàng đề
$env:API_BASE_URL="https://api-gateway-production-xxxx.up.railway.app/api"
npm run seed:quiz-templates
```

---

## BƯỚC 6. Deploy Web (`apps/web`) lên Vercel ($0) & Kết nối Mobile

### 6.1. Deploy Web lên Vercel
1. Đăng nhập [https://vercel.com](https://vercel.com) bằng GitHub ➔ bấm **Add New...** ➔ **Project** ➔ chọn repo `ai-adaptive-learning-platform`.
2. Cấu hình trên màn hình Import của Vercel:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: bấm **Edit** ➔ giữ ở thư mục `apps/web`.
   - Mở rộng mục **Build and Output Settings**:
     - **Install Command** (bật Override): `cd ../.. && npm install`
     - **Build Command** (bật Override): `cd ../.. && npm run build:packages && npm run build --workspace=apps/web`
3. Mở mục **Environment Variables**, thêm 2 biến:
   ```env
   NEXT_PUBLIC_GATEWAY_URL=https://api-gateway-production-xxxx.up.railway.app
   NEXT_PUBLIC_DEMO=1
   ```
4. Bấm **Deploy**! Sau ~2 phút bạn có ngay địa chỉ `https://ten-du-an.vercel.app`.
5. *(Hoàn tất bảo mật)*: Quay lại **Shared Variables** trên Railway và **Secrets** trên Hugging Face Space, đổi `CORS_ORIGINS` thành `https://ten-du-an.vercel.app` để chỉ cho phép domain Web của bạn gọi từ trình duyệt (App Mobile vẫn gọi bình thường vì không gửi browser Origin).

### 6.2. Kết nối App Mobile (`apps/mobile`) không cần cùng Wi-Fi
Mở file `apps/mobile/.env`, đổi thành:

```env
EXPO_PUBLIC_USE_MOCK=0
EXPO_PUBLIC_GATEWAY_URL=https://api-gateway-production-xxxx.up.railway.app
```
*(Xóa hoặc comment các dòng `EXPO_PUBLIC_API_URL`, `COLLAB_URL`, `ANALYTICS_URL`, `AI_URL` cũ để Mobile tự động đi qua HTTPS của `api-gateway`).*

Giờ đây khi đi bảo vệ khóa luận:
- Điện thoại của bạn hoặc điện thoại của Giảng viên chấm thi dùng **4G bất kỳ** quét Expo Go (hoặc cài file `.apk`) đều đăng nhập, chat nhóm realtime và hỏi AI Tutor mượt mà!
- Nếu trong buổi bảo vệ, Proxy LLM hết hạn mức hoặc Hugging Face Space bảo trì: mở trang Web `/admin` ➔ tab **AI**, đổi trực tiếp **Proxy Key / Model** hoặc trỏ **AI Server Endpoint** về Cloudflare Tunnel trên laptop của bạn chỉ trong **3 giây**!
