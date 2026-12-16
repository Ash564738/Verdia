from __future__ import annotations

import pytest

from scripts.evaluation_metrics import classification_metrics


def test_classification_metrics_include_weighted_scores_calibration_and_intervals() -> None:
    report = classification_metrics(
        [0, 0, 1, 1],
        [
            [0.8, 0.1, 0.05, 0.05],
            [0.2, 0.7, 0.05, 0.05],
            [0.1, 0.8, 0.05, 0.05],
            [0.1, 0.2, 0.65, 0.05],
        ],
        ["healthy", "early_blight", "late_blight", "other"],
        bootstrap_samples=20,
    )

    assert report["accuracy"] == 0.5
    assert report["top3_accuracy"] == 1.0
    assert report["weighted_precision"] == pytest.approx(0.75)
    assert report["weighted_recall"] == pytest.approx(0.5)
    assert report["weighted_f1"] == pytest.approx((2 / 3 + 0.5) / 2)
    assert report["per_class"]["late_blight"]["support"] == 0
    assert report["confusion_matrix"]["matrix"][0] == [1, 1, 0, 0]
    assert 0 <= report["brier_score"] <= 2
    assert len(report["accuracy_95pct_bootstrap_ci"]) == 2
    assert report["bootstrap_samples"] == 20


def test_classification_metrics_reject_invalid_probability_shapes() -> None:
    with pytest.raises(ValueError, match="Probability shape"):
        classification_metrics([0], [[0.8, 0.2]], ["only_class"])


def test_macro_metrics_can_exclude_classes_absent_from_an_external_test_set() -> None:
    report = classification_metrics(
        [0, 0, 1, 1],
        [
            [0.8, 0.1, 0.05, 0.05],
            [0.2, 0.7, 0.05, 0.05],
            [0.1, 0.8, 0.05, 0.05],
            [0.1, 0.2, 0.65, 0.05],
        ],
        ["present_a", "present_b", "absent_a", "absent_b"],
        bootstrap_samples=20,
        macro_label_indices=[0, 1],
    )

    assert report["macro_f1"] == pytest.approx((2 / 3 + 0.5) / 2)
    assert report["macro_average_labels"] == ["present_a", "present_b"]
