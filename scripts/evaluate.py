from __future__ import annotations

import argparse
import csv
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

if __package__:
    from .evaluation_metrics import classification_metrics
else:
    from evaluation_metrics import classification_metrics

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    """Đo chất lượng checkpoint trên một split PlantVillage đã chuẩn bị sẵn."""
    parser = argparse.ArgumentParser(description="Evaluate a frozen checkpoint on a named held-out split.")
    parser.add_argument(
        "--manifest",
        type=Path,
        required=True,
        help="Prepared dataset manifest; this evaluator uses the offline PlantVillage split, not logged-in web uploads",
    )
    parser.add_argument("--split", choices=["test", "validation"], default="test")
    parser.add_argument("--checkpoint", type=Path, default=Path("models/plant_health.pt"))
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if not args.checkpoint.exists():
        raise SystemExit(f"Checkpoint not found: {args.checkpoint}. Train a model first.")
    try:
        import torch
        from PIL import Image
        from torch.utils.data import DataLoader, Dataset
        from torchvision import transforms
    except ImportError as exc:
        raise SystemExit("Evaluation requires torch, torchvision and Pillow") from exc

    # Lấy đúng thứ tự lớp của checkpoint. Manifest phải khớp thứ tự này
    # để nhãn đúng được so với đúng đầu ra của model.
    metadata_path = args.checkpoint.with_suffix(".metadata.json")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8")) if metadata_path.exists() else {}
    classes = metadata.get("classes") or [line.strip() for line in args.checkpoint.with_suffix(".labels.txt").read_text(encoding="utf-8").splitlines() if line.strip()]
    class_to_index = {name: index for index, name in enumerate(classes)}
    manifest_rows = list(csv.DictReader(args.manifest.open(encoding="utf-8", newline="")))
    # Chỉ lấy split được yêu cầu (thường là test); không dùng ảnh upload người dùng.
    rows = [row for row in manifest_rows if row["split"] == args.split]
    if not rows:
        raise SystemExit(f"No compatible rows found for split={args.split}")
    if any(not ((row.get("source") or "").startswith("PlantVillage") or row.get("dataset") == "PlantVillage Color") for row in rows):
        raise SystemExit("This evaluator accepts PlantVillage-only splits; use evaluate_plantdoc.py for PlantDoc")
    incompatible = [row for row in rows if row.get("label") not in class_to_index]
    if incompatible:
        raise SystemExit(
            f"{len(incompatible)} {args.split} rows have labels outside the checkpoint class map; "
            "refusing to report metrics on a silently filtered subset"
        )
    for row in rows:
        if row.get("class_index") and int(row["class_index"]) != class_to_index[row["label"]]:
            raise SystemExit(f"Manifest class_index does not match checkpoint label order for {row['label']!r}")
    size = int(metadata.get("image_size", 224))
    # Tiền xử lý phải giống lúc train và lúc API dự đoán để kết quả so sánh công bằng.
    transform = transforms.Compose([
        transforms.Resize((size, size)), transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    class ManifestDataset(Dataset):
        """Đọc từng ảnh test cùng nhãn đúng từ manifest."""

        def __len__(self):
            return len(rows)

        def __getitem__(self, index):
            row = rows[index]
            image_path = Path(row["path"])
            if not image_path.is_absolute():
                image_path = PROJECT_ROOT / image_path
            with Image.open(image_path) as image:
                return transform(image.convert("RGB")), class_to_index[row["label"]]

    # Chạy model ở chế độ chỉ dự đoán; không cập nhật trọng số khi đánh giá.
    model = torch.jit.load(str(args.checkpoint), map_location="cpu").eval()
    y_true: list[int] = []
    probability_rows: list[list[float]] = []
    inference_seconds = 0.0
    with torch.inference_mode():
        for images, labels in DataLoader(ManifestDataset(), batch_size=args.batch_size, num_workers=0):
            started = time.perf_counter()
            probabilities = model(images).softmax(dim=1)
            inference_seconds += time.perf_counter() - started
            y_true.extend(labels.tolist())
            probability_rows.extend(probabilities.tolist())
    # So dự đoán với đáp án thật để tính accuracy, Macro-F1, top-3 và các chỉ số khác.
    metrics = classification_metrics(y_true, probability_rows, classes)
    active_checkpoint = args.checkpoint.with_suffix(".pth")
    if not active_checkpoint.is_file():
        active_checkpoint = args.checkpoint
    checkpoint_sha256 = hashlib.sha256(active_checkpoint.read_bytes()).hexdigest()
    expected_checkpoint_sha256 = metadata.get("checkpoint_sha256")
    if expected_checkpoint_sha256 and expected_checkpoint_sha256 != checkpoint_sha256:
        raise SystemExit("Checkpoint SHA-256 does not match its model metadata")
    source_names = sorted({row.get("source") or row.get("dataset") or "unknown" for row in rows})
    # Báo cáo kèm hash manifest/checkpoint để biết chính xác cặp dữ liệu-model
    # nào đã tạo ra những con số này.
    report = {
        "dataset": "PlantVillage official test" if args.split == "test" else "PlantVillage validation",
        "split": args.split,
        "source_datasets": source_names,
        "evaluated_at_utc": datetime.now(timezone.utc).isoformat(),
        "manifest_sha256": hashlib.sha256(args.manifest.read_bytes()).hexdigest(),
        "checkpoint_sha256": checkpoint_sha256,
        "model_size_bytes": args.checkpoint.stat().st_size,
        "state_dict_size_bytes": active_checkpoint.stat().st_size,
        "total_inference_seconds": inference_seconds,
        "inference_latency_ms_per_image": inference_seconds * 1000 / len(y_true),
        **metrics,
    }
    default_name = ".evaluation.json" if args.split == "test" else ".validation-evaluation.json"
    output = args.output or args.checkpoint.with_suffix(default_name)
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
