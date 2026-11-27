---
title: Smart LMS AI Service
emoji: 🎓
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
---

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
| `LLM_MODEL_CHAT`, `LLM_MODEL_FAST`, … | Có sẵn giá trị đề xuất | Đổi bằng `npm run ai:model` (Bước 5). |
| `EMBEDDING_CACHE_DIR` | Nên điền | Thư mục lưu model (~4GB), ví dụ `F:/AI_Cache/fastembed`. Để trống = thư mục tạm (có thể bị dọn). |
| `EMBEDDING_MODEL` | Không | Mặc định `intfloat/multilingual-e5-large`. Máy yếu: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`. |
| Mục 4 (DATABASE_URL, …) | Không | Để trống để dùng `.env` gốc; chỉ điền khi chạy ai-service tách riêng (Docker). |

Thứ tự đọc cấu hình: `.env` gốc → `services/ai-service/.env` (đè lên) → biến môi trường thật.
Dòng để trống không đè lên giá trị đã có. File `.env` đã được gitignore — **không commit, không dán key vào chat.**

> Proxy là dịch vụ công cộng của bên thứ ba: ai-service không gửi họ tên, email, MSSV của sinh viên lên LLM.

### Bước 5 — Chọn model LLM (đổi được bất cứ lúc nào)

Chạy ở thư mục gốc:

```bash
npm run ai:model                                   # model đang dùng + mọi model proxy cho phép
npm run ai:model -- gemini-3.8-flash --test        # đổi model chính rồi gửi thử 1 câu
npm run ai:model -- --fast gemini-3.8-flash --fast-reasoning none
npm run ai:model -- --fallbacks gemini-3-flash-preview,gemini-2.5-pro
npm run ai:check                                   # kiểm tra provider, model và gửi thử cho từng vai trò
```

| Biến (services/ai-service/.env) | Ý nghĩa | Mặc định đề xuất |
| :-- | :-- | :-- |
| `LLM_MODEL_CHAT` | Model chính: AI Tutor, tóm tắt, sinh quiz | `gemini-3.8-flash` |
| `LLM_MODEL_FAST` | Tác vụ phụ (viết lại câu hỏi theo ngữ cảnh); trống = dùng model chính | `gemini-3.8-flash` |
| `LLM_MODEL_FALLBACKS` | Model dự phòng, thử lần lượt khi model chính lỗi / hết lượt / bị gỡ | `gemini-3-flash-preview,gemini-2.5-pro` |
| `LLM_REASONING_CHAT` / `LLM_REASONING_FAST` | Mức suy nghĩ `none` / `low` / `medium` / `high` | `low` / `none` |

- `ai:model` kiểm tra tên model với danh sách của proxy (gõ sai sẽ được gợi ý tên đúng) và **chặn bản `-search`**
  (tự tìm Google → AI Tutor trả lời ngoài tài liệu môn học). Tiền tố `假流式-` (giả streaming) và `抗截断-`
  (chống cắt cụt) là biến thể riêng của proxy, chỉ dùng khi cần.
- Có thể sửa trực tiếp file `.env`. **Service đang chạy tự nạp lại ở request kế tiếp, không cần khởi động lại.**
- Model thinking (họ Gemini 2.5+/3.x) tính cả phần suy nghĩ ẩn vào `max_tokens`: mức suy nghĩ cao làm chậm và dễ cắt câu
  (`finish_reason=length`). Mức `low` cho model chính là cân bằng tốt (~1,5–2 giây/câu ngắn qua proxy).

### Bước 6 — Chạy service

```bash
npm run dev:ai        # ở thư mục gốc, cổng 8000
```

Sửa code Python trong `app/`: Linux/macOS tự reload; **Windows mặc định không reload** (uvicorn reload bị treo với
Python bản Microsoft Store) — nhấn Ctrl+C rồi chạy lại, hoặc thử `npm run dev:ai -- --reload`.
Đổi model / key trong `.env` thì luôn có hiệu lực ngay, không cần chạy lại.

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
| `ai:check` báo 401 | Sai `PROXY_API_KEY` hoặc key hết hạn. |
| Câu trả lời bị cắt giữa chừng | Model thinking hết `max_tokens` vì suy nghĩ: giảm `LLM_REASONING_*` hoặc tăng `max_tokens`. |
| Proxy báo model không tồn tại | Proxy đã gỡ model: chạy `npm run ai:model` xem danh sách mới (trong lúc đó service tự dùng model dự phòng). |

## Dữ liệu OULAD (mô hình dự đoán nguy cơ)

```bash
.venv/Scripts/python -m ml.download_oulad     # tải từ UCI ML Repository #349 vào ml/data/raw (gitignore)
.venv/Scripts/python -m ml.build_dataset      # feature tại mốc 28/56/84 ngày -> ml/data/processed/*.parquet
```

- `ml/features.py`: bộ feature dùng chung cho OULAD và LMS (cùng công thức lúc huấn luyện và lúc dự đoán).
- `ml/oulad.py`: dựng số liệu tại mỗi mốc, chỉ dùng dữ liệu trước mốc; loại sinh viên đã rút trước mốc.
- `ml/reports/oulad_dataset.md`: báo cáo thống kê, tỷ lệ nhãn, tín hiệu từng feature (đưa vào khóa luận).
- Không dùng thông tin nhân khẩu học (đạo đức + LMS không thu thập).

Huấn luyện mô hình nguy cơ (khoảng 13 phút với 4 thuật toán; mô hình đã huấn luyện được commit sẵn trong `ml/models/`):

```bash
.venv/Scripts/python -m pip install -r requirements-train.txt
.venv/Scripts/python -m ml.train
```

- So sánh Logistic Regression / Random Forest / HistGradientBoosting / XGBoost cho 2 nhãn (bỏ học, trượt môn) × 3 mốc;
  tune bằng GroupKFold theo học phần, chọn theo quy tắc 1-SE (LR → HistGB → XGBoost → RF), hiệu chỉnh xác suất (isotonic).
- Ngưỡng MEDIUM / HIGH = ngưỡng cao nhất còn giữ Recall ≥ 0.80 / ≥ 0.50 trên dự đoán out-of-fold.
- Kết quả: `ml/models/{dropout,performance}_v1.joblib`, `ml/models/model_card.json`,
  báo cáo `ml/reports/risk_models.md` và biểu đồ `ml/reports/figures/`.

## Kiểm thử

```bash
.venv/Scripts/python -m pytest
```
