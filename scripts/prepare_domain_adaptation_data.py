from __future__ import annotations

import argparse
import csv
import hashlib
from collections import Counter, defaultdict
from pathlib import Path


def plantdoc_training_class(
    row: dict[str, str],
    plantvillage_classes: set[str],
    registry_indices: dict[str, int],
) -> tuple[str | None, str | None]:
    if row["mapping_status"] not in {"exact", "verified"} or not row["canonical_label"]:
        return None, "unreviewed_or_unmapped"
    label = row["canonical_label"]
    if label in plantvillage_classes:
        return None, "already_covered_by_plantvillage"
    if label not in registry_indices:
        raise SystemExit(
            f"PlantDoc-only class {label!r} is not in data/registry/canonical_classes.csv; "
            "review its plant and disease mapping before training"
        )
    try:
        class_index = int(row["class_index"])
    except (KeyError, TypeError, ValueError) as exc:
        raise SystemExit(f"PlantDoc-only class {label!r} has no canonical class_index") from exc
    if class_index != registry_indices[label]:
        raise SystemExit(
            f"PlantDoc-only class {label!r} has class_index {class_index}; "
            f"the canonical registry assigns {registry_indices[label]}"
        )
    return label, None


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Experiment 03: PlantVillage + PlantDoc train, independent validation, held-out tests.")
    parser.add_argument("--plantvillage-manifest", type=Path, default=Path("data/prepared/plantvillage/manifest.csv"))
    parser.add_argument("--dataset-manifest", type=Path, default=Path("data/dataset_audit/dataset_manifest.csv"))
    parser.add_argument("--output", type=Path, default=Path("data/prepared/domain_adaptation/manifest.csv"))
    parser.add_argument("--validation-fraction", type=float, default=0.1)
    args = parser.parse_args()
    if not 0 < args.validation_fraction < 0.5:
        raise SystemExit("validation-fraction must be between 0 and 0.5")

    output_rows: list[dict[str, str]] = []
    with args.plantvillage_manifest.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            output_rows.append({**row, "dataset": "PlantVillage Color"})
    plantvillage_classes = {
        row.get("canonical_label") or row["label"]
        for row in output_rows
        if row["split"] in {"train", "validation"}
    }
    registry_path = Path(__file__).parents[1] / "data" / "registry" / "canonical_classes.csv"
    with registry_path.open(encoding="utf-8-sig", newline="") as stream:
        registry_indices = {
            row["model_label"]: int(row["class_index"])
            for row in csv.DictReader(stream)
        }
    if not plantvillage_classes or not plantvillage_classes.issubset(registry_indices):
        raise SystemExit("PlantVillage train/validation labels do not match the canonical class registry")

    doc_train_by_class: dict[str, list[dict[str, str]]] = defaultdict(list)
    doc_test: list[dict[str, str]] = []
    excluded = Counter()
    with args.dataset_manifest.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            if row["dataset"] != "PlantDoc":
                continue
            if row["split"] == "test":
                doc_test.append(row)
            elif row["split"] == "train":
                label, excluded_reason = plantdoc_training_class(row, plantvillage_classes, registry_indices)
                if excluded_reason:
                    excluded[excluded_reason] += 1
                elif label:
                    doc_train_by_class[label].append(row)
            elif row["split"] == "excluded":
                excluded[row["exclude_reason"]] += 1

    for label, class_rows in sorted(doc_train_by_class.items()):
        groups: dict[str, list[dict[str, str]]] = defaultdict(list)
        for row in class_rows:
            groups[row["group_id"]].append(row)
        if len(groups) < 2:
            raise SystemExit(
                f"PlantDoc-only class {label!r} needs at least two independent image groups "
                "to produce separate training and validation samples"
            )
        ranked_groups = sorted(groups, key=lambda group: hashlib.sha256(f"42:PlantDoc:{label}:{group}".encode()).hexdigest())
        validation_group_count = round(len(ranked_groups) * args.validation_fraction)
        validation_group_count = min(max(1, validation_group_count), len(ranked_groups) - 1)
        validation_groups = set(ranked_groups[:validation_group_count])
        for group, group_rows in groups.items():
            split = "validation" if group in validation_groups else "train"
            for row in group_rows:
                output_rows.append({
                    "split": split, "path": row["path"], "label": row["canonical_label"],
                    "canonical_label": row["canonical_label"], "class_index": str(registry_indices[label]),
                    "plant": row["plant"], "disease": row["disease"], "group_id": row["group_id"],
                    "group_source": "sha256_exact_image_group", "source": "PlantDoc",
                    "source_version": row["source_version"], "license": row["license"],
                })
    # Keep all official PlantDoc test rows separately for a frozen final
    # cross-domain evaluation; training.py drops them before reading images.
    for row in doc_test:
        output_rows.append({
            "split": "test", "path": row["path"], "label": row["canonical_label"] or row["original_label"],
            "canonical_label": row["canonical_label"], "class_index": row["class_index"],
            "plant": row["plant"], "disease": row["disease"], "group_id": row["group_id"],
            "group_source": "official_plantdoc_test", "source": "PlantDoc-official-test",
            "source_version": row["source_version"], "license": row["license"],
        })

    args.output.parent.mkdir(parents=True, exist_ok=True)
    fields = ["split", "path", "label", "canonical_label", "class_index", "plant", "disease", "group_id", "group_source", "source", "dataset", "source_version", "license"]
    with args.output.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(output_rows)

    counts = Counter((row["split"], row.get("source", "")) for row in output_rows)
    class_counts = Counter((row["split"], row.get("canonical_label", "")) for row in output_rows if row["split"] in {"train", "validation"})
    pv_test_paths = {Path(row["path"]).resolve().as_posix().lower() for row in output_rows if row["source"] == "PlantVillage-color-official-test"}
    train_val_paths = {Path(row["path"]).resolve().as_posix().lower() for row in output_rows if row["split"] in {"train", "validation"}}
    if pv_test_paths & train_val_paths:
        raise SystemExit("Official PlantVillage test path leaked into adaptation train/validation")
    print({"manifest": str(args.output), "rows_by_split_source": dict(counts), "classes_by_train_val_split": {split: len({label for s, label in class_counts if s == split}) for split in ("train", "validation")}, "plantdoc_train_exclusions": dict(excluded), "test_rows_are_dropped_by_training_script": True})


if __name__ == "__main__":
    main()
