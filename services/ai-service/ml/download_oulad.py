"""Tải bộ dữ liệu OULAD (Open University Learning Analytics Dataset, CC BY 4.0).

Nguồn: UCI Machine Learning Repository, dataset #349 (bản sao chính thức; link gốc của
Open University không còn hoạt động). Kuzilek et al., Scientific Data 4, 170171 (2017).

Chạy (trong services/ai-service):  .venv/Scripts/python -m ml.download_oulad
Kết quả: ml/data/raw/*.csv (thư mục đã được gitignore).
"""

from __future__ import annotations

import io
import sys
import zipfile
from pathlib import Path

import httpx

URL = "https://archive.ics.uci.edu/static/public/349/open+university+learning+analytics+dataset.zip"
RAW_DIR = Path(__file__).resolve().parent / "data" / "raw"
EXPECTED = ["assessments.csv", "courses.csv", "studentAssessment.csv", "studentInfo.csv", "studentRegistration.csv", "studentVle.csv", "vle.csv"]


def _extract(archive: zipfile.ZipFile) -> None:
    for member in archive.infolist():
        name = Path(member.filename).name
        if name in EXPECTED:
            (RAW_DIR / name).write_bytes(archive.read(member))
        elif name.endswith(".zip"):
            # Một số bản phát hành lồng anonymisedData.zip bên trong.
            _extract(zipfile.ZipFile(io.BytesIO(archive.read(member))))


def main() -> int:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if all((RAW_DIR / name).exists() for name in EXPECTED):
        print(f"OULAD đã có sẵn trong {RAW_DIR}")
        return 0
    print(f"Đang tải {URL} ...")
    with httpx.Client(follow_redirects=True, timeout=300) as client:
        response = client.get(URL)
        response.raise_for_status()
    print(f"Đã tải {len(response.content) / 1e6:.1f} MB, đang giải nén ...")
    _extract(zipfile.ZipFile(io.BytesIO(response.content)))
    missing = [name for name in EXPECTED if not (RAW_DIR / name).exists()]
    if missing:
        print("Thiếu file:", ", ".join(missing))
        return 1
    for name in EXPECTED:
        print(f"  {name:28s} {(RAW_DIR / name).stat().st_size / 1e6:8.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
