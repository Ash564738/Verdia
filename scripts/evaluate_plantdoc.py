from __future__ import annotations

import argparse
import csv
import hashlib
import json
import time
from collections import defaultdict
from pathlib import Path

import yaml

if __package__:
    from .evaluation_metrics import classification_metrics
else:
    from evaluation_metrics import classification_metrics


def main() -> None:
    """Đánh giá riêng khả năng dùng model trên ảnh PlantDoc chưa dùng để train."""
    parser = argparse.ArgumentParser(description="Cross-domain and unknown-class evaluation on held-out PlantDoc/test.")
    parser.add_argument("--checkpoint", type=Path, default=Path("models/plant_health.pt"))
    parser.add_argument("--validation-manifest", type=Path, default=Path("data/prepared/plantvillage/manifest.csv"))
    parser.add_argument("--plantdoc-root", type=Path, default=Path("data/plantdoc/test"))
    parser.add_argument("--mapping", type=Path, default=Path("label_mapping.yaml"))
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    import torch
    import numpy as np
    from PIL import Image
    from torch.utils.data import DataLoader, Dataset
    from torchvision import transforms

    metadata = json.loads(args.checkpoint.with_suffix(".metadata.json").read_text(encoding="utf-8"))
    classes = metadata["classes"]
    class_to_index = {name: index for index, name in enumerate(classes)}
    mapping_document = yaml.safe_load(args.mapping.read_text(encoding="utf-8"))
    # Chỉ so sánh lớp có ánh xạ đã duyệt; nhãn ngoài registry được xem là unknown.
    mapping = {
        row["original_label"]: row["canonical_label"]
        for row in mapping_document["mappings"]
        if row["dataset_name"] == "PlantDoc"
        and row["mapping_status"] in {"exact", "verified"}
        and row["canonical_label"]
    }
    audit_path = Path("data/dataset_audit/dataset_audit.json")
    # Audit đánh dấu ảnh PlantDoc test bị trùng với train; loại chúng khỏi điểm test.
    excluded_test_paths: set[str] = set()
    if audit_path.exists():
        audit = json.loads(audit_path.read_text(encoding="utf-8"))
        for group in audit.get("plantdoc", {}).get("cross_split_duplicates", []):
            for relative in group:
                if relative.startswith("test/"):
                    excluded_test_paths.add((args.plantdoc_root.parent / relative).resolve().as_posix().lower())
    size = int(metadata.get("image_size", 224))
    transform = transforms.Compose([transforms.Resize((size, size)), transforms.ToTensor(), transforms.Normalize([.485, .456, .406], [.229, .224, .225])])
    model = torch.jit.load(str(args.checkpoint), map_location="cpu").eval()

    # Ngưỡng confidence chỉ được hiệu chỉnh từ validation PlantVillage,
    # tuyệt đối không chọn ngưỡng dựa trên kết quả test PlantDoc.
    validation = [row for row in csv.DictReader(args.validation_manifest.open(encoding="utf-8", newline="")) if row["split"] == "validation" and row["label"] in class_to_index]
    class ValidationDataset(Dataset):
        def __len__(self): return len(validation)
        def __getitem__(self, index):
            row = validation[index]
            with Image.open(row["path"]) as image: return transform(image.convert("RGB"))
    validation_scores = []
    with torch.inference_mode():
        for images in DataLoader(ValidationDataset(), batch_size=32, num_workers=0):
            validation_scores.extend(model(images).softmax(1).max(1).values.tolist())
    if not validation_scores:
        raise SystemExit("Validation split is empty; threshold calibration must use validation data")
    # Phân vị 5% đặt ngưỡng sao cho khoảng 5% ảnh validation in-domain
    # có confidence thấp hơn ngưỡng này.
    threshold = float(np.quantile(validation_scores, 0.05))

    # Folder cha là nhãn gốc PlantDoc; mapping bên trên đổi nó sang nhãn chuẩn.
    rows = []
    excluded_duplicates = 0
    for path in sorted(args.plantdoc_root.rglob("*")):
        if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
            if path.resolve().as_posix().lower() in excluded_test_paths:
                excluded_duplicates += 1
                continue
            source_label = path.parent.name
            mapped_label = mapping.get(source_label)
            rows.append((path, source_label, mapped_label))
    if not rows:
        raise SystemExit(f"No PlantDoc images found in {args.plantdoc_root}")

    y_true: list[int] = []
    known_probabilities: list[list[float]] = []
    known_scores: list[float] = []
    unknown_scores: list[float] = []
    rejected_known = accepted_unknown = unknown_total = 0
    inference_seconds = 0.0
    with torch.inference_mode():
        for path, source_label, mapped_label in rows:
            with Image.open(path) as image:
                tensor = transform(image.convert("RGB")).unsqueeze(0)
            started = time.perf_counter()
            probabilities = model(tensor).softmax(1)[0]
            inference_seconds += time.perf_counter() - started
            score = float(probabilities.max())
            prediction = int(probabilities.argmax())
            # Nhãn đã ánh xạ: tính độ đúng. Nhãn chưa ánh xạ: đo confidence
            # để báo riêng, không giả vờ biết lớp đúng của ảnh.
            if mapped_label in class_to_index:
                y_true.append(class_to_index[mapped_label])
                known_probabilities.append(probabilities.tolist())
                known_scores.append(score)
                rejected_known += int(score < threshold)
            else:
                unknown_scores.append(score)
                unknown_total += 1
                accepted_unknown += int(score >= threshold)
    auc_pairs = [(known, unknown) for known in known_scores for unknown in unknown_scores]
    auroc = sum(1.0 if known > unknown else 0.5 if known == unknown else 0.0 for known, unknown in auc_pairs) / len(auc_pairs) if auc_pairs else None
    fpr95 = None
    if known_scores and unknown_scores:
        threshold_95_tpr = float(np.quantile(known_scores, 0.05))
        fpr95 = sum(score >= threshold_95_tpr for score in unknown_scores) / len(unknown_scores)
    observed_class_indices = sorted(set(y_true))
    # Tính chất lượng phân loại chỉ trên các lớp đã biết và có ground truth.
    mapped_metrics = (
        classification_metrics(
            y_true,
            known_probabilities,
            classes,
            macro_label_indices=observed_class_indices,
        )
        if y_true
        else None
    )
    active_checkpoint = args.checkpoint.with_suffix(".pth")
    if not active_checkpoint.is_file():
        active_checkpoint = args.checkpoint
    # Lưu cả metric lẫn số ảnh bị từ chối/unknown để không chỉ nhìn accuracy.
    report = {
        "dataset": "PlantDoc official test",
        "label_mapping_file": str(args.mapping),
        "label_mapping_statuses_used": ["exact", "verified"],
        "label_mapping_sha256": hashlib.sha256(args.mapping.read_bytes()).hexdigest(),
        "validation_manifest_sha256": hashlib.sha256(args.validation_manifest.read_bytes()).hexdigest(),
        "checkpoint_sha256": hashlib.sha256(active_checkpoint.read_bytes()).hexdigest(),
        "threshold": threshold,
        "threshold_source": "PlantVillage validation fifth percentile; no test threshold tuning",
        "mapped_known_samples": len(y_true),
        "plantdoc_test_exact_duplicates_excluded": excluded_duplicates,
        "model_size_bytes": args.checkpoint.stat().st_size,
        "state_dict_size_bytes": active_checkpoint.stat().st_size,
        "total_inference_seconds": inference_seconds,
        "inference_latency_ms_per_image": inference_seconds * 1000 / len(rows),
        "known_rejection_rate": rejected_known / len(known_scores) if known_scores else None,
        "unknown_samples": unknown_total,
        "unknown_acceptance_rate": accepted_unknown / unknown_total if unknown_total else None,
        "known_vs_unknown_max_softmax_auroc": auroc,
        "known_vs_unknown_fpr95": fpr95,
        "mapped_metrics": mapped_metrics,
        "mapped_test_classes": [classes[index] for index in observed_class_indices],
        "unmapped_source_classes": sorted({source_label for _, source_label, mapped_label in rows if not mapped_label}),
        "limitations": ["Unknown examples are PlantDoc leaf classes whose labels do not map safely to PlantVillage classes; this is not a non-leaf photo benchmark.", "Unmapped classes are treated as unknown rather than included in closed-set accuracy."],
    }
    output = args.output or args.checkpoint.with_suffix(".plantdoc-evaluation.json")
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    # Backend load file này để trả uncertain khi confidence dưới ngưỡng.
    args.checkpoint.with_suffix(".threshold.json").write_text(json.dumps({
        "confidence_threshold": threshold,
        "method": "5th percentile of PlantVillage validation max-softmax confidence",
        "target_in_domain_rejection_rate": 0.05,
        "calibration_dataset": "PlantVillage validation",
        "ood_test_used_for_calibration": False,
    }, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
