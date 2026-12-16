from __future__ import annotations

import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    parser = argparse.ArgumentParser(description="Check split integrity, class indices, and train/validation/test leakage.")
    parser.add_argument("--manifest", type=Path, default=Path("data/prepared/plantvillage/manifest.csv"))
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    manifest_path = args.manifest
    rows = list(csv.DictReader(manifest_path.open(encoding="utf-8", newline="")))
    registry_rows = list(csv.DictReader((ROOT / "data/registry/canonical_classes.csv").open(encoding="utf-8-sig", newline="")))
    registry_by_index = {int(row["class_index"]): row["model_label"] for row in registry_rows}
    if not registry_by_index or sorted(registry_by_index) != list(range(len(registry_by_index))):
        raise SystemExit("Canonical class registry must contain a non-empty contiguous class_index sequence")
    expected_splits = {"train", "validation", "test"}
    if {row["split"] for row in rows} != expected_splits:
        raise SystemExit(f"Unexpected split names: {sorted({row['split'] for row in rows})}")
    counts = Counter(row["split"] for row in rows)
    labels_by_index: dict[int, str] = {}
    class_counts: dict[str, Counter[str]] = defaultdict(Counter)
    groups: dict[str, set[str]] = defaultdict(set)
    paths: dict[str, set[str]] = defaultdict(set)
    for row in rows:
        label = row.get("canonical_label", "")
        index_value = row.get("class_index", "")
        if label and index_value:
            index = int(index_value)
            if index in labels_by_index and labels_by_index[index] != label:
                raise SystemExit(f"class_index {index} maps to multiple canonical labels")
            labels_by_index[index] = label
            class_counts[row["split"]][label] += 1
            groups[row["split"]].add(row["group_id"])
        elif row["split"] in {"train", "validation"}:
            raise SystemExit("A train/validation row lacks an explicit canonical label/class index")
        if row.get("path"):
            paths[row["split"]].add(Path(row["path"]).resolve().as_posix().lower())
        if row["split"] in {"train", "validation"} and row.get("source", "").startswith(("PlantVillage", "PlantDoc")) is False:
            raise SystemExit(f"Unsupported training source: {row.get('source')!r}")
        if row["split"] == "test" and not row.get("source", "").endswith("official-test"):
            raise SystemExit(f"Test rows must be official held-out source rows: {row.get('source')!r}")
    if labels_by_index != registry_by_index:
        raise SystemExit("Manifest class indices/labels do not match the active canonical registry")
    for split in ("train", "validation"):
        if set(class_counts[split]) != set(registry_by_index.values()):
            raise SystemExit(f"Split {split} does not contain every active registry class")
    overlaps = {}
    for left, right in (("train", "validation"), ("train", "test"), ("validation", "test")):
        group_overlap = groups[left] & groups[right]
        path_overlap = paths[left] & paths[right]
        overlaps[f"{left}_{right}"] = {"group_count": len(group_overlap), "path_count": len(path_overlap)}
        if group_overlap or path_overlap:
            raise SystemExit(f"Group/path leakage detected between {left} and {right}: {overlaps[f'{left}_{right}']}")
    fallback = {
        split: sum(
            row["split"] == split
            and row.get("source", "").startswith("PlantVillage")
            and row.get("group_source") not in {None, "leaf-map"}
            for row in rows
        )
        for split in sorted(expected_splits)
    }
    report = {
        "manifest": str(manifest_path), "status": "PASS",
        "split_counts": dict(counts), "class_count": len(registry_by_index),
        "official_test_used_for_training_or_validation": False,
        "group_and_path_overlap": overlaps,
        "fallback_group_rows": fallback,
        "limitation": "Fallback filename identifiers are not verified physical leaf IDs; report validation group integrity with this caveat.",
        "class_counts": {split: dict(sorted(per_class.items(), key=lambda pair: next(i for i, label in labels_by_index.items() if label == pair[0]))) for split, per_class in class_counts.items()},
    }
    target = args.output or ROOT / "data/dataset_audit" / f"{manifest_path.stem}_split_integrity.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({key: report[key] for key in ("status", "split_counts", "class_count", "official_test_used_for_training_or_validation", "group_and_path_overlap", "fallback_group_rows", "limitation")}, indent=2))


if __name__ == "__main__":
    main()
