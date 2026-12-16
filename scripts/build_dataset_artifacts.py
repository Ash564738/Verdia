from __future__ import annotations

import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
def plantvillage_crop_and_disease(label: str) -> tuple[str, str]:
    crop, disease = label.split("___", 1)
    crop = {"Pepper,_bell": "Bell pepper", "Corn_(maize)": "Corn", "Cherry_(including_sour)": "Cherry"}.get(crop, crop)
    disease = disease.replace("_", " ").strip()
    return crop, disease


def read_mapping() -> dict:
    mapping = yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))
    entries = mapping["mappings"]
    pv_entries = [item for item in entries if item["dataset_name"] == "PlantVillage Color"]
    pv_entries.sort(key=lambda item: int(item["class_index"]))
    if [int(item["class_index"]) for item in pv_entries] != list(range(len(pv_entries))):
        raise SystemExit("PlantVillage class indices in label_mapping.yaml must be unique and contiguous")
    audit = json.loads((ROOT / "data/dataset_audit/dataset_audit.json").read_text(encoding="utf-8"))
    expected_labels = set(audit["plantdoc"]["class_counts"])
    mapped_labels = {
        item["original_label"]
        for item in entries
        if item["dataset_name"] == "PlantDoc"
    }
    if expected_labels != mapped_labels:
        raise SystemExit(
            "PlantDoc source folders and reviewed label_mapping.yaml entries differ; "
            f"missing={sorted(expected_labels - mapped_labels)}, stale={sorted(mapped_labels - expected_labels)}"
        )
    return mapping


def main() -> None:
    mapping = read_mapping()
    pv = [x for x in mapping["mappings"] if x["dataset_name"] == "PlantVillage Color"]
    index_by_label = {x["canonical_label"]: x["class_index"] for x in pv}
    plantdoc = [x for x in mapping["mappings"] if x["dataset_name"] == "PlantDoc"]
    class_index_by_label = {x["canonical_label"]: x["class_index"] for x in pv}
    mapping_json = {
        "description": "Generated view of label_mapping.yaml. Update the YAML source of truth; do not curate this file independently.",
        "mapped": {
            item["original_label"]: item["canonical_label"]
            for item in plantdoc
            if item["mapping_status"] in {"exact", "verified"} and item.get("canonical_label")
        },
        "unknown_classes": [
            item["original_label"]
            for item in plantdoc
            if item["mapping_status"] not in {"exact", "verified"} or not item.get("canonical_label")
        ],
    }
    if any(class_index_by_label.get(item.get("canonical_label")) != item.get("class_index") for item in plantdoc if item.get("canonical_label")):
        raise SystemExit("PlantDoc canonical class indices do not match the PlantVillage registry")
    (ROOT / "ml/configs/plantdoc_label_mapping.json").write_text(
        json.dumps(mapping_json, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # Publish explicit source-label rows and class counts; no folder-order
    # indexing is used downstream.
    with (ROOT / "data/dataset_audit/plantdoc_label_mapping_review.csv").open("w", newline="", encoding="utf-8") as stream:
        fields = ["dataset_name", "original_label", "canonical_label", "plant_species", "disease_name", "mapping_status", "mapping_reason"]
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows({key: item.get(key, "") for key in fields} for item in mapping["mappings"] if item["dataset_name"] == "PlantDoc")

    manifest_path = ROOT / "data/prepared/plantvillage/manifest.csv"
    if manifest_path.exists():
        class_counts: dict[str, Counter] = defaultdict(Counter)
        with manifest_path.open(encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream):
                class_counts[row["split"]][row["label"]] += 1
        with (ROOT / "data/dataset_audit/plantvillage_class_distribution.csv").open("w", newline="", encoding="utf-8") as stream:
            writer = csv.DictWriter(stream, fieldnames=["split", "class_index", "canonical_label", "plant_species", "disease_name", "image_count"])
            writer.writeheader()
            for split, counts_for_split in class_counts.items():
                for label, count in sorted(counts_for_split.items(), key=lambda pair: index_by_label[pair[0]]):
                    crop, disease = plantvillage_crop_and_disease(label)
                    writer.writerow({"split": split, "class_index": index_by_label[label], "canonical_label": label, "plant_species": crop, "disease_name": disease, "image_count": count})

    print(json.dumps({
        "mapping_source": "label_mapping.yaml",
        "plantvillage_classes": len(pv),
        "plantdoc_labels": len(plantdoc),
        "plantdoc_mapped": len(mapping_json["mapped"]),
        "plantdoc_unmapped_or_ambiguous": len(mapping_json["unknown_classes"]),
        "generated_mapping_view": "ml/configs/plantdoc_label_mapping.json",
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
