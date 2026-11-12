FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    EMBEDDING_CACHE_DIR=/models

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Tải sẵn model embedding khi build để container khởi động không phải chờ tải.
ARG EMBEDDING_MODEL=intfloat/multilingual-e5-large
ENV EMBEDDING_MODEL=${EMBEDDING_MODEL}
RUN python -c "from fastembed import TextEmbedding, SparseTextEmbedding; TextEmbedding('${EMBEDDING_MODEL}', cache_dir='/models'); SparseTextEmbedding('Qdrant/bm25', cache_dir='/models')"

COPY app ./app
COPY scripts ./scripts
# app.risk import ml.features và nạp mô hình đã huấn luyện trong ml/models.
COPY ml ./ml

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
