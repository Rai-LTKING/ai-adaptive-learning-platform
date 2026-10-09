import os

# Numpy/OpenBLAS cấp vùng nhớ đệm cho mỗi luồng; trên máy đang chạy nhiều service, 1 luồng đủ cho
# unit test và tránh lỗi "OpenBLAS error: Memory allocation still failed".
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
