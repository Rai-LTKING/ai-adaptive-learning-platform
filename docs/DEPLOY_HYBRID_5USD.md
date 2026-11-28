# HƯỚNG DẪN DEPLOY TOÀN BỘ HỆ THỐNG CHỈ VỚI $5/THÁNG (RAILWAY + VERCEL + QDRANT CLOUD)

Tài liệu này là quy trình triển khai thực chiến, đã kiểm chứng 100% cho toàn bộ nền tảng **Smart LMS (Web + Mobile + API Gateway + 4 Microservices + 4 Databases/Brokers)** với tổng chi phí **đúng $5/tháng**:

- **Vercel ($0 - Free)**: Chạy `apps/web` (Next.js 14) tốc độ cao, HTTPS tự động.
- **Qdrant Cloud ($0 - Free 1GB RAM + 4GB Disk vĩnh viễn)**: Chạy Vector DB phục vụ RAG & Semantic Search (có sẵn HTTPS + API Key).
- **Railway Hobby Plan ($5/tháng — khóa trần $5)**: Chạy gọn toàn bộ Backend trong **1 Project duy nhất**:
  - 3 Hạ tầng: `PostgreSQL`, `Redis`, `RabbitMQ`
  - 4 Node.js Services: `lms-api`, `collab-service`, `analytics-service`, `api-gateway`
  - 1 Python AI Service: `ai-service` (chạy **FastEmbed ONNX CPU** với model đa ngôn ngữ `paraphrase-multilingual-MiniLM-L12-v2`, chỉ chiếm **~400 MB RAM**, nhẹ và phản hồi nhanh!).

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
    GW["api-gateway (Public HTTPS :8080)"]
    LMS["lms-api (Private :4000)"]
    CO["collab-service (Private WS :5002)"]
    AN["analytics-service (Private :5003)"]
    AI["ai-service (Private :8000 · FastEmbed ONNX)"]
    PG[("PostgreSQL")]
    RD[("Redis")]
    MQ[("RabbitMQ")]
  end

  subgraph QC["Qdrant Cloud ($0 - 1GB Free)"]
    QD[("Qdrant Vector DB")]
  end

  Browser --> Web
  Web & Mobile -->|"HTTPS + WSS"| GW
  GW -->|"Private Network (*.railway.internal)"| LMS & CO & AN & AI
  LMS & CO & AN & AI --> PG & RD & MQ
  AI -->|"HTTPS + API Key"| QD
```

---

## BƯỚC 0. Tạo 3 chuỗi khóa bảo mật dùng chung

Mở Terminal trên máy tính, chạy lệnh sau **3 lần** để lấy 3 chuỗi ngẫu nhiên (lưu ra Notepad để lát dán vào Railway):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Ghi chú lại:
1. `JWT_SECRET` = `<chuỗi 1>`
2. `JWT_REFRESH_SECRET` = `<chuỗi 2>`
3. `INTERNAL_SERVICE_TOKEN` = `<chuỗi 3>`

---

## BƯỚC 1. Tạo Qdrant Vector DB miễn phí ($0) trên Qdrant Cloud

1. Đăng nhập [https://cloud.qdrant.io](https://cloud.qdrant.io) (bằng GitHub/Google).
2. Vào **Clusters** ➔ **Create** ➔ chọn **Free Tier ($0 - 1GB RAM)** ➔ tạo Cluster.
3. Vào mục **API Keys** ➔ bấm **Create API Key** và lưu lại 2 thông số:
   - `QDRANT_URL`: dạng `https://xxxxxxxx-xxxx.aws.cloud.qdrant.io:6333`
   - `QDRANT_API_KEY`: `<mã key vừa tạo>`

---

## BƯỚC 2. Dựng 3 Hạ tầng & Shared Variables trên Railway ($5)

1. Đăng nhập [https://railway.com](https://railway.com) bằng GitHub và nâng cấp gói **Hobby ($5/tháng — tặng sẵn $5 Usage Credit)**.
2. **KHÓA TRẦN CHI PHÍ $5 NGAY**:
   - Vào **Account Settings** ➔ **Usage** ➔ **Usage Limits** ➔ bật **Hard Limit** nhập **`5`** ➔ **Save**. *(Cam kết không bao giờ bị trừ quá $5).*
3. Tạo **New Project** ➔ **Empty Project** (đặt tên `smart-lms`).

### 2.1. Tạo 3 Database/Broker (1-Click trên Canvas)
Bấm **+ Create** tạo lần lượt 3 card:
1. **PostgreSQL**: chọn **Database** ➔ **Add PostgreSQL**.
2. **Redis**: chọn **Database** ➔ **Add Redis**.
3. **RabbitMQ**: bấm **+ Create** ➔ gõ **`Template`** (bấm chọn dòng **Template**) ➔ gõ tiếp **`RabbitMQ`** ➔ chọn **RabbitMQ** chính chủ ➔ **Deploy**.

> [!WARNING]
> **Không sửa `RABBITMQ_DEFAULT_USER` / `RABBITMQ_DEFAULT_PASS` sau khi RabbitMQ đã chạy lần đầu!**
> RabbitMQ chỉ đọc user/password lúc ổ đĩa Volume còn trống; nếu sửa sau sẽ bị lỗi `403 ACCESS_REFUSED`. Cứ giữ nguyên tài khoản Template tự sinh và dùng biến `${{RabbitMQ.RABBITMQ_PRIVATE_URL}}`.

### 2.2. Tạo Shared Variables (CHỈ chứa biến tĩnh!)
Vào **Project Settings** ➔ **Shared Variables** ➔ bấm biểu tượng **RAW Editor (`{}`)** và dán **đúng 6 biến tĩnh** sau *(lưu ý: dán vào **RAW Editor** thì bọc `"..."` để Railway parse chuẩn; còn nếu gõ tay vào ô đơn lẻ từng dòng thì **không** gõ dấu `""`)*:

```env
NODE_ENV="production"
JWT_SECRET="<chuỗi 1 ở Bước 0>"
JWT_REFRESH_SECRET="<chuỗi 2 ở Bước 0>"
INTERNAL_SERVICE_TOKEN="<chuỗi 3 ở Bước 0>"
ADMIN_SECRET_KEY="KhoaLuanAdmin@2026"
CORS_ORIGINS="*"
```
*(Nếu dùng Cloudinary upload ảnh/tệp, thêm `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` vào đây. Để gửi mail OTP trên Railway — nơi chặn cổng SMTP 587 — thêm 3 biến **Brevo HTTP API** vào `lms-api`: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`.)*

> [!CAUTION]
> **TUYỆT ĐỐI KHÔNG đưa `DATABASE_URL`, `REDIS_URL`, `COLLAB_SYNC_REDIS_URL`, `RABBITMQ_URL` vào Shared Variables!**
> Nếu share các biến `${{Postgres.DATABASE_URL}}` hay `${{Redis.REDIS_URL}}` vào Shared Variables rồi bấm Share All, Railway sẽ ghi đè ngược lên chính card `Postgres` và `Redis`, gây lỗi vòng lặp tham chiếu (`<empty string>`). Hãy dán 4 biến kết nối DB trực tiếp vào từng App Service ở Bước 3 & 4!

---

## BƯỚC 3. Deploy `ai-service` (Python FastEmbed ONNX ~400MB RAM) trên Railway

1. Bấm **+ Create** ➔ **GitHub Repo** ➔ chọn `ai-adaptive-learning-platform` ➔ đổi tên card thành **`ai-service`**.
2. Vào tab **Settings** của `ai-service`:
   - **Source ➔ Root Directory**: nhập **`services/ai-service`** *(riêng service Python này trỏ thẳng vào thư mục con để Railway đọc `Dockerfile` bên trong)*.
   - **Deploy**: bật **Enable Serverless (App Sleeping)**.
3. Vào tab **Variables** của `ai-service`:
   - Bấm **Add Shared Variable** để gắn 6 biến tĩnh ở Bước 2.2.
   - Bấm **RAW Editor** dán thêm các biến sau *(nếu tên card Postgres/Redis/RabbitMQ của bạn khác chữ hoa/thường, gõ `${{` để chọn bằng chuột từ gợi ý của Railway)*:
     ```env
     PORT="8000"
     DATABASE_URL="${{Postgres.DATABASE_URL}}"
     COLLAB_SYNC_REDIS_URL="${{Redis.REDIS_URL}}"
     RABBITMQ_URL="${{RabbitMQ.RABBITMQ_PRIVATE_URL}}"
     QDRANT_URL="<QDRANT_URL từ Bước 1>"
     QDRANT_API_KEY="<QDRANT_API_KEY từ Bước 1>"
     QDRANT_COLLECTION="lms_chunks_minilm"
     EMBEDDING_MODEL="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
     RAG_MIN_DENSE="0.45"
     RAG_STRONG_DENSE="0.55"
     LLM_BASE_URL="https://gcli.ggchan.dev/v1"
     PROXY_API_KEY="<key proxy LLM của bạn>"
     LLM_MODEL_CHAT="pg-gemini-3.8-flash"
     LLM_MODEL_FAST="pg-gemini-3.8-flash"
     ```
   > [!IMPORTANT]
   > Riêng `ai-service` (Python) dùng `COLLAB_SYNC_REDIS_URL=${{Redis.REDIS_URL}}` (**KHÔNG** thêm `?family=0`).
4. Bấm **Deploy**. Railway sẽ tự build Docker và tải sẵn model `MiniLM-L12-v2` (~220MB) trong ~2 phút.

---

## BƯỚC 4. Deploy 4 Node.js Microservices trên Railway

Tạo lần lượt 4 card bằng **+ Create ➔ GitHub Repo ➔ `ai-adaptive-learning-platform`**.

> [!IMPORTANT]
> **2 quy tắc bắt buộc cho cả 4 Node service bên dưới**:
> 1. Trong **Settings ➔ Root Directory**: **ĐỂ TRỐNG (`/`)** để trình build đọc được thư mục `packages/*` của monorepo.
> 2. Trong **Variables**: bấm **Add Shared Variable** (chọn 6 biến tĩnh), sau đó dán biến kết nối DB bằng **RAW Editor**. Riêng Node.js (`ioredis`) **BẮT BUỘC có `?family=0` ở cuối URL Redis** để kết nối qua mạng nội bộ IPv6 của Railway!

### 4.1. `lms-api`
- **Settings**:
  - Custom Build Command: `npm run build:api`
  - Custom Start Command: `npm run start:api`
  - Bật **Enable Serverless (App Sleeping)**. *(Không cần Public Domain).*
- **Variables (thêm vào RAW Editor)**:
  ```env
  PORT="4000"
  DATABASE_URL="${{Postgres.DATABASE_URL}}"
  REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  COLLAB_SYNC_REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  RABBITMQ_URL="${{RabbitMQ.RABBITMQ_PRIVATE_URL}}"
  ```

### 4.2. `collab-service`
- **Settings**:
  - Custom Build Command: `npm run build:collab`
  - Custom Start Command: `npm run start:collab`
  - Bật **Enable Serverless (App Sleeping)**. *(Không cần Public Domain).*
- **Variables (thêm vào RAW Editor)**:
  ```env
  PORT="5002"
  DATABASE_URL="${{Postgres.DATABASE_URL}}"
  REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  COLLAB_SYNC_REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  RABBITMQ_URL="${{RabbitMQ.RABBITMQ_PRIVATE_URL}}"
  ```

### 4.3. `analytics-service`
- **Settings**:
  - Custom Build Command: `npm run build:analytics`
  - Custom Start Command: `npm run start:analytics`
  - Bật **Enable Serverless (App Sleeping)**. *(Không cần Public Domain).*
- **Variables (thêm vào RAW Editor)**:
  ```env
  PORT="5003"
  DATABASE_URL="${{Postgres.DATABASE_URL}}"
  REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  COLLAB_SYNC_REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  RABBITMQ_URL="${{RabbitMQ.RABBITMQ_PRIVATE_URL}}"
  AI_SERVICE_INTERNAL_URL="http://${{ai-service.RAILWAY_PRIVATE_DOMAIN}}:8000"
  ```

### 4.4. `api-gateway` (Cổng Public HTTPS duy nhất cho cả Web & Mobile)
- **Settings**:
  - Custom Build Command: `npm run build:gateway`
  - Custom Start Command: `npm run start:gateway`
  - **Networking ➔ Public Networking**: bấm **Generate Domain** (cổng `8080`) ➔ nhận link kiểu `https://api-gateway-production-xxxx.up.railway.app`.
- **Variables (thêm vào RAW Editor)**:
  ```env
  PORT="8080"
  REDIS_URL="${{Redis.REDIS_URL}}?family=0"
  LMS_SERVICE_URLS="http://${{lms-api.RAILWAY_PRIVATE_DOMAIN}}:4000"
  COLLAB_SERVICE_URLS="http://${{collab-service.RAILWAY_PRIVATE_DOMAIN}}:5002"
  ANALYTICS_SERVICE_URLS="http://${{analytics-service.RAILWAY_PRIVATE_DOMAIN}}:5003"
  AI_SERVICE_URLS="http://${{ai-service.RAILWAY_PRIVATE_DOMAIN}}:8000"
  ```
  *(Mẹo: Nếu tên card của bạn khác `lms-api`/`collab-service`/`ai-service`, hãy gõ `${{` trên giao diện Railway để chọn đúng tên card rồi nối `:4000` / `:5002` / `:5003` / `:8000`).*

### 4.5. Kiểm tra tổng thể Backend
Mở trình duyệt vào `https://api-gateway-production-xxxx.up.railway.app/api/health/services`:
- Khi thấy cả 4 dịch vụ **`lms`**, **`collab`**, **`analytics`**, **`ai`** đều trả về `"ok": true` là toàn bộ Backend + AI trên Cloud đã sẵn sàng 100%!

---

## BƯỚC 5. Đẩy bảng Database & Nạp dữ liệu mẫu lên Cloud (Chạy 1 lần từ máy tính)

Mở card **`Postgres`** trên Railway ➔ tab **Variables** ➔ copy giá trị **`DATABASE_PUBLIC_URL`** (dạng `postgresql://postgres:...@...proxy.rlwy.net:xxxxx/railway`).

Mở PowerShell tại thư mục gốc dự án trên máy tính bạn và chạy:

```powershell
# 1. Tạo toàn bộ 56 bảng Prisma lên PostgreSQL trên Railway
$env:DATABASE_URL="<DATABASE_PUBLIC_URL>"
npm run db:push

# 2. Tạo tài khoản Admin, Giảng viên, Sinh viên & khóa học nền
npm run db:seed

# 3. Nạp dữ liệu mẫu 6 tuần học tập + lập chỉ mục vector vào Qdrant Cloud qua API Gateway
$env:AI_SERVICE_INTERNAL_URL="https://api-gateway-production-xxxx.up.railway.app"
$env:INTERNAL_SERVICE_TOKEN="<chuỗi 3 ở Bước 0>"
npm run seed:sample

# 4. Nạp 5 mẫu đề thi XML vào Ngân hàng đề
$env:API_BASE_URL="https://api-gateway-production-xxxx.up.railway.app/api"
npm run seed:quiz-templates
```

---

## BƯỚC 6. Deploy Web (`apps/web`) lên Vercel ($0) & Kết nối App Mobile

### 6.1. Deploy Web lên Vercel
1. Vào [https://vercel.com/new](https://vercel.com/new) ➔ Import repo `ai-adaptive-learning-platform`.
2. Cấu hình:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: bấm **Edit** ➔ chọn **`apps/web`**.
   - **Build and Output Settings** (bật Override):
     - **Install Command**: `cd ../.. && npm install`
     - **Build Command**: `cd ../.. && npm run build:packages && npm run build --workspace=apps/web`
3. Thêm **Environment Variables**:
   ```env
   NEXT_PUBLIC_GATEWAY_URL=https://api-gateway-production-xxxx.up.railway.app
   NEXT_PUBLIC_DEMO=1
   ```
4. Bấm **Deploy**! Sau ~2 phút có ngay trang Web HTTPS tại `https://ten-du-an.vercel.app`.
5. *(Bảo mật chuẩn Production)*: Quay lại **Shared Variables** trên Railway, đổi `CORS_ORIGINS` từ `*` thành `https://ten-du-an.vercel.app`.

### 6.2. Kết nối App Mobile (`apps/mobile`) qua 4G / bất kỳ Wi-Fi nào
Mở [apps/mobile/.env](../apps/mobile/.env) và chỉ cần đặt:

```env
EXPO_PUBLIC_USE_MOCK=0
EXPO_PUBLIC_GATEWAY_URL=https://api-gateway-production-xxxx.up.railway.app
```
*(Xóa hoặc comment các dòng `EXPO_PUBLIC_API_URL`, `COLLAB_URL`, `ANALYTICS_URL`, `AI_URL` cũ).*

---

## MẸO DỰ PHÒNG KHI ĐI BẢO VỆ KHÓA LUẬN (KHÔNG BAO GIỜ CHẾT DEMO)

- **Nếu Proxy LLM hết hạn mức hoặc bị sập giữa chừng**: Mở trang Web `/admin` ➔ tab **AI** ➔ chọn Preset dự phòng hoặc dán API Key / Base URL mới ➔ bấm **Lưu & Áp dụng ngay (Hot-Reload)** (không cần restart server!).
- **Nếu muốn chạy `ai-service` trên laptop cá nhân (với model lớn 4GB `e5-large`) để dự phòng**: Bật `npm run dev:ai` trên laptop, mở 1 tunnel miễn phí (`cloudflared tunnel --url http://localhost:8000`), dán link đó vào mục **Kết nối Máy chủ AI Service** trên `/admin` ➔ tab **AI** là cả Web lẫn API Gateway chuyển hướng ngay lập tức!
