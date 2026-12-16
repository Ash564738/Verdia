from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import shutil
from collections import Counter
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "data/registry"
MANIFESTS = ROOT / "data/manifests"
PROCESSED = ROOT / "data/processed/experiment_v1"


def slug(value: str) -> str:
    value = value.lower().replace("&", " and ")
    value = value.replace("haunglongbing", "huanglongbing")
    return re.sub(r"[^a-z0-9]+", "_", value).strip("_")


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def write_csv(path: Path, rows: list[dict[str, str]], fields: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Export canonical registry and optional project manifest views.")
    parser.add_argument(
        "--registry-only",
        action="store_true",
        help="Create the canonical registry and class-index files required for training, without optional manifest copies.",
    )
    args = parser.parse_args()

    mapping_doc = yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))
    mapping_rows = mapping_doc["mappings"]
    pv_rows = [row for row in mapping_rows if row["dataset_name"] == "PlantVillage Color"]
    if len({row["class_index"] for row in pv_rows}) != len(pv_rows):
        raise SystemExit("PlantVillage model indices are not unique in label_mapping.yaml")
    pv_rows.sort(key=lambda row: int(row["class_index"]))

    plants: dict[str, dict[str, str]] = {}
    classes: list[dict[str, str]] = []
    class_id_by_label: dict[str, str] = {}
    class_index_by_label: dict[str, int] = {}
    for row in pv_rows:
        label = row["canonical_label"]
        crop = row["plant_species"]
        disease = row["disease_name"]
        plant_id = slug(crop)
        disease_id = slug(disease)
        canonical_id = f"{plant_id}__{disease_id}"
        plants[plant_id] = {"plant_id": plant_id, "name_en": crop, "source_taxonomy": "PlantVillage Color"}
        classes.append({
            "class_index": str(row["class_index"]), "model_label": label,
            "canonical_class_id": canonical_id, "plant_id": plant_id,
            "disease_id": disease_id, "mapping_status": "exact",
        })
        class_id_by_label[label] = canonical_id
        class_index_by_label[label] = int(row["class_index"])

    write_csv(REGISTRY / "plant_registry.csv", list(plants.values()), ["plant_id", "name_en", "source_taxonomy"])
    disease_records: dict[tuple[str, str], dict[str, str]] = {}
    for row in classes:
        key = (row["plant_id"], row["disease_id"])
        disease_records[key] = {"plant_id": key[0], "disease_id": key[1], "canonical_class_id": row["canonical_class_id"], "class_index": row["class_index"]}
    write_csv(REGISTRY / "disease_registry.csv", list(disease_records.values()), ["plant_id", "disease_id", "canonical_class_id", "class_index"])
    write_csv(REGISTRY / "canonical_classes.csv", classes, ["class_index", "model_label", "canonical_class_id", "plant_id", "disease_id", "mapping_status"])

    class_id_by_index = {row["class_index"]: row["canonical_class_id"] for row in classes}
    source_to_canonical: list[dict[str, str]] = []
    for row in mapping_rows:
        canonical = row.get("canonical_label", "")
        class_index = str(row.get("class_index", ""))
        canonical_id = class_id_by_index.get(class_index, "") if canonical else ""
        source_to_canonical.append({
            "dataset": row["dataset_name"], "original_label": row["original_label"],
            "canonical_class_id": canonical_id,
            "plant_id": slug(row["plant_species"]) if row.get("plant_species") else "",
            "disease_id": slug(row["disease_name"]) if row.get("disease_name") else "",
            "mapping_status": row["mapping_status"], "verification_note": row["mapping_reason"],
            "verified_by": row.get("verified_by", "not_recorded"),
        })
    write_csv(REGISTRY / "label_mapping.csv", source_to_canonical, ["dataset", "original_label", "canonical_class_id", "plant_id", "disease_id", "mapping_status", "verification_note", "verified_by"])

    model_classes = [row["model_label"] for row in classes]
    index_map = {label: index for index, label in enumerate(model_classes)}
    (ROOT / "models").mkdir(parents=True, exist_ok=True)
    (ROOT / "models/class_to_idx.json").write_text(json.dumps(index_map, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (ROOT / "models/idx_to_class.json").write_text(json.dumps({str(i): label for i, label in enumerate(model_classes)}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    registry_meta = {
        "registry_version": "plant-disease-v1",
        "source_model_metadata": "models/plant_health.metadata.json",
        "class_count": len(classes),
        "class_to_idx_sha256": hashlib.sha256((ROOT / "models/class_to_idx.json").read_bytes()).hexdigest(),
    }
    (REGISTRY / "registry_metadata.json").write_text(json.dumps(registry_meta, indent=2) + "\n", encoding="utf-8")

    if args.registry_only:
        print(json.dumps({
            "registry_classes": len(classes),
            "plant_species": len(plants),
            "registry_only": True,
        }, indent=2))
        return

    audit_rows = read_csv(ROOT / "data/dataset_audit/dataset_manifest.csv")
    prepared_rows = read_csv(ROOT / "data/prepared/plantvillage/manifest.csv")
    prepared_by_path = {Path(row["path"]).resolve().as_posix().lower(): row for row in prepared_rows}
    out_fields = ["image_id", "path", "image_path", "dataset", "source_version", "original_label", "label", "canonical_label", "canonical_class_id", "plant_id", "disease_id", "class_index", "group_id", "sha256", "perceptual_hash", "source_split", "project_split", "split", "mapping_status", "license", "quality_status", "exclude_reason"]
    normalized: list[dict[str, str]] = []
    for row in audit_rows:
        dataset = row["dataset"]
        path = Path(row["image_path"]).resolve()
        project_split = row["split"]
        source_split = project_split
        group_id = row["group_id"]
        if dataset == "PlantVillage Color":
            prepared = prepared_by_path.get(path.as_posix().lower())
            if row.get("exclude_reason") == "exact_duplicate_of_held_out_test_image":
                project_split = "excluded"
                source_split = "official_train"
            elif prepared:
                project_split = prepared["split"]
                source_split = "official_test" if project_split == "test" else "official_train"
                group_id = prepared["group_id"]
            elif project_split == "excluded":
                source_split = "official_train"
        else:
            relative = path.relative_to(ROOT / "data/plantdoc").as_posix()
            source_split = relative.split("/", 1)[0] if relative.split("/", 1)[0] in {"train", "test"} else "excluded"
            if project_split == "excluded" and source_split in {"train", "test"}:
                # Preserve source membership and separately retain the quarantine reason.
                project_split = "excluded"
        canonical = row.get("canonical_label", "")
        canonical_id = class_id_by_label.get(canonical, "")
        idx = str(class_index_by_label[canonical]) if canonical in class_index_by_label else ""
        normalized.append({
            "image_id": row["image_id"], "path": path.relative_to(ROOT).as_posix(), "image_path": path.relative_to(ROOT).as_posix(), "dataset": dataset,
            "source_version": row["source_version"], "original_label": row["original_label"],
            "label": canonical or row["original_label"], "canonical_label": canonical, "canonical_class_id": canonical_id,
            "plant_id": slug(row["plant"]) if row.get("plant") else "",
            "disease_id": slug(row["disease"]) if row.get("disease") else "",
            "class_index": idx, "group_id": group_id, "sha256": row["sha256"],
            "perceptual_hash": row["perceptual_hash"], "source_split": source_split,
            "project_split": project_split, "split": project_split, "mapping_status": row["mapping_status"],
            "license": row["license"], "quality_status": row["quality_status"],
            "exclude_reason": row["exclude_reason"],
        })

    pv_train = [row for row in normalized if row["dataset"] == "PlantVillage Color" and row["source_split"] == "official_train"]
    pv_test = [row for row in normalized if row["dataset"] == "PlantVillage Color" and row["source_split"] == "official_test"]
    pd_train = [row for row in normalized if row["dataset"] == "PlantDoc" and row["source_split"] == "train"]
    pd_test = [row for row in normalized if row["dataset"] == "PlantDoc" and row["source_split"] == "test"]
    final_train = [row for row in normalized if row["dataset"] == "PlantVillage Color" and row["project_split"] == "train"]
    final_validation = [row for row in normalized if row["dataset"] == "PlantVillage Color" and row["project_split"] == "validation"]
    final_internal = pv_test
    final_external = [row for row in pd_test if row["project_split"] == "test"]

    exports = {
        "plantvillage_train.csv": pv_train, "plantvillage_test.csv": pv_test,
        "plantdoc_train.csv": pd_train, "plantdoc_test.csv": pd_test,
        "final_train.csv": final_train, "final_validation.csv": final_validation,
        "final_test_internal.csv": final_internal, "final_test_external.csv": final_external,
    }
    for name, rows in exports.items():
        write_csv(MANIFESTS / name, rows, out_fields)
    experiment_rows = final_train + final_validation + final_internal
    write_csv(MANIFESTS / "experiment_v1_manifest.csv", experiment_rows, out_fields)
    write_csv(MANIFESTS / "dataset_inventory_manifest.csv", normalized, out_fields)

    split_dirs = {
        "train": "final_train.csv", "validation": "final_validation.csv",
        "test_internal_plantvillage": "final_test_internal.csv",
        "test_external_plantdoc": "final_test_external.csv",
    }
    for directory, manifest_name in split_dirs.items():
        target = PROCESSED / directory
        target.mkdir(parents=True, exist_ok=True)
        shutil.copy2(MANIFESTS / manifest_name, target / "manifest.csv")
    locked = ROOT / "data/field_test_locked"
    (locked / "images").mkdir(parents=True, exist_ok=True)
    write_csv(locked / "labels.csv", [], ["image_path", "canonical_class_id", "plant_id", "disease_id", "verified_by", "verified_at"])

    for relative in ("plantvillage/color", "plantdoc/train", "plantdoc/test"):
        (ROOT / "data/raw" / relative).mkdir(parents=True, exist_ok=True)

    checksums = {}
    for path in sorted([*REGISTRY.glob("*.csv"), *MANIFESTS.glob("*.csv")]):
        checksums[path.relative_to(ROOT).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
    (MANIFESTS / "SHA256SUMS.json").write_text(json.dumps(checksums, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"registry_classes": len(classes), "plant_species": len(plants), "source_rows": len(normalized), "manifest_rows": {key: len(value) for key, value in exports.items()}, "mapping_status": dict(Counter(row["mapping_status"] for row in source_to_canonical))}, indent=2))


if __name__ == "__main__":
    main()
