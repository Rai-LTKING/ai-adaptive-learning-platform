import numpy as np
import pytest

from ml.features import FEATURE_COLUMNS, MODEL_FEATURES
from ml.train import (
    ALGORITHM_VI,
    SIMPLICITY_ORDER,
    balance_classes,
    candidates,
    classification_metrics,
    expected_calibration_error,
    pick_thresholds,
    select_one_se,
)


def test_model_features_drop_the_scale_dependent_activity_count():
    assert "events_per_active_day" in FEATURE_COLUMNS
    assert "events_per_active_day" not in MODEL_FEATURES
    assert set(MODEL_FEATURES) < set(FEATURE_COLUMNS)


def test_thresholds_keep_recall_targets_and_high_is_stricter():
    rng = np.random.default_rng(0)
    y = rng.integers(0, 2, 4000)
    proba = np.clip(0.35 * y + rng.normal(0.35, 0.18, 4000), 0, 1)
    result = pick_thresholds(y, proba)
    assert result["high"] >= result["medium"]
    medium = classification_metrics(y, proba, result["medium"])
    high = classification_metrics(y, proba, result["high"])
    assert medium["recall"] >= 0.80 and high["recall"] >= 0.50
    assert high["precision"] >= medium["precision"]
    # ngưỡng là ngưỡng CAO NHẤT còn giữ được Recall mục tiêu
    assert classification_metrics(y, proba, result["medium"] + 0.02)["recall"] < 0.80


def test_thresholds_on_a_perfect_ranking():
    y = np.array([0, 0, 0, 0, 1, 1, 1, 1])
    proba = np.array([0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9])
    result = pick_thresholds(y, proba)
    assert result["medium"] == pytest.approx(0.6)   # cả 4 SV nguy cơ: Recall 1.0
    assert result["high"] == pytest.approx(0.8)     # cao nhất còn Recall >= 0.5 (2/4)


def test_metrics_and_calibration_error():
    y = np.array([0, 1, 1, 0])
    m = classification_metrics(y, np.array([0.2, 0.9, 0.4, 0.6]), 0.5)
    assert m["confusion_matrix"] == {"tn": 1, "fp": 1, "fn": 1, "tp": 1}
    assert m["precision"] == 0.5 and m["recall"] == 0.5
    assert expected_calibration_error(np.array([0, 1] * 50), np.full(100, 0.5)) == 0.0
    assert expected_calibration_error(np.ones(10), np.full(10, 0.2)) == pytest.approx(0.8)


def test_one_se_rule_prefers_the_simplest_model_within_noise():
    scores = {"logistic_regression": (0.642, 0.03), "hist_gradient_boosting": (0.633, 0.03), "random_forest": (0.647, 0.02)}
    assert select_one_se(scores) == "logistic_regression"   # 0.642 >= 0.647 - 0.02/2
    scores = {"logistic_regression": (0.60, 0.01), "hist_gradient_boosting": (0.645, 0.01), "random_forest": (0.65, 0.02)}
    assert select_one_se(scores) == "hist_gradient_boosting"
    assert select_one_se({"logistic_regression": (0.5, 0.0), "random_forest": (0.9, 0.0)}) == "random_forest"


def test_one_se_rule_with_xgboost_between_histgb_and_random_forest():
    scores = {
        "logistic_regression": (0.60, 0.01), "hist_gradient_boosting": (0.62, 0.01),
        "xgboost": (0.648, 0.01), "random_forest": (0.65, 0.01),
    }
    assert select_one_se(scores) == "xgboost"   # 0.648 >= 0.65 - 0.01/2, đơn giản hơn RF
    scores["hist_gradient_boosting"] = (0.647, 0.01)
    assert select_one_se(scores) == "hist_gradient_boosting"


def test_four_algorithms_are_compared_in_both_modes():
    assert SIMPLICITY_ORDER == ["logistic_regression", "hist_gradient_boosting", "xgboost", "random_forest"]
    assert set(SIMPLICITY_ORDER) == set(ALGORITHM_VI)
    for quick in (False, True):
        assert set(candidates(quick)) == set(ALGORITHM_VI)
    _, grid = candidates()["xgboost"]
    assert grid == {"max_depth": [3, 5], "learning_rate": [0.05, 0.1], "n_estimators": [200, 400]}


def test_xgboost_gets_scale_pos_weight_from_class_ratio():
    y = np.array([0] * 30 + [1] * 10)
    xgb, _ = candidates(quick=True)["xgboost"]
    assert balance_classes("xgboost", xgb, y).get_params()["scale_pos_weight"] == pytest.approx(3.0)
    assert xgb.get_params()["scale_pos_weight"] is None   # không sửa estimator gốc
    lr, _ = candidates(quick=True)["logistic_regression"]
    assert balance_classes("logistic_regression", lr, y) is lr
