from __future__ import annotations

import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    model_dir = ROOT / "models"
    registry_path = ROOT / "data/registry/canonical_classes.csv"
    training_path = model_dir / "plant_health.training.json"
    rows = list(csv.DictReader(registry_path.open(encoding="utf-8-sig", newline="")))
    rows.sort(key=lambda row: int(row["class_index"]))
    classes = [row["model_label"] for row in rows]
    if len(classes) != len(set(classes)):
        raise SystemExit("Duplicate model labels in canonical registry")
    training = json.loads(training_path.read_text(encoding="utf-8")) if training_path.exists() else {}
    history = training.get("history", [])
    best = max(history, key=lambda row: float(row.get("validation_macro_f1", -1)), default={})
    checkpoint = model_dir / "plant_health.pth"
    if not checkpoint.exists():
        raise SystemExit("Checkpoint state dict is missing; refusing to register metadata without model weights")
    class_to_idx = {label: index for index, label in enumerate(classes)}
    idx_to_class = {str(index): label for index, label in enumerate(classes)}
    class_to_canonical = {row["model_label"]: row["canonical_class_id"] for row in rows}
    (model_dir / "plant_health.labels.txt").write_text("\n".join(classes) + "\n", encoding="utf-8")
    (model_dir / "class_to_idx.json").write_text(json.dumps(class_to_idx, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (model_dir / "idx_to_class.json").write_text(json.dumps(idx_to_class, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (model_dir / "class_to_canonical.json").write_text(json.dumps(class_to_canonical, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    metadata = {
        "architecture": "efficientnet_b0",
        "version": "1.0.0",
        "classes": classes,
        "canonical_classes": class_to_canonical,
        "registry_version": "plant-disease-v1",
        "image_size": 224,
        "gradcam_layer": "features.8",
        "normalization": {"mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225]},
        "pretrained": True,
        "best_validation_macro_f1": float(best.get("validation_macro_f1", 0.0)),
        "epoch": int(best.get("epoch", 0)),
        "seed": 42,
        "manifest": "data/manifests/final_train.csv",
        "max_per_class": 0,
        "class_weighting": training.get("class_weighting", "none"),
        "selection_metric": "validation_macro_f1",
        "train_images": int(training.get("train_images", 38940)),
        "validation_images": int(training.get("validation_images", 4338)),
        "checkpoint_sha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
        "metadata_provenance": "Reconstructed from committed checkpoint, training history, and reviewed registry; weights were not changed.",
    }
    (model_dir / "plant_health.metadata.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"checkpoint": checkpoint.name, "classes": len(classes), "epoch": metadata["epoch"], "validation_macro_f1": metadata["best_validation_macro_f1"], "class_weighting": metadata["class_weighting"], "sha256": metadata["checkpoint_sha256"]}, indent=2))


if __name__ == "__main__":
    main()
