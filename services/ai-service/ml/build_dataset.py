"""Tạo bộ dữ liệu huấn luyện từ OULAD tại các mốc dự đoán sớm và báo cáo thống kê.

Chạy (trong services/ai-service):
    .venv/Scripts/python -m ml.download_oulad
    .venv/Scripts/python -m ml.build_dataset            # mặc định mốc 28, 56, 84 ngày

Kết quả:
    ml/data/processed/oulad_d{C}.parquet   (gitignore)
    ml/reports/oulad_dataset.md            (báo cáo EDA, commit để đưa vào khóa luận)
    ml/reports/oulad_dataset.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

from .features import FEATURE_COLUMNS, FEATURE_LABELS_VI, derive_features
from .oulad import KEY, load, raw_aggregates

ML_DIR = Path(__file__).resolve().parent
RAW_DIR = ML_DIR / "data" / "raw"
OUT_DIR = ML_DIR / "data" / "processed"
REPORT_DIR = ML_DIR / "reports"
TRAIN_PRESENTATIONS = ["2013B", "2013J", "2014B"]
TEST_PRESENTATIONS = ["2014J"]


def univariate_auc(df: pd.DataFrame, label: str) -> dict[str, float]:
    """ROC-AUC của từng feature đơn lẻ (kiểm tra tín hiệu, chưa phải mô hình). >0.5 = cùng chiều nhãn."""
    subset = df[df[label].notna()]
    result: dict[str, float] = {}
    for col in FEATURE_COLUMNS:
        values = subset[col].fillna(subset[col].median())
        if values.nunique() < 2:
            continue
        result[col] = round(float(roc_auc_score(subset[label], values)), 3)
    return result


def build(cutoffs: list[int]) -> dict:
    started = time.perf_counter()
    tables = load(RAW_DIR)
    print(f"Đã nạp OULAD trong {time.perf_counter() - started:.1f}s ({len(tables.daily):,} dòng click theo ngày)")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summary: dict = {"cutoffs": {}, "train_presentations": TRAIN_PRESENTATIONS, "test_presentations": TEST_PRESENTATIONS}

    for cutoff in cutoffs:
        raw = raw_aggregates(tables, cutoff)
        features = derive_features(raw)
        keep = KEY + ["final_result", "dropout", "performance_risk", "group", "cutoff"]
        raw_renamed = raw.rename(columns={col: f"raw_{col}" for col in raw.columns if col not in keep})
        dataset = pd.concat([raw_renamed.reset_index(drop=True), features.reset_index(drop=True)], axis=1)
        path = OUT_DIR / f"oulad_d{cutoff}.parquet"
        dataset.to_parquet(path, index=False)

        perf = dataset[dataset["performance_risk"].notna()]
        split = dataset["code_presentation"].map(lambda p: "train" if p in TRAIN_PRESENTATIONS else "test")
        summary["cutoffs"][cutoff] = {
            "rows": int(len(dataset)),
            "students": int(dataset["id_student"].nunique()),
            "module_presentations": int(dataset["group"].nunique()),
            "dropout_rate": round(float(dataset["dropout"].mean()), 4),
            "performance_rows": int(len(perf)),
            "fail_rate": round(float(perf["performance_risk"].mean()), 4),
            "final_result": dataset["final_result"].value_counts().to_dict(),
            "split_rows": split.value_counts().to_dict(),
            "missing_rate": {col: round(float(dataset[col].isna().mean()), 3) for col in FEATURE_COLUMNS if dataset[col].isna().any()},
            "mean_by_dropout": dataset.groupby("dropout")[FEATURE_COLUMNS].mean().round(3).to_dict(orient="index"),
            "auc_dropout": univariate_auc(dataset, "dropout"),
            "auc_performance": univariate_auc(dataset, "performance_risk"),
        }
        print(f"  mốc {cutoff:>3} ngày: {len(dataset):,} dòng, tỷ lệ bỏ học {dataset['dropout'].mean():.1%}, trượt {perf['performance_risk'].mean():.1%} -> {path.name}")

    summary["elapsed_seconds"] = round(time.perf_counter() - started, 1)
    return summary


def write_report(summary: dict) -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    (REPORT_DIR / "oulad_dataset.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2, default=str), encoding="utf-8")

    lines = [
        "# Bộ dữ liệu OULAD cho mô hình dự đoán nguy cơ",
        "",
        "Sinh tự động bởi `python -m ml.build_dataset`. Nguồn: Open University Learning Analytics Dataset",
        "(Kuzilek et al., *Scientific Data* 4:170171, 2017; CC BY 4.0), tải qua UCI Machine Learning Repository #349.",
        "",
        "## Thiết kế",
        "",
        "- **Mốc dự đoán sớm:** ngày thứ " + ", ".join(str(c) for c in summary["cutoffs"]) + " kể từ khi học phần bắt đầu. Tại mỗi mốc chỉ dùng dữ liệu trước mốc (chống rò rỉ dữ liệu tương lai).",
        "- **Mẫu:** sinh viên đã ghi danh trước mốc và chưa rút trước mốc.",
        "- **Nhãn:** `dropout` = Withdrawn; `performance_risk` = Fail so với Pass/Distinction (bỏ Withdrawn).",
        f"- **Chia tập theo thời gian:** train {', '.join(summary['train_presentations'])} → test {', '.join(summary['test_presentations'])} (mô phỏng dự đoán cho kỳ học mới).",
        "- **Không dùng nhân khẩu học** (giới tính, vùng miền, imd_band, tuổi, khuyết tật, học vấn): vì đạo đức và vì LMS không thu thập.",
        "",
        "## Tổng quan theo mốc",
        "",
        "| Mốc (ngày) | Số dòng | Sinh viên | Học phần × kỳ | Tỷ lệ bỏ học | Dòng có nhãn kết quả | Tỷ lệ trượt | Train / Test |",
        "| --: | --: | --: | --: | --: | --: | --: | :-- |",
    ]
    for cutoff, s in summary["cutoffs"].items():
        lines.append(
            f"| {cutoff} | {s['rows']:,} | {s['students']:,} | {s['module_presentations']} | {s['dropout_rate']:.1%} | {s['performance_rows']:,} | {s['fail_rate']:.1%} | {s['split_rows'].get('train', 0):,} / {s['split_rows'].get('test', 0):,} |"
        )

    lines += ["", "## Tín hiệu của từng feature (ROC-AUC đơn biến)", "", "AUC của từng feature khi dùng riêng lẻ để xếp hạng nguy cơ (0.5 = không có tín hiệu; < 0.5 = feature càng cao càng ít nguy cơ).", ""]
    cutoffs = list(summary["cutoffs"].keys())
    header = "| Feature | " + " | ".join(f"Bỏ học d{c}" for c in cutoffs) + " | " + " | ".join(f"Trượt d{c}" for c in cutoffs) + " |"
    lines += [header, "| :-- | " + " | ".join("--:" for _ in cutoffs * 2) + " |"]
    for col in FEATURE_COLUMNS:
        row = [FEATURE_LABELS_VI.get(col, col) + f" (`{col}`)"]
        row += [str(summary["cutoffs"][c]["auc_dropout"].get(col, "—")) for c in cutoffs]
        row += [str(summary["cutoffs"][c]["auc_performance"].get(col, "—")) for c in cutoffs]
        lines.append("| " + " | ".join(row) + " |")

    first = cutoffs[0]
    means = summary["cutoffs"][first]["mean_by_dropout"]
    lines += ["", f"## Giá trị trung bình theo nhãn bỏ học (mốc {first} ngày)", "", "| Feature | Không bỏ học | Bỏ học |", "| :-- | --: | --: |"]
    for col in FEATURE_COLUMNS:
        lines.append(f"| {FEATURE_LABELS_VI.get(col, col)} | {means.get(0, means.get('0', {})).get(col, '—')} | {means.get(1, means.get('1', {})).get(col, '—')} |")

    lines += ["", "## Ghi chú", "", "- Lớp mất cân bằng (bỏ học chiếm thiểu số): khi huấn luyện dùng `class_weight` và chọn ngưỡng ưu tiên Recall.",
              "- `avg_score`, `submission_rate` thiếu ở mốc sớm vì chưa có bài tới hạn; mô hình dùng thêm cờ `has_scores`, `has_due_assessments`.",
              f"- Thời gian dựng bộ dữ liệu: {summary['elapsed_seconds']}s."]
    (REPORT_DIR / "oulad_dataset.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cutoffs", type=int, nargs="+", default=[28, 56, 84])
    args = parser.parse_args()
    if not (RAW_DIR / "studentVle.csv").exists():
        print("Chưa có dữ liệu OULAD. Chạy trước: python -m ml.download_oulad")
        return 1
    summary = build(args.cutoffs)
    write_report(summary)
    print(f"Báo cáo: {REPORT_DIR / 'oulad_dataset.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
