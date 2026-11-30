from __future__ import annotations

import csv
import hashlib
import io
import json
import os
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import argparse

from PIL import Image, UnidentifiedImageError

ROOT = Path(__file__).parents[1]
OUTPUT = ROOT / "data" / "dataset_audit"
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def inspect_image(path: Path, root: Path) -> tuple[dict | None, dict | None]:
    relative = path.relative_to(root).as_posix()
    try:
        payload = path.read_bytes()
        with Image.open(io.BytesIO(payload)) as image:
            width, height, mode = image.width, image.height, image.mode
            image.verify()
        return ({"path": relative, "label": path.parent.name if path.parent != root else "unclassified",
                 "width": width, "height": height, "mode": mode,
                 "sha256": hashlib.sha256(payload).hexdigest()}, None)
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        return (None, {"path": relative, "error": str(exc)})


def audit_folder(root: Path) -> dict:
    records = []
    invalid = []
    hashes: dict[str, list[str]] = defaultdict(list)
    class_counts: Counter[str] = Counter()
    modes: Counter[str] = Counter()
    sizes: Counter[str] = Counter()
    paths = [path for path in sorted(root.rglob("*")) if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES]
    workers = min(8, max(2, os.cpu_count() or 2))
    with ThreadPoolExecutor(max_workers=workers) as executor:
        for record, error in executor.map(lambda path: inspect_image(path, root), paths):
            if error:
                invalid.append(error)
                continue
            records.append(record)
            hashes[record["sha256"]].append(record["path"])
            class_counts[record["label"]] += 1
            modes[record["mode"]] += 1
            sizes[f"{record['width']}x{record['height']}"] += 1
    duplicate_groups = [paths for paths in hashes.values() if len(paths) > 1]
    cross_split_duplicates = [
        paths for paths in duplicate_groups
        if {Path(path).parts[0].lower() for path in paths if len(Path(path).parts) > 1} & {"train"}
        and {Path(path).parts[0].lower() for path in paths if len(Path(path).parts) > 1} & {"test"}
    ]
    return {
        "root": str(root), "valid_images": len(records), "invalid_images": invalid,
        "class_counts": dict(sorted(class_counts.items())), "class_count": len(class_counts),
        "mode_counts": dict(modes), "common_dimensions": dict(sizes.most_common(20)),
        "duplicates": duplicate_groups, "cross_split_duplicates": cross_split_duplicates,
        "manifest": records, "hashes": hashes,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate the selected training sources, dimensions, color modes and exact duplicates.")
    parser.add_argument("--plantvillage-root", type=Path, default=ROOT / "data" / "plantvillage" / "raw" / "color")
    parser.add_argument("--plantdoc-root", type=Path, default=ROOT / "data" / "plantdoc")
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    datasets = {
        "plantdoc": audit_folder(args.plantdoc_root),
        "plantvillage_color": audit_folder(args.plantvillage_root),
    }
    common_hashes = set(datasets["plantdoc"]["hashes"]) & set(datasets["plantvillage_color"]["hashes"])
    cross_dataset_duplicates = [
        {"sha256": digest, "plantdoc": datasets["plantdoc"]["hashes"][digest], "plantvillage_color": datasets["plantvillage_color"]["hashes"][digest]}
        for digest in sorted(common_hashes)
    ]
    report = {
        "audited_at_utc": datetime.now(timezone.utc).isoformat(),
        "source_roots": {"plantdoc": str(args.plantdoc_root.resolve()), "plantvillage_color": str(args.plantvillage_root.resolve())},
    }
    report.update({
        name: {key: value for key, value in audit.items() if key not in {"manifest", "hashes"}}
        for name, audit in datasets.items()
    })
    report["cross_dataset_duplicates"] = cross_dataset_duplicates
    (OUTPUT / "dataset_audit.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    for name, audit in datasets.items():
        filename = "plantvillage_manifest.csv" if name == "plantvillage_color" else f"{name}_manifest.csv"
        with (OUTPUT / filename).open("w", newline="", encoding="utf-8") as stream:
            writer = csv.DictWriter(stream, fieldnames=["path", "label", "width", "height", "mode", "sha256"])
            writer.writeheader()
            writer.writerows(audit["manifest"])
    print(json.dumps({"plantdoc": report["plantdoc"], "plantvillage_color": report["plantvillage_color"], "cross_dataset_duplicate_groups": len(cross_dataset_duplicates)}, indent=2, ensure_ascii=False)[:12000])


if __name__ == "__main__":
    main()
