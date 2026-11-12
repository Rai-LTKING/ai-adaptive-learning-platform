"""Huấn luyện mô hình dự đoán nguy cơ (bỏ học / trượt môn) trên OULAD tại các mốc 28, 56, 84 ngày.

Chạy (trong services/ai-service, sau `python -m ml.build_dataset`; cần requirements-train.txt):
    .venv/Scripts/python -m ml.train

Quy trình cho mỗi nhãn × mốc:
1. So sánh Logistic Regression (baseline dễ giải thích), Random Forest, HistGradientBoosting (scikit-learn) và
   XGBoost. Tham số chọn bằng GroupKFold theo học phần (code_module) trên các kỳ huấn luyện, chấm ROC-AUC:
   mô hình phải dùng được cho học phần chưa từng thấy. Mất cân bằng lớp: class_weight="balanced" cho các mô hình
   scikit-learn; XGBoost không có class_weight nên dùng scale_pos_weight = số mẫu âm / số mẫu dương của từng nhãn.
2. Chọn thuật toán theo quy tắc 1-SE trên ROC-AUC kiểm định chéo (không nhìn tập test): mô hình đơn giản nhất
   (Logistic Regression -> HistGradientBoosting -> XGBoost -> Random Forest) có điểm không thấp hơn mô hình tốt
   nhất quá một sai số chuẩn. Chênh lệch nhỏ hơn mức nhiễu giữa các fold không đáng đổi lấy mô hình nặng, khó
   giải thích.
3. Hiệu chỉnh xác suất (CalibratedClassifierCV, isotonic): class_weight / scale_pos_weight làm xác suất bị đẩy
   lên, sau hiệu chỉnh "nguy cơ 70%" mới gần đúng 70%.
4. Ngưỡng chọn trên dự đoán out-of-fold của tập huấn luyện (không dùng test):
   - medium: ngưỡng cao nhất còn giữ Recall >= 0.80 (bỏ sót SV nguy cơ tốn kém hơn báo nhầm);
   - high: ngưỡng cao nhất còn giữ Recall >= 0.50 — nhóm xác suất cao nhất chứa một nửa số SV có nguy cơ,
     Precision cao hơn mức medium. (Đã thử "Precision >= 0.7": với nhãn bỏ học chỉ đạt ở ngưỡng gần 1, gắn HIGH
     cho < 1% SV; "F1 cao nhất": gần trùng ngưỡng medium nên hai mức không khác nhau.)
5. Đánh giá một lần trên kỳ 2014J (chia theo thời gian, mô phỏng dự đoán cho kỳ học mới).

Kết quả:
    ml/models/dropout_v1.joblib, ml/models/performance_v1.joblib   ({mốc: mô hình đã hiệu chỉnh})
    ml/models/model_card.json                                      (feature, chỉ số, ngưỡng, giới hạn)
    ml/reports/risk_models.md, ml/reports/figures/*.png            (đưa vào khóa luận)
"""

from __future__ import annotations

import argparse
import json
import platform
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
import xgboost
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV, calibration_curve
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import GridSearchCV, GroupKFold, StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from .build_dataset import OUT_DIR, REPORT_DIR, TEST_PRESENTATIONS, TRAIN_PRESENTATIONS
from .features import FEATURE_LABELS_VI, MODEL_FEATURES

ML_DIR = Path(__file__).resolve().parent
MODEL_DIR = ML_DIR / "models"
FIGURE_DIR = REPORT_DIR / "figures"

MODEL_VERSION = "v1"
RANDOM_STATE = 42
RECALL_TARGET = 0.80
HIGH_RECALL_TARGET = 0.50
CV_GROUP = "code_module"

LABELS = {
    "dropout": {"file": "dropout", "name_vi": "Bỏ học", "positive": "Withdrawn (rút khỏi học phần sau mốc)"},
    "performance_risk": {"file": "performance", "name_vi": "Trượt môn", "positive": "Fail (so với Pass / Distinction, bỏ SV đã rút)"},
}
ALGORITHM_VI = {
    "logistic_regression": "Logistic Regression",
    "random_forest": "Random Forest",
    "hist_gradient_boosting": "HistGradientBoosting",
    "xgboost": "XGBoost",
}
SIMPLICITY_ORDER = ["logistic_regression", "hist_gradient_boosting", "xgboost", "random_forest"]
CV_SPLITS = 4


def candidates(quick: bool = False) -> dict[str, tuple[object, dict]]:
    """Thuật toán và lưới tham số (nhỏ, vì dữ liệu ~18k dòng và máy cấu hình thấp)."""
    lr = Pipeline([
        ("impute", SimpleImputer(strategy="median", add_indicator=True)),
        ("scale", StandardScaler()),
        ("model", LogisticRegression(class_weight="balanced", max_iter=2000)),
    ])
    rf = Pipeline([
        ("impute", SimpleImputer(strategy="median", add_indicator=True)),
        ("model", RandomForestClassifier(n_estimators=60 if quick else 200, class_weight="balanced_subsample", n_jobs=2, random_state=RANDOM_STATE)),
    ])
    hgb = HistGradientBoostingClassifier(class_weight="balanced", max_iter=60 if quick else 300, early_stopping=True, random_state=RANDOM_STATE)
    # XGBoost tự xử lý giá trị thiếu (NaN) như HistGB nên không cần impute; scale_pos_weight đặt trong train_one().
    xgb = XGBClassifier(eval_metric="auc", tree_method="hist", n_estimators=60 if quick else 200, n_jobs=2, random_state=RANDOM_STATE)
    if quick:
        return {"logistic_regression": (lr, {}), "random_forest": (rf, {}), "hist_gradient_boosting": (hgb, {}), "xgboost": (xgb, {"max_depth": [3]})}
    return {
        "logistic_regression": (lr, {"model__C": [0.1, 1.0]}),
        "random_forest": (rf, {"model__min_samples_leaf": [10, 30]}),
        "hist_gradient_boosting": (hgb, {"learning_rate": [0.05, 0.1], "max_leaf_nodes": [15, 31]}),
        "xgboost": (xgb, {"max_depth": [3, 5], "learning_rate": [0.05, 0.1], "n_estimators": [200, 400]}),
    }


def balance_classes(name: str, estimator: object, y: np.ndarray) -> object:
    """XGBoost không có class_weight: dùng scale_pos_weight = số mẫu âm / số mẫu dương (tương đương "balanced")."""
    if name != "xgboost":
        return estimator
    positives = int(y.sum())
    return clone(estimator).set_params(scale_pos_weight=(len(y) - positives) / max(positives, 1))


# ---------------------------------------------------------------- ngưỡng & chỉ số (hàm thuần, có test)


def _highest_threshold_with_recall(recall: np.ndarray, target: float) -> int:
    meets = np.where(recall >= target)[0]
    return int(meets[-1]) if len(meets) else 0  # thresholds tăng dần -> chỉ số lớn nhất = ngưỡng cao nhất


def pick_thresholds(y_true: np.ndarray, proba: np.ndarray, recall_target: float = RECALL_TARGET, high_recall_target: float = HIGH_RECALL_TARGET) -> dict:
    """Ngưỡng medium / high = ngưỡng cao nhất còn giữ Recall >= 0.80 / >= 0.50."""
    precision, recall, thresholds = precision_recall_curve(y_true, proba)
    precision, recall = precision[:-1], recall[:-1]  # phần tử cuối không ứng với ngưỡng nào
    medium_index = _highest_threshold_with_recall(recall, recall_target)
    high_index = max(_highest_threshold_with_recall(recall, high_recall_target), medium_index)
    medium, high = float(thresholds[medium_index]), float(thresholds[high_index])
    return {
        "medium": round(medium, 4),
        "high": round(high, 4),
        "rule": f"recall>={recall_target} / recall>={high_recall_target}",
        "validation": {
            "medium": {"precision": round(float(precision[medium_index]), 4), "recall": round(float(recall[medium_index]), 4)},
            "high": {"precision": round(float(precision[high_index]), 4), "recall": round(float(recall[high_index]), 4)},
        },
    }


def select_one_se(scores: dict[str, tuple[float, float]], order: list[str] = SIMPLICITY_ORDER, n_splits: int = CV_SPLITS) -> str:
    """Quy tắc 1-SE: scores = {thuật toán: (ROC-AUC trung bình, độ lệch chuẩn giữa các fold)}."""
    best = max(scores, key=lambda name: scores[name][0])
    floor = scores[best][0] - scores[best][1] / np.sqrt(n_splits)
    return next(name for name in order if name in scores and scores[name][0] >= floor)


def classification_metrics(y_true: np.ndarray, proba: np.ndarray, threshold: float) -> dict:
    pred = (proba >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, pred, labels=[0, 1]).ravel()
    return {
        "threshold": round(float(threshold), 4),
        "accuracy": round(float(accuracy_score(y_true, pred)), 4),
        "precision": round(float(precision_score(y_true, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, pred, zero_division=0)), 4),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def ranking_metrics(y_true: np.ndarray, proba: np.ndarray) -> dict:
    return {
        "roc_auc": round(float(roc_auc_score(y_true, proba)), 4),
        "pr_auc": round(float(average_precision_score(y_true, proba)), 4),
        "brier": round(float(brier_score_loss(y_true, proba)), 4),
    }


def expected_calibration_error(y_true: np.ndarray, proba: np.ndarray, bins: int = 10) -> float:
    edges = np.linspace(0, 1, bins + 1)
    index = np.clip(np.digitize(proba, edges[1:-1]), 0, bins - 1)
    error = 0.0
    for b in range(bins):
        mask = index == b
        if mask.any():
            error += mask.mean() * abs(proba[mask].mean() - y_true[mask].mean())
    return round(float(error), 4)


# ---------------------------------------------------------------- huấn luyện


def load_split(cutoff: int, label: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    path = OUT_DIR / f"oulad_d{cutoff}.parquet"
    if not path.exists():
        sys.exit(f"Chưa có {path}. Chạy `python -m ml.build_dataset` trước.")
    df = pd.read_parquet(path)
    df = df[df[label].notna()].copy()
    df[label] = df[label].astype(int)
    return df[df["code_presentation"].isin(TRAIN_PRESENTATIONS)], df[df["code_presentation"].isin(TEST_PRESENTATIONS)]


def train_one(cutoff: int, label: str, quick: bool) -> dict:
    train, test = load_split(cutoff, label)
    X, y, groups = train[MODEL_FEATURES], train[label].to_numpy(), train[CV_GROUP].to_numpy()
    X_test, y_test = test[MODEL_FEATURES], test[label].to_numpy()
    group_cv = GroupKFold(n_splits=CV_SPLITS)
    comparison: dict[str, dict] = {}
    tuned: dict[str, object] = {}

    for name, (estimator, grid) in candidates(quick).items():
        started = time.perf_counter()
        estimator = balance_classes(name, estimator, y)
        search = GridSearchCV(estimator, grid or {}, cv=group_cv, scoring="roc_auc", n_jobs=1, refit=True)
        search.fit(X, y, groups=groups)
        tuned[name] = search.best_estimator_
        # Ngưỡng của từng thuật toán (chưa hiệu chỉnh) cũng lấy từ out-of-fold để so sánh công bằng trên test.
        oof = cross_val_predict(clone(search.best_estimator_), X, y, groups=groups, cv=group_cv, method="predict_proba")[:, 1]
        threshold = pick_thresholds(y, oof)["medium"]
        proba = search.best_estimator_.predict_proba(X_test)[:, 1]
        comparison[name] = {
            "params": {k.replace("model__", ""): v for k, v in search.best_params_.items()}
            | ({"scale_pos_weight": round(float(estimator.get_params()["scale_pos_weight"]), 3)} if name == "xgboost" else {}),
            "cv_roc_auc": round(float(search.best_score_), 4),
            "cv_roc_auc_std": round(float(search.cv_results_["std_test_score"][search.best_index_]), 4),
            "test": {**ranking_metrics(y_test, proba), **classification_metrics(y_test, proba, threshold)},
            "seconds": round(time.perf_counter() - started, 1),
        }
        print(f"    {ALGORITHM_VI[name]:<22} CV AUC {search.best_score_:.3f} | test AUC {comparison[name]['test']['roc_auc']:.3f} "
              f"PR-AUC {comparison[name]['test']['pr_auc']:.3f} F1 {comparison[name]['test']['f1']:.3f} ({comparison[name]['seconds']}s)")

    best = select_one_se({n: (row["cv_roc_auc"], row["cv_roc_auc_std"]) for n, row in comparison.items()})
    calibrator = CalibratedClassifierCV(clone(tuned[best]), method="isotonic", cv=StratifiedKFold(5, shuffle=True, random_state=RANDOM_STATE))
    oof_calibrated = cross_val_predict(calibrator, X, y, groups=groups, cv=group_cv, method="predict_proba")[:, 1]
    thresholds = pick_thresholds(y, oof_calibrated)
    calibrator.fit(X, y)
    proba = calibrator.predict_proba(X_test)[:, 1]
    raw_proba = tuned[best].predict_proba(X_test)[:, 1]
    high = classification_metrics(y_test, proba, thresholds["high"])
    result = {
        "algorithm": best,
        "params": comparison[best]["params"],
        "cv_roc_auc": comparison[best]["cv_roc_auc"],
        "thresholds": thresholds,
        "rows": {"train": int(len(train)), "test": int(len(test)), "positive_rate_train": round(float(y.mean()), 4), "positive_rate_test": round(float(y_test.mean()), 4)},
        "test": {
            **ranking_metrics(y_test, proba),
            "ece": expected_calibration_error(y_test, proba),
            "uncalibrated": {"brier": round(float(brier_score_loss(y_test, raw_proba)), 4), "ece": expected_calibration_error(y_test, raw_proba)},
            **classification_metrics(y_test, proba, thresholds["medium"]),
            "high": {k: high[k] for k in ("threshold", "precision", "recall", "f1")},
        },
        "comparison": comparison,
    }
    print(f"    => {ALGORITHM_VI[best]} hiệu chỉnh: test AUC {result['test']['roc_auc']:.3f}, Recall {result['test']['recall']:.3f}, "
          f"Precision {result['test']['precision']:.3f} @ {thresholds['medium']:.3f}; HIGH @ {thresholds['high']:.3f} "
          f"(P {high['precision']:.3f}, R {high['recall']:.3f}); Brier {result['test']['uncalibrated']['brier']:.3f} -> {result['test']['brier']:.3f}")
    return {"result": result, "model": calibrator, "test_proba": proba, "raw_test_proba": raw_proba, "y_test": y_test, "X_test": X_test}


# ---------------------------------------------------------------- biểu đồ & báo cáo


def plot_curves(label: str, runs: dict[int, dict]) -> list[str]:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    FIGURE_DIR.mkdir(parents=True, exist_ok=True)
    name_vi = LABELS[label]["name_vi"]
    files: list[str] = []

    fig, axes = plt.subplots(1, 2, figsize=(11, 4.6))
    for cutoff, run in runs.items():
        fpr, tpr, _ = roc_curve(run["y_test"], run["test_proba"])
        precision, recall, _ = precision_recall_curve(run["y_test"], run["test_proba"])
        r = run["result"]["test"]
        axes[0].plot(fpr, tpr, label=f"Ngày {cutoff} (AUC {r['roc_auc']:.3f})")
        axes[1].plot(recall, precision, label=f"Ngày {cutoff} (PR-AUC {r['pr_auc']:.3f})")
    axes[0].plot([0, 1], [0, 1], "--", color="grey", linewidth=1)
    axes[0].set(title=f"ROC — {name_vi} (test 2014J)", xlabel="Tỷ lệ báo nhầm (FPR)", ylabel="Recall (TPR)")
    axes[1].axvline(RECALL_TARGET, linestyle=":", color="grey", linewidth=1)
    axes[1].set(title=f"Precision–Recall — {name_vi} (test 2014J)", xlabel="Recall", ylabel="Precision")
    for ax in axes:
        ax.legend(loc="lower right" if ax is axes[0] else "upper right")
        ax.grid(alpha=0.3)
    fig.tight_layout()
    path = FIGURE_DIR / f"roc_pr_{LABELS[label]['file']}.png"
    fig.savefig(path, dpi=150)
    plt.close(fig)
    files.append(path.name)

    fig, ax = plt.subplots(figsize=(7, 4.2))
    algorithms = list(ALGORITHM_VI)
    width = 0.8 / len(algorithms)
    cutoffs = list(runs)
    for i, algo in enumerate(algorithms):
        values = [runs[c]["result"]["comparison"][algo]["test"]["roc_auc"] for c in cutoffs]
        offset = (i - (len(algorithms) - 1) / 2) * width  # các cột đặt đối xứng quanh nhãn mốc
        bars = ax.bar(np.arange(len(cutoffs)) + offset, values, width, label=ALGORITHM_VI[algo])
        ax.bar_label(bars, fmt="%.3f", fontsize=6, rotation=90, padding=2)
    ax.set_xticks(np.arange(len(cutoffs)), [f"Ngày {c}" for c in cutoffs])
    ax.set_ylim(0.5, 1.0)
    ax.set(title=f"So sánh thuật toán — {name_vi} (ROC-AUC test 2014J)", ylabel="ROC-AUC")
    ax.legend(fontsize=8)
    ax.grid(axis="y", alpha=0.3)
    fig.tight_layout()
    path = FIGURE_DIR / f"compare_{LABELS[label]['file']}.png"
    fig.savefig(path, dpi=150)
    plt.close(fig)
    files.append(path.name)

    middle = cutoffs[len(cutoffs) // 2]
    run = runs[middle]
    fig, ax = plt.subplots(figsize=(5.2, 4.6))
    for proba, name in ((run["raw_test_proba"], "Trước hiệu chỉnh"), (run["test_proba"], "Sau hiệu chỉnh")):
        observed, predicted = calibration_curve(run["y_test"], proba, n_bins=10, strategy="quantile")
        ax.plot(predicted, observed, marker="o", label=name)
    ax.plot([0, 1], [0, 1], "--", color="grey", linewidth=1, label="Hoàn hảo")
    ax.set(title=f"Hiệu chỉnh xác suất — {name_vi}, ngày {middle}", xlabel="Xác suất dự đoán", ylabel="Tỷ lệ thực tế")
    ax.legend()
    ax.grid(alpha=0.3)
    fig.tight_layout()
    path = FIGURE_DIR / f"calibration_{LABELS[label]['file']}.png"
    fig.savefig(path, dpi=150)
    plt.close(fig)
    files.append(path.name)

    importance = permutation_importance(run["model"], run["X_test"], run["y_test"], scoring="roc_auc", n_repeats=5, random_state=RANDOM_STATE, n_jobs=1)
    order = np.argsort(importance.importances_mean)
    fig, ax = plt.subplots(figsize=(7, 5))
    ax.barh([FEATURE_LABELS_VI[MODEL_FEATURES[i]] for i in order], importance.importances_mean[order], xerr=importance.importances_std[order], color="#7c3aed")
    ax.set(title=f"Mức quan trọng của feature — {name_vi}, ngày {middle}", xlabel="Giảm ROC-AUC khi xáo trộn feature")
    ax.grid(axis="x", alpha=0.3)
    fig.tight_layout()
    path = FIGURE_DIR / f"importance_{LABELS[label]['file']}.png"
    fig.savefig(path, dpi=150)
    plt.close(fig)
    files.append(path.name)
    run["result"]["permutation_importance"] = {
        MODEL_FEATURES[i]: round(float(importance.importances_mean[i]), 4) for i in order[::-1]
    }
    return files


def write_report(card: dict) -> None:
    lines = [
        "# Mô hình dự đoán nguy cơ (OULAD)",
        "",
        f"Sinh tự động bởi `python -m ml.train` lúc {card['trained_at']} (scikit-learn {card['environment']['sklearn']}).",
        "Chi tiết đầy đủ trong `ml/models/model_card.json`.",
        "",
        "## Thiết kế",
        "",
        f"- **Dữ liệu:** OULAD, huấn luyện trên {', '.join(TRAIN_PRESENTATIONS)}, kiểm thử trên {', '.join(TEST_PRESENTATIONS)} (chia theo thời gian).",
        f"- **Feature ({len(MODEL_FEATURES)}):** chỉ hành vi học tập và kết quả đánh giá; không dùng nhân khẩu học. "
        "Bỏ `events_per_active_day` vì phụ thuộc thang đo (OULAD đếm click, LMS đếm sự kiện).",
        "- **Chọn tham số:** GroupKFold 4 phần theo học phần (`code_module`), chấm ROC-AUC, để mô hình dùng được cho học phần mới.",
        f"- **Thuật toán so sánh ({len(ALGORITHM_VI)}):** {', '.join(ALGORITHM_VI.values())} "
        f"(XGBoost {card['environment'].get('xgboost', '?')}, `tree_method=hist`).",
        "- **Chọn thuật toán:** quy tắc 1-SE — mô hình đơn giản nhất (LR → HistGB → XGBoost → RF) có ROC-AUC CV không thấp hơn mô hình tốt nhất quá một sai số chuẩn.",
        "- **Mất cân bằng lớp:** `class_weight=balanced` (LR, RF, HistGB), `scale_pos_weight` = số mẫu âm / số mẫu dương (XGBoost); "
        "sau đó hiệu chỉnh xác suất bằng isotonic (CalibratedClassifierCV, 5 phần).",
        f"- **Ngưỡng** (chọn trên dự đoán out-of-fold của tập huấn luyện): MEDIUM = ngưỡng cao nhất giữ Recall ≥ {RECALL_TARGET:.2f}; "
        f"HIGH = ngưỡng cao nhất giữ Recall ≥ {HIGH_RECALL_TARGET:.2f} (nhóm xác suất cao nhất, Precision cao hơn).",
        "",
    ]
    for label, meta in LABELS.items():
        per_cutoff = card["models"][label]
        lines += [f"## {meta['name_vi']} — lớp dương: {meta['positive']}", "", "### So sánh thuật toán trên tập test 2014J", "",
                  "| Mốc | Thuật toán | CV ROC-AUC (± độ lệch) | ROC-AUC | PR-AUC | Precision | Recall | F1 |", "| --: | :-- | --: | --: | --: | --: | --: | --: |"]
        for cutoff, result in per_cutoff.items():
            for algo, row in result["comparison"].items():
                chosen = " **(chọn)**" if algo == result["algorithm"] else ""
                t = row["test"]
                lines.append(f"| {cutoff} | {ALGORITHM_VI[algo]}{chosen} | {row['cv_roc_auc']:.3f} ± {row['cv_roc_auc_std']:.3f} | {t['roc_auc']:.3f} | {t['pr_auc']:.3f} | {t['precision']:.3f} | {t['recall']:.3f} | {t['f1']:.3f} |")
        lines += ["", "### Mô hình dùng trong hệ thống (đã hiệu chỉnh)", "",
                  "| Mốc | Thuật toán | ROC-AUC | PR-AUC | Ngưỡng MEDIUM | Precision / Recall / F1 | Ngưỡng HIGH | Precision / Recall | Brier (trước → sau) | ECE (trước → sau) |",
                  "| --: | :-- | --: | --: | --: | :-- | --: | :-- | :-- | :-- |"]
        for cutoff, result in per_cutoff.items():
            t = result["test"]
            lines.append(
                f"| {cutoff} | {ALGORITHM_VI[result['algorithm']]} | {t['roc_auc']:.3f} | {t['pr_auc']:.3f} | {result['thresholds']['medium']:.3f} | "
                f"{t['precision']:.3f} / {t['recall']:.3f} / {t['f1']:.3f} | {result['thresholds']['high']:.3f} | {t['high']['precision']:.3f} / {t['high']['recall']:.3f} | "
                f"{t['uncalibrated']['brier']:.3f} → {t['brier']:.3f} | {t['uncalibrated']['ece']:.3f} → {t['ece']:.3f} |"
            )
        lines += ["", "Ma trận nhầm lẫn tại ngưỡng MEDIUM (test):", ""]
        for cutoff, result in per_cutoff.items():
            cm = result["test"]["confusion_matrix"]
            lines.append(f"- Ngày {cutoff}: TP {cm['tp']:,}, FP {cm['fp']:,}, FN {cm['fn']:,}, TN {cm['tn']:,} (tỷ lệ dương {result['rows']['positive_rate_test']:.1%}).")
        importance = next(iter(r for r in per_cutoff.values() if "permutation_importance" in r), None)
        if importance:
            top = list(importance["permutation_importance"].items())[:5]
            lines += ["", "Feature quan trọng nhất (permutation importance, mốc giữa): " + ", ".join(f"{FEATURE_LABELS_VI[k]} ({v:.3f})" for k, v in top) + "."]
        files = card["figures"].get(label, [])
        lines += [""] + [f"![{f}](figures/{f})" for f in files] + [""]
    lines += ["## Giới hạn", ""] + [f"- {item}" for item in card["limitations"]] + [""]
    (REPORT_DIR / "risk_models.md").write_text("\n".join(lines), encoding="utf-8")


LIMITATIONS = [
    "Huấn luyện trên OULAD (đại học mở ở Anh, học từ xa); hành vi sinh viên LMS của trường có thể khác. Feature phân vị trong lớp giảm lệch thang đo nhưng không loại bỏ hoàn toàn.",
    "Hệ thống chưa có nhãn thật từ LMS: cần thu thập kết quả cuối khóa để đánh giá lại và huấn luyện bổ sung.",
    "Xác suất chỉ là tín hiệu hỗ trợ giảng viên, không dùng để xếp loại hay ra quyết định tự động về sinh viên; sinh viên không thấy điểm nguy cơ thô.",
    "Không dùng thông tin nhân khẩu học nên không đánh giá được công bằng theo nhóm nhân khẩu; cần theo dõi tỷ lệ báo nhầm theo khóa / lớp khi triển khai.",
    "Mỗi mốc có một mô hình; sinh viên nằm giữa hai mốc dùng mô hình của mốc gần nhất đã qua.",
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cutoffs", type=int, nargs="+", default=[28, 56, 84])
    parser.add_argument("--quick", action="store_true", help="ít cây / không tune, để thử nhanh")
    args = parser.parse_args()

    started = time.perf_counter()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    card: dict = {
        "model_version": MODEL_VERSION,
        "trained_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "environment": {"python": platform.python_version(), "sklearn": sklearn.__version__, "xgboost": xgboost.__version__, "numpy": np.__version__, "pandas": pd.__version__},
        "dataset": {
            "name": "OULAD — Open University Learning Analytics Dataset (Kuzilek et al., 2017, CC BY 4.0)",
            "train_presentations": TRAIN_PRESENTATIONS,
            "test_presentations": TEST_PRESENTATIONS,
            "cutoffs_days": args.cutoffs,
        },
        "features": MODEL_FEATURES,
        "feature_labels_vi": {f: FEATURE_LABELS_VI[f] for f in MODEL_FEATURES},
        "excluded_features": {
            "demographics": "giới tính, vùng miền, imd_band, tuổi, khuyết tật, học vấn — đạo đức và LMS không thu thập",
            "events_per_active_day": "phụ thuộc thang đo (click OULAD khác sự kiện LMS)",
        },
        "labels": {label: {"name_vi": meta["name_vi"], "positive_class": meta["positive"]} for label, meta in LABELS.items()},
        "method": {
            "algorithms": list(ALGORITHM_VI.values()),
            "tuning": f"GridSearchCV, GroupKFold({CV_SPLITS}) theo {CV_GROUP}, ROC-AUC",
            "selection": "quy tắc 1-SE theo thứ tự đơn giản: " + " -> ".join(ALGORITHM_VI[a] for a in SIMPLICITY_ORDER),
            "imbalance": "class_weight=balanced (LR, RF, HistGB); scale_pos_weight = neg/pos (XGBoost)",
            "calibration": "CalibratedClassifierCV(isotonic, StratifiedKFold 5)",
            "thresholds": f"ngưỡng cao nhất giữ Recall trên out-of-fold: medium >= {RECALL_TARGET}, high >= {HIGH_RECALL_TARGET}",
            "quick_mode": bool(args.quick),
        },
        "models": {},
        "figures": {},
        "limitations": LIMITATIONS,
        "intended_use": "Cảnh báo sớm cho giảng viên trong LMS (mức LOW / MEDIUM / HIGH kèm lý do), không phải quyết định tự động.",
    }

    for label, meta in LABELS.items():
        runs: dict[int, dict] = {}
        for cutoff in args.cutoffs:
            print(f"[{meta['name_vi']}] mốc {cutoff} ngày")
            runs[cutoff] = train_one(cutoff, label, args.quick)
        card["figures"][label] = plot_curves(label, runs)
        card["models"][label] = {str(c): run["result"] for c, run in runs.items()}
        joblib.dump(
            {"version": MODEL_VERSION, "label": label, "features": MODEL_FEATURES, "models": {c: run["model"] for c, run in runs.items()},
             "thresholds": {c: run["result"]["thresholds"] for c, run in runs.items()}},
            MODEL_DIR / f"{meta['file']}_{MODEL_VERSION}.joblib",
            compress=3,
        )

    card["training_seconds"] = round(time.perf_counter() - started, 1)
    (MODEL_DIR / "model_card.json").write_text(json.dumps(card, ensure_ascii=False, indent=2), encoding="utf-8")
    write_report(card)
    sizes = {p.name: f"{p.stat().st_size / 1e6:.1f} MB" for p in MODEL_DIR.glob("*.joblib")}
    print(f"Xong sau {card['training_seconds']}s. Mô hình: {sizes}. Báo cáo: ml/reports/risk_models.md")


if __name__ == "__main__":
    main()
