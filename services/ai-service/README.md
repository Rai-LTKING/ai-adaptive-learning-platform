# ai-service (FastAPI)

Dịch vụ AI của nền tảng: đưa tài liệu khóa học vào Qdrant (RAG), AI Tutor, Semantic Search,
mô hình dự đoán nguy cơ (OULAD), Adaptive Learning và sinh nội dung bằng AI.

## Hướng dẫn setup (làm một lần trên mỗi máy)

### Bước 1 — Yêu cầu

| Thành phần | Ghi chú |
| :-- | :-- |
| Python **3.12 hoặc 3.13** | 3.14 có thể chưa có đủ wheel (onnxruntime, scikit-learn). Windows: `py -0` để xem các bản đã cài. |
| Docker Desktop | Chạy PostgreSQL, Redis, RabbitMQ, Qdrant. |
| Ổ đĩa trống ~6GB | ~1GB thư viện Python + ~4GB model embedding `multilingual-e5-large`. |
| `.env` ở thư mục gốc | Đã có từ các tuần trước (DATABASE_URL, JWT_SECRET, RABBITMQ_URL, QDRANT_URL, `INTERNAL_SERVICE_TOKEN`). |

### Bước 2 — Bật hạ tầng

```bash
docker compose -f docker/docker-compose.yml --env-file .env up -d     # chạy ở thư mục gốc
```

### Bước 3 — Tạo môi trường Python và cài thư viện

```bash
cd services/ai-service
py -3.13 -m venv .venv                                   # macOS/Linux: python3.13 -m venv .venv
.venv/Scripts/python -m pip install --upgrade pip        # macOS/Linux: .venv/bin/python ...
.venv/Scripts/python -m pip install -r requirements.txt
```

### Bước 4 — Tạo và điền `services/ai-service/.env`

```bash
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

| Biến | Bắt buộc? | Điền gì |
| :-- | :-- | :-- |
| `PROXY_API_KEY` | Có (từ tuần 11) | Key của proxy Gemini CLI (trang quản lý tài khoản của https://gcli.ggchan.dev). |
| `GEMINI_API_KEY` | Không | Key Gemini trực tiếp (https://aistudio.google.com/apikey), dùng khi proxy lỗi / hết lượt. |
| `LLM_MODEL_CHAT`, `LLM_MODEL_FAST` | Có (từ tuần 11) | Tên model lấy ở Bước 5. |
| `EMBEDDING_CACHE_DIR` | Nên điền | Thư mục lưu model (~4GB), ví dụ `F:/AI_Cache/fastembed`. Để trống = thư mục tạm (có thể bị dọn). |
| `EMBEDDING_MODEL` | Không | Mặc định `intfloat/multilingual-e5-large`. Máy yếu: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`. |
| Mục 4 (DATABASE_URL, …) | Không | Để trống để dùng `.env` gốc; chỉ điền khi chạy ai-service tách riêng (Docker). |

Thứ tự đọc cấu hình: `.env` gốc → `services/ai-service/.env` (đè lên) → biến môi trường thật.
Dòng để trống không đè lên giá trị đã có. File `.env` đã được gitignore — **không commit, không dán key vào chat.**

> Proxy là dịch vụ công cộng của bên thứ ba: ai-service không gửi họ tên, email, MSSV của sinh viên lên LLM.

### Bước 5 — Kiểm tra key và chọn model LLM

```bash
.venv/Scripts/python -m scripts.check_llm
```

Lần chạy đầu (mới có key) script liệt kê model của từng provider → điền `LLM_MODEL_CHAT` (bản "flash" hoặc "pro")
và `LLM_MODEL_FAST` (bản "flash" / "flash-lite") → chạy lại, script gửi thử 1 câu hỏi và in câu trả lời + độ trễ.

### Bước 6 — Chạy service

```bash
npm run dev:ai        # ở thư mục gốc, cổng 8000, tự reload khi sửa code trong app/
```

Lần chạy đầu sẽ tải model embedding vào `EMBEDDING_CACHE_DIR` (vài phút). Kiểm tra:

```bash
curl http://127.0.0.1:8000/health
```

Kết quả mong đợi: `status: "ok"`, `database: "ok"`, `qdrant: "ok"`, `embedding.status: "ready"`,
`llm.configured: true` (sau khi có key). Trong lúc tải model, `embedding.status` là `"loading"`.

### Bước 7 — Đưa tài liệu, bài học có sẵn vào Qdrant (một lần)

Tài liệu mới thêm sau này được xử lý tự động. Với dữ liệu đã có trước khi cài ai-service:

```bash
curl -X POST http://127.0.0.1:8000/internal/reindex -H "Content-Type: application/json" -H "X-Internal-Token: <INTERNAL_SERVICE_TOKEN trong .env gốc>" -d "{}"
```

Trạng thái từng tài liệu hiện trên trang khóa học (badge "Sẵn sàng cho AI" với giảng viên).

### Sự cố thường gặp

| Hiện tượng | Cách xử lý |
| :-- | :-- |
| `embedding.status: "error"` … `vector … chiều` | Đã đổi `EMBEDDING_MODEL`: đổi `QDRANT_COLLECTION` hoặc xóa collection cũ trong Qdrant rồi chạy reindex. |
| `qdrant: "unavailable"` / `database: "unavailable"` | Docker chưa chạy (Bước 2). |
| Log tiếng Việt lỗi `UnicodeEncodeError` | Chạy qua `npm run dev:ai` (đã bật UTF-8), hoặc đặt `PYTHONUTF8=1`. |
| Gọi `http://localhost:8000` từ Node bị `ECONNREFUSED ::1` | Dùng `http://127.0.0.1:8000` (uvicorn nghe IPv4). |
| `check_llm` báo 401 | Sai `PROXY_API_KEY` hoặc key hết hạn. |

## Dữ liệu OULAD (mô hình dự đoán nguy cơ)

```bash
.venv/Scripts/python -m ml.download_oulad     # tải từ UCI ML Repository #349 vào ml/data/raw (gitignore)
.venv/Scripts/python -m ml.build_dataset      # feature tại mốc 28/56/84 ngày -> ml/data/processed/*.parquet
```

- `ml/features.py`: bộ feature dùng chung cho OULAD và LMS (cùng công thức lúc huấn luyện và lúc dự đoán).
- `ml/oulad.py`: dựng số liệu tại mỗi mốc, chỉ dùng dữ liệu trước mốc; loại sinh viên đã rút trước mốc.
- `ml/reports/oulad_dataset.md`: báo cáo thống kê, tỷ lệ nhãn, tín hiệu từng feature (đưa vào khóa luận).
- Không dùng thông tin nhân khẩu học (đạo đức + LMS không thu thập).

## Kiểm thử

```bash
.venv/Scripts/python -m pytest
```
