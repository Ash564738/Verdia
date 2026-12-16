from __future__ import annotations

import csv
import hashlib
import json
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    mappings = yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))["mappings"]
    mapping_by_source = {(item["dataset_name"], item["original_label"]): item for item in mappings}
    training_rows = {
        Path(row["path"]).resolve().as_posix().lower(): row
        for row in csv.DictReader((ROOT / "data/prepared/plantvillage/manifest.csv").open(encoding="utf-8", newline=""))
    }
    audit = json.loads((ROOT / "data/dataset_audit/dataset_audit.json").read_text(encoding="utf-8"))
    exact_duplicate_paths: set[str] = set()
    for relative_group in audit.get("plantvillage_color", {}).get("duplicates", []):
        exact_duplicate_paths.update((ROOT / "data/plantvillage/raw/color" / item).resolve().as_posix().lower() for item in relative_group)
    pd_exact_train_exclusions: set[str] = set()
    for group in audit.get("plantdoc", {}).get("cross_split_duplicates", []):
        for relative in group:
            if relative.startswith("train/"):
                pd_exact_train_exclusions.add((ROOT / "data/plantdoc" / relative).resolve().as_posix().lower())
    phash_report = json.loads((ROOT / "data/dataset_audit/phase1_perceptual_hash_report.json").read_text(encoding="utf-8"))
    perceptual_manifest = ROOT / "data/dataset_audit/phase1_perceptual_manifest.csv"
    perceptual_rows = list(csv.DictReader(perceptual_manifest.open(encoding="utf-8", newline="")))
    heldout_test_hashes = {
        row["sha256"]
        for row in perceptual_rows
        if row["split"] in {"official_test", "test"}
    }
    plantvillage_test_hashes = {
        row["sha256"]
        for row in perceptual_rows
        if row["dataset"] == "PlantVillage-color" and row["split"] == "official_test"
    }
    plantvillage_hashes = {
        row["sha256"]
        for row in perceptual_rows
        if row["dataset"] == "PlantVillage-color"
    }
    pd_near_train_exclusions: set[str] = set()
    for pair in phash_report.get("candidates", []):
        if pair["dataset_a"] == pair["dataset_b"] == "PlantDoc" and pair["split_a"] != pair["split_b"] and not pair["exact_sha256_match"]:
            if pair["split_a"] == "train":
                pd_near_train_exclusions.add((ROOT / "data/plantdoc" / pair["path_a"]).resolve().as_posix().lower())
            if pair["split_b"] == "train":
                pd_near_train_exclusions.add((ROOT / "data/plantdoc" / pair["path_b"]).resolve().as_posix().lower())

    source_manifest = ROOT / "data/dataset_audit/phase1_perceptual_manifest.csv"
    rows: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for source in csv.DictReader(source_manifest.open(encoding="utf-8", newline="")):
        dataset = source["dataset"]
        dataset_name = "PlantVillage Color" if dataset == "PlantVillage-color" else "PlantDoc"
        label = source["original_label"]
        map_row = mapping_by_source.get((dataset_name, label), {})
        image_path = (ROOT / ("data/plantvillage/raw/color" if dataset_name == "PlantVillage Color" else "data/plantdoc") / source["image_path"]).resolve()
        key = image_path.as_posix().lower()
        group_id = ""
        split = source["split"]
        exclude_reason = ""
        quality_status = source["quality_status"]
        if dataset_name == "PlantVillage Color":
            prepared = training_rows.get(key)
            if source["split"] == "official_train" and source["sha256"] in heldout_test_hashes:
                split = "excluded"
                exclude_reason = "exact_duplicate_of_held_out_test_image"
                group_id = source["image_path"].split("/")[0] + ":" + Path(source["image_path"]).stem.split("___")[0]
            elif prepared:
                split = prepared["split"]
                group_id = prepared["group_id"]
            elif split == "official_test":
                split = "test"
                # Test source rows are never removed by train quarantine.
                group_id = source["image_path"].split("/")[0] + ":" + Path(source["image_path"]).stem.split("___")[0]
            else:
                split = "excluded"
                if key in exact_duplicate_paths:
                    exclude_reason = "exact_duplicate_train_image_quarantined"
                else:
                    exclude_reason = "official_train_leaf_group_overlaps_official_test"
                group_id = source["image_path"].split("/")[0] + ":" + Path(source["image_path"]).stem.split("___")[0]
        else:
            parts = Path(source["image_path"]).parts
            split = parts[0] if parts and parts[0] in {"train", "test"} else "excluded"
            group_id = "sha256:" + source["sha256"]
            if split == "test" and source["sha256"] in plantvillage_test_hashes:
                split, exclude_reason = "excluded", "exact_duplicate_of_plantvillage_test_image"
            elif split == "train" and key in pd_exact_train_exclusions:
                split, exclude_reason = "excluded", "exact_duplicate_copy_of_official_test_image"
            elif split == "train" and source["sha256"] in heldout_test_hashes:
                split, exclude_reason = "excluded", "exact_duplicate_of_held_out_test_image"
            elif split == "train" and source["sha256"] in plantvillage_hashes:
                split, exclude_reason = "excluded", "exact_duplicate_of_plantvillage_image"
            elif split == "train" and key in pd_near_train_exclusions:
                split, quality_status, exclude_reason = "excluded", "near_duplicate_cross_split_requires_manual_review", "near_duplicate_candidate_against_official_test"
            elif split == "excluded":
                exclude_reason = "outside_official_plantdoc_train_test_directories"
        stable_id = hashlib.sha256(f"{dataset_name}:{source['image_path']}".encode()).hexdigest()[:24]
        if stable_id in seen_ids:
            raise SystemExit(f"Duplicate image_id generated for {dataset_name}:{source['image_path']}")
        seen_ids.add(stable_id)
        canonical = map_row.get("canonical_label", "")
        rows.append({
            "image_id": stable_id, "image_path": str(image_path), "path": str(image_path),
            "dataset": dataset_name, "source_version": source["source_version"],
            "original_label": label, "label": canonical or label,
            "canonical_label": canonical, "plant": map_row.get("plant_species", ""),
            "disease": map_row.get("disease_name", ""),
            "class_index": str(map_row.get("class_index", "")) if map_row.get("mapping_status") in {"exact", "verified"} else "",
            "mapping_status": map_row.get("mapping_status", "unmapped"),
            "mapping_reason": map_row.get("mapping_reason", "No reviewed source-label mapping exists."),
            "group_id": group_id, "sha256": source["sha256"],
            "perceptual_hash": source["perceptual_hash"], "split": split,
            "license": source["license"], "quality_status": quality_status,
            "exclude_reason": exclude_reason,
        })

    # Preserve root-level non-split PlantDoc images in the audit trail but
    # never treat examples/collages as train or test samples.
    known = {row["image_path"].lower() for row in rows}
    for path in sorted((ROOT / "data/plantdoc").iterdir()):
        if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".bmp"} and path.resolve().as_posix().lower() not in known:
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            rows.append({
                "image_id": hashlib.sha256(f"PlantDoc:{path.relative_to(ROOT / 'data/plantdoc').as_posix()}".encode()).hexdigest()[:24],
                "image_path": str(path.resolve()), "path": str(path.resolve()), "dataset": "PlantDoc",
                "source_version": "5467f6012d78d1c446145d5f582da6096f852ae8",
                "original_label": "unclassified", "label": "unclassified", "canonical_label": "",
                "plant": "", "disease": "", "class_index": "", "mapping_status": "unmapped",
                "mapping_reason": "Root-level repository image is not in an official train/test class folder.",
                "group_id": f"sha256:{digest}", "sha256": digest, "perceptual_hash": "",
                "split": "excluded", "license": "CC BY 4.0 (repository LICENSE.txt)",
                "quality_status": "valid", "exclude_reason": "outside_official_plantdoc_train_test_directories",
            })

    fields = ["image_id", "image_path", "path", "dataset", "source_version", "original_label", "label", "canonical_label", "plant", "disease", "class_index", "mapping_status", "mapping_reason", "group_id", "sha256", "perceptual_hash", "split", "license", "quality_status", "exclude_reason"]
    target = ROOT / "data/dataset_audit/dataset_manifest.csv"
    with target.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    target_text = str(target).encode("ascii", "backslashreplace").decode("ascii")
    print(f"Manifest: {target_text}; rows={len(rows)}")


if __name__ == "__main__":
    main()
