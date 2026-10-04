# ai-service (FastAPI)

Dịch vụ AI của nền tảng: đưa tài liệu khóa học vào Qdrant (RAG), AI Tutor, Semantic Search,
mô hình dự đoán nguy cơ (OULAD), Adaptive Learning và sinh nội dung bằng AI.

## Cài đặt (lần đầu)

Yêu cầu Python 3.12 hoặc 3.13 (3.14 có thể chưa có đủ wheel cho onnxruntime/scikit-learn).

```bash
cd services/ai-service
py -3.13 -m venv .venv              # macOS/Linux: python3.13 -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt   # macOS/Linux: .venv/bin/python
```

Hạ tầng (PostgreSQL, Redis, RabbitMQ, Qdrant) chạy bằng `docker/docker-compose.yml`.
Cấu hình đọc từ `.env` ở thư mục gốc monorepo (xem mục *AI Service* trong `.env.example`).

## Chạy

```bash
npm run dev:ai        # từ thư mục gốc, cổng 8000, tự reload
```

Lần chạy đầu sẽ tải model embedding (`intfloat/multilingual-e5-large`, khoảng 2.2GB) vào
`EMBEDDING_CACHE_DIR`; trong lúc tải, `GET /health` báo `embedding.status = "loading"`.

## Chọn model LLM qua proxy

```bash
cd services/ai-service
.venv/Scripts/python -m scripts.check_llm
```

Script liệt kê model của proxy (`PROXY_API_KEY`) và Gemini trực tiếp (`GEMINI_API_KEY`, dự phòng),
sau đó đặt `LLM_MODEL_CHAT` / `LLM_MODEL_FAST` trong `.env`.

> Proxy là dịch vụ công cộng của bên thứ ba: ai-service không gửi họ tên, email, MSSV của sinh viên lên LLM.

## Kiểm thử

```bash
.venv/Scripts/python -m pytest
```
