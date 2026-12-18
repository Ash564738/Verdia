from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np


def classification_metrics(
    y_true: Sequence[int],
    probabilities: Sequence[Sequence[float]],
    labels: Sequence[str],
    bootstrap_samples: int = 1000,
    seed: int = 42,
    macro_label_indices: Sequence[int] | None = None,
) -> dict[str, Any]:
    """Tính các chỉ số đánh giá từ nhãn thật và điểm xác suất của model.

    Mỗi hàng probabilities là điểm model cho mọi lớp của một ảnh; y_true
    là chỉ số lớp đúng tương ứng.
    """
    truth = np.asarray(y_true, dtype=np.int64)
    scores = np.asarray(probabilities, dtype=np.float64)
    class_count = len(labels)
    if truth.ndim != 1 or truth.size == 0:
        raise ValueError("Evaluation requires at least one one-dimensional target")
    if class_count == 0 or scores.shape != (truth.size, class_count):
        raise ValueError("Probability shape must match the sample count and class labels")
    if not np.isfinite(scores).all() or (scores < 0).any() or (scores > 1).any():
        raise ValueError("Probabilities must be finite values between zero and one")
    if (truth < 0).any() or (truth >= class_count).any():
        raise ValueError("Targets must refer to an existing class index")
    if bootstrap_samples < 0:
        raise ValueError("bootstrap_samples cannot be negative")
    macro_indices = np.asarray(
        list(range(class_count)) if macro_label_indices is None else macro_label_indices,
        dtype=np.int64,
    )
    if macro_indices.ndim != 1 or macro_indices.size == 0:
        raise ValueError("macro_label_indices must contain at least one class index")
    if (macro_indices < 0).any() or (macro_indices >= class_count).any():
        raise ValueError("macro_label_indices must refer to existing class indices")
    if np.unique(macro_indices).size != macro_indices.size:
        raise ValueError("macro_label_indices must not contain duplicates")

    # Dự đoán là lớp có điểm cao nhất; confidence là điểm cao nhất đó.
    predictions = scores.argmax(axis=1)
    confidence = scores.max(axis=1)
    # Ma trận nhầm lẫn: hàng là lớp thật, cột là lớp model đoán.
    confusion = np.bincount(
        truth * class_count + predictions,
        minlength=class_count * class_count,
    ).reshape(class_count, class_count)
    support = confusion.sum(axis=1)
    predicted_count = confusion.sum(axis=0)
    true_positive = np.diag(confusion)
    # Precision: trong các ảnh bị gọi là lớp này, đúng bao nhiêu.
    # Recall: trong các ảnh thật sự thuộc lớp này, tìm ra được bao nhiêu.
    # F1 kết hợp precision và recall thành một điểm cân bằng.
    precision = np.divide(true_positive, predicted_count, out=np.zeros(class_count), where=predicted_count > 0)
    recall = np.divide(true_positive, support, out=np.zeros(class_count), where=support > 0)
    f1 = np.divide(2 * precision * recall, precision + recall, out=np.zeros(class_count), where=(precision + recall) > 0)
    # ECE so confidence với tỷ lệ đúng trong 15 nhóm điểm; càng thấp thường
    # nghĩa là mức tự tin gần với độ đúng thực tế hơn.
    bins = np.minimum((confidence * 15).astype(np.int64), 14)
    ece = 0.0
    for bin_index in range(15):
        selected = bins == bin_index
        if selected.any():
            ece += float(selected.mean()) * abs(float((predictions[selected] == truth[selected]).mean()) - float(confidence[selected].mean()))
    one_hot = np.eye(class_count, dtype=np.float64)[truth]
    # Top-3 được tính đúng nếu nhãn thật nằm trong ba lớp điểm cao nhất.
    top_k = np.argpartition(scores, -min(3, class_count), axis=1)[:, -min(3, class_count):]
    per_class = {
        labels[index]: {
            "precision": float(precision[index]),
            "recall": float(recall[index]),
            "f1": float(f1[index]),
            "support": int(support[index]),
        }
        for index in range(class_count)
    }

    # Macro lấy trung bình ngang nhau giữa lớp; weighted tính trọng số theo
    # số ảnh từng lớp. Cả hai cần thiết khi lớp có số ảnh chênh lệch.
    report: dict[str, Any] = {
        "samples": int(truth.size),
        "accuracy": float((predictions == truth).mean()),
        "top3_accuracy": float((top_k == truth[:, None]).any(axis=1).mean()),
        "macro_precision": float(precision[macro_indices].mean()),
        "macro_recall": float(recall[macro_indices].mean()),
        "macro_f1": float(f1[macro_indices].mean()),
        "macro_average_labels": [labels[int(index)] for index in macro_indices],
        "weighted_precision": float(np.average(precision, weights=support)),
        "weighted_recall": float(np.average(recall, weights=support)),
        "weighted_f1": float(np.average(f1, weights=support)),
        "expected_calibration_error_15_bins": ece,
        "brier_score": float(np.square(scores - one_hot).sum(axis=1).mean()),
        "confusion_matrix": {"labels": list(labels), "matrix": confusion.tolist()},
        "per_class": per_class,
    }
    if bootstrap_samples:
        # Lấy mẫu lặp có hoàn lại để ước lượng khoảng dao động 95% của accuracy
        # và Macro-F1, thay vì coi một con số trên tập hữu hạn là tuyệt đối.
        rng = np.random.default_rng(seed)
        accuracy_samples = np.empty(bootstrap_samples, dtype=np.float64)
        macro_f1_samples = np.empty(bootstrap_samples, dtype=np.float64)
        for sample_index in range(bootstrap_samples):
            indices = rng.integers(0, truth.size, size=truth.size)
            sample_truth = truth[indices]
            sample_predictions = predictions[indices]
            sample_confusion = np.bincount(
                sample_truth * class_count + sample_predictions,
                minlength=class_count * class_count,
            ).reshape(class_count, class_count)
            sample_tp = np.diag(sample_confusion)
            sample_precision = np.divide(
                sample_tp,
                sample_confusion.sum(axis=0),
                out=np.zeros(class_count),
                where=sample_confusion.sum(axis=0) > 0,
            )
            sample_recall = np.divide(
                sample_tp,
                sample_confusion.sum(axis=1),
                out=np.zeros(class_count),
                where=sample_confusion.sum(axis=1) > 0,
            )
            sample_f1 = np.divide(
                2 * sample_precision * sample_recall,
                sample_precision + sample_recall,
                out=np.zeros(class_count),
                where=(sample_precision + sample_recall) > 0,
            )
            accuracy_samples[sample_index] = (sample_predictions == sample_truth).mean()
            macro_f1_samples[sample_index] = sample_f1[macro_indices].mean()
        report["accuracy_95pct_bootstrap_ci"] = np.quantile(accuracy_samples, [0.025, 0.975]).tolist()
        report["macro_f1_95pct_bootstrap_ci"] = np.quantile(macro_f1_samples, [0.025, 0.975]).tolist()
        report["bootstrap_samples"] = bootstrap_samples
    return report


