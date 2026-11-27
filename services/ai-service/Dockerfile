FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/tmp \
    EMBEDDING_CACHE_DIR=/models

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Tải sẵn model embedding khi build để container khởi động không phải chờ tải;
# cấp quyền ghi /models cho non-root UID 1000 (chuẩn của Hugging Face Spaces).
ARG EMBEDDING_MODEL=intfloat/multilingual-e5-large
ENV EMBEDDING_MODEL=${EMBEDDING_MODEL}
RUN mkdir -p /models && \
    python -c "from fastembed import TextEmbedding, SparseTextEmbedding; TextEmbedding('${EMBEDDING_MODEL}', cache_dir='/models'); SparseTextEmbedding('Qdrant/bm25', cache_dir='/models')" && \
    chmod -R a+rwx /models

COPY app ./app
COPY scripts ./scripts
# app.risk import ml.features và nạp mô hình đã huấn luyện trong ml/models.
COPY ml ./ml

EXPOSE 7860 8000
# Tự nhận cổng theo môi trường: Railway ($PORT), Hugging Face Spaces ($SPACE_ID -> 7860), mặc định Docker/Local -> 8000.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-$([ -n \"$SPACE_ID\" ] && echo 7860 || echo 8000)}"]
