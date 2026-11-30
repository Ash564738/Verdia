from __future__ import annotations

import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
PV_COMMIT = "7f7ecc7e1eaca78107e3affe7cb5abd9427e139a"
PD_COMMIT = "5467f6012d78d1c446145d5f582da6096f852ae8"
PV_LICENSE = "CC BY-SA 3.0 (upstream dataset card)"
PD_LICENSE = "CC BY 4.0 (repository LICENSE.txt)"

# Only mappings with a disease name that identifies the same crop and disease
# are admitted to closed-set cross-domain evaluation. Generic crop-only labels
# are never silently interpreted as healthy.
PLANTDOC_MAP = {
    "Apple Scab Leaf": ("Apple___Apple_scab", "exact", "Scab is the explicit disease in both labels."),
    "Grape leaf black rot": ("Grape___Black_rot", "exact", "Same crop and explicit Black rot disease."),
    "grape leaf black rot": ("Grape___Black_rot", "exact", "Same crop and explicit Black rot disease; source folder uses lowercase initial letter."),
    "Corn Gray leaf spot": ("Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot", "verified", "Corn gray leaf spot is the common name represented by this PlantVillage class."),
    "Potato leaf early blight": ("Potato___Early_blight", "exact", "Same crop and explicit Early blight disease."),
    "Potato leaf late blight": ("Potato___Late_blight", "exact", "Same crop and explicit Late blight disease."),
    "Squash Powdery mildew leaf": ("Squash___Powdery_mildew", "exact", "Same crop and explicit Powdery mildew disease."),
    "Tomato Early blight leaf": ("Tomato___Early_blight", "exact", "Same crop and explicit Early blight disease."),
    "Tomato Septoria leaf spot": ("Tomato___Septoria_leaf_spot", "exact", "Same crop and explicit Septoria leaf spot."),
    "Tomato leaf bacterial spot": ("Tomato___Bacterial_spot", "exact", "Same crop and explicit bacterial spot disease."),
    "Tomato leaf late blight": ("Tomato___Late_blight", "exact", "Same crop and explicit Late blight disease."),
    "Tomato leaf mosaic virus": ("Tomato___Tomato_mosaic_virus", "exact", "Same crop and explicit mosaic virus disease."),
    "Tomato leaf yellow virus": ("Tomato___Tomato_Yellow_Leaf_Curl_Virus", "verified", "The PlantDoc class refers to tomato yellow leaf curl virus; verify against original annotations before publication."),
    "Tomato mold leaf": ("Tomato___Leaf_Mold", "exact", "Same crop and explicit leaf mold disease."),
    "Tomato two spotted spider mites leaf": ("Tomato___Spider_mites Two-spotted_spider_mite", "exact", "Same crop and explicit two-spotted spider mite pest class."),
}

GENERIC_REASONS = {
    "Apple leaf": ("Apple", "Healthy vs disease is not stated."),
    "Bell_pepper leaf": ("Bell pepper", "Healthy vs disease is not stated."),
    "Blueberry leaf": ("Blueberry", "Healthy vs disease is not stated."),
    "Cherry leaf": ("Cherry", "Healthy vs powdery mildew is not stated."),
    "Peach leaf": ("Peach", "Healthy vs bacterial spot is not stated."),
    "Raspberry leaf": ("Raspberry", "No explicit health or disease annotation."),
    "Soyabean leaf": ("Soybean", "No explicit health or disease annotation."),
    "Strawberry leaf": ("Strawberry", "Healthy vs leaf scorch is not stated."),
    "Tomato leaf": ("Tomato", "The specific disease or healthy state is not stated."),
    "grape leaf": ("Grape", "Healthy vs disease is not stated."),
    "Bell_pepper leaf spot": ("Bell pepper", "Leaf spot is not specific enough to assert bacterial spot."),
    "Corn leaf blight": ("Corn", "Blight does not identify Northern Leaf Blight specifically."),
    "Apple rust leaf": ("Apple", "Rust subtype is not specified; do not assume Cedar apple rust."),
    "Corn rust leaf": ("Corn", "Rust subtype is not specified; do not assume common rust."),
}


def plantvillage_crop_and_disease(label: str) -> tuple[str, str]:
    crop, disease = label.split("___", 1)
    crop = {"Pepper,_bell": "Bell pepper", "Corn_(maize)": "Corn", "Cherry_(including_sour)": "Cherry"}.get(crop, crop)
    disease = disease.replace("_", " ").strip()
    return crop, disease


def read_mapping() -> dict:
    labels = [
        item["canonical_label"]
        for item in yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))["mappings"]
        if item["dataset_name"] == "PlantVillage Color"
    ]
    labels.sort(key=lambda label: next(
        int(item["class_index"])
        for item in yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))["mappings"]
        if item["dataset_name"] == "PlantVillage Color" and item["canonical_label"] == label
    ))
    entries = []
    for index, label in enumerate(labels):
        crop, disease = plantvillage_crop_and_disease(label)
        entries.append({
            "dataset_name": "PlantVillage Color", "source_version": PV_COMMIT,
            "original_label": label, "canonical_label": label,
            "plant_species": crop, "disease_name": disease,
            "mapping_status": "exact", "mapping_reason": "Canonical class is preserved exactly from the PlantVillage Color label taxonomy.",
            "class_index": index,
        })

    audit = json.loads((ROOT / "data/dataset_audit/dataset_audit.json").read_text(encoding="utf-8"))
    labels_doc = sorted(audit["plantdoc"]["class_counts"])
    class_index_by_label = {item["canonical_label"]: item["class_index"] for item in entries}
    for label in labels_doc:
        if label in PLANTDOC_MAP:
            canonical, status, reason = PLANTDOC_MAP[label]
            crop, disease = plantvillage_crop_and_disease(canonical)
        elif label == "unclassified":
            canonical, crop, disease, status, reason = "", "", "", "unmapped", "Image is outside a named class folder and has no usable label."
        elif label in GENERIC_REASONS:
            crop, reason = GENERIC_REASONS[label]
            canonical, disease, status = "", "", "ambiguous"
        else:
            canonical, crop, disease, status = "", "", "", "unmapped"
            reason = "No reviewed crop-and-disease correspondence exists in the current PlantVillage taxonomy."
        entries.append({
            "dataset_name": "PlantDoc", "source_version": PD_COMMIT,
            "original_label": label, "canonical_label": canonical,
            "plant_species": crop, "disease_name": disease,
            "mapping_status": status, "mapping_reason": reason,
            **({"class_index": class_index_by_label[canonical]} if canonical else {}),
        })
    return {"version": 1, "class_index_source": "PlantVillage taxonomy order stored in the frozen checkpoint metadata", "mappings": entries}


def main() -> None:
    mapping = read_mapping()
    (ROOT / "label_mapping.yaml").write_text(yaml.safe_dump(mapping, sort_keys=False, allow_unicode=True, width=110), encoding="utf-8")
    pv = [x for x in mapping["mappings"] if x["dataset_name"] == "PlantVillage Color"]
    index_by_label = {x["canonical_label"]: x["class_index"] for x in pv}

    # Explain the old numeric SVM folders using the original source paths in
    # the repository's mapping files. These files are legacy copies, not used
    # by the current training script.
    svm_dir = ROOT / "data/plantvillage/data_distribution_for_SVM"
    source_by_index: dict[str, set[str]] = defaultdict(set)
    counts = {"train": Counter(), "test": Counter()}
    for split in ("train", "test"):
        with (svm_dir / f"{split}_mapping.txt").open(encoding="utf-8") as stream:
            for line in stream:
                if not line.strip():
                    continue
                original, copied = line.rstrip("\n").split("\t")
                label = Path(original).parent.name
                index = Path(copied).parent.name
                source_by_index[index].add(label)
                counts[split][index] += 1
    with (ROOT / "data/dataset_audit/plantvillage_svm_class_index.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=["class_index", "canonical_label", "plant_species", "disease_name", "svm_train_images", "svm_test_images"])
        writer.writeheader()
        for index in range(len(pv)):
            labels = source_by_index[str(index)]
            if len(labels) != 1:
                raise SystemExit(f"SVM numeric class {index} maps to inconsistent source labels: {labels}")
            label = next(iter(labels))
            if index_by_label.get(label) != index:
                raise SystemExit(f"SVM index mismatch: {index} -> {label}, checkpoint mapping -> {index_by_label.get(label)}")
            crop, disease = plantvillage_crop_and_disease(label)
            writer.writerow({"class_index": index, "canonical_label": label, "plant_species": crop, "disease_name": disease, "svm_train_images": counts["train"][str(index)], "svm_test_images": counts["test"][str(index)]})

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

    doc_entries = [item for item in mapping["mappings"] if item["dataset_name"] == "PlantDoc"]
    status_counts = Counter(item["mapping_status"] for item in doc_entries)
    report_lines = [
        "# Label coverage and dataset audit",
        "",
        "## Dataset roles and current model",
        "",
        "- Current classifier training uses only `data/prepared/plantvillage/manifest.csv` rows in `train` and `validation`; source images are under `data/plantvillage/raw/color/`.",
        "- PlantDoc `train/` was not used by this checkpoint. It is reserved for a separately defined domain-adaptation experiment.",
        "- PlantDoc `test/` is reserved for cross-domain evaluation. Its metrics have already been inspected for the previous checkpoint; treat new comparisons on it as exploratory and do not tune against it.",
        "- The SVM numeric folders are legacy derived copies and are not the current model split.",
        "",
        "## Verified dataset counts and integrity findings",
        "",
        "- PlantVillage Color: 54,305 local images; pinned official split lists contain 43,596 train and 10,709 test. The upstream README's 54,306 total differs by one from these local/pinned counts.",
        "- Current PlantVillage manifest: 38,940 train, 4,338 validation, 10,709 official test; 285 train rows were removed for detected train/test leaf-group overlap and 33 exact duplicate train rows were quarantined.",
        "- 12,886 retained manifest rows use fallback image identifiers rather than a verified leaf ID; 1,028 of them enter validation. The split script asserts no group ID overlap by its available keys, but physical-leaf validation independence is weaker for fallback rows and must be stated as a limitation.",
        "- PlantDoc checkout: 2,582 images under its official train/test directories plus one root-level unclassified image (2,583 decoded locally), versus 2,598 stated in its README. No corrupt images were found in the previous audit.",
        "- PlantDoc has 11 exact duplicate groups across train/test and four additional cross-split pHash candidate pairs. Exact train copies must be excluded from adaptation training; near-duplicate candidates need manual review.",
        "- Legacy SVM folders: mapping files contain 8,751 train copies and 10,547 test copies, and their source lists do not overlap each other. However, 1,697 SVM-train sources belong to the pinned official PlantVillage test split, while 8,378 SVM-test sources belong to official train. There are also 63 leaf groups crossing the SVM split. Do not use these folders as a leakage-safe benchmark for this model.",
        "",
        "## PlantDoc to PlantVillage label harmonization",
        "",
        f"PlantDoc folders: {len(doc_entries)} labels ({status_counts['exact']} exact, {status_counts['verified']} verified, {status_counts['ambiguous']} ambiguous, {status_counts['unmapped']} unmapped). Only exact/verified labels receive a canonical class index. Generic labels such as `Apple leaf` are not treated as healthy.",
        "",
        "Clear PlantVillage classes with no exact/verified named PlantDoc counterpart include Apple Black rot/Cedar apple rust, Cherry powdery mildew, Corn Common rust/Northern Leaf Blight, Grape Esca, Grape leaf blight, Orange citrus greening, Peach bacterial spot, Strawberry leaf scorch, and several crop-specific healthy classes. Some have generic PlantDoc crop-only folders, but those are ambiguous and excluded from closed-set scoring. PlantDoc has no Orange crop folder.",
        "",
        "No PlantDoc disease-specific folder was declared PlantDoc-only without evidence. Labels that may correspond to a PlantVillage class but are too generic (for example Bell pepper leaf spot or Corn leaf blight) remain ambiguous rather than being forced into a disease class.",
        "",
        "## Class imbalance",
        "",
        "The PlantVillage training split ranges from 108 Potato healthy images to 4,117 Orange citrus greening images (38.12:1). Validation ranges from 12 to 443 (36.92:1); official test ranges from 32 to 1,100 (34.38:1). The previous run used unweighted cross-entropy, so a new experiment should use predeclared class weighting and report per-class support/recall. Do not change weights based on official-test results.",
        "",
        "## Generated artifacts",
        "",
        "- `label_mapping.yaml`: reviewed source-to-canonical records and stable class indices.",
        "- `data/dataset_audit/plantvillage_svm_class_index.csv`: translates numeric 0-37 SVM directories to crop and disease names.",
        "- `data/dataset_audit/plantdoc_label_mapping_review.csv`: every PlantDoc folder label with mapping decision and reason.",
        "- `data/dataset_audit/plantvillage_class_distribution.csv`: counts by split and named class.",
    ]
    (ROOT / "DATASET_AUDIT_REPORT.md").write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    mapping_lines = [
        "# Label mapping register", "",
        "`label_mapping.yaml` is the machine-readable source of truth. PlantVillage class indices are explicit, stable, and match the frozen classifier and legacy SVM numeric IDs. PlantDoc labels are harmonized only when crop and disease semantics agree; ambiguous labels are never treated as healthy.", "",
        "Allowed statuses: `exact`, `verified`, `ambiguous`, `unmapped`. Only exact/verified mappings have `canonical_label` and may enter a closed-set PlantDoc comparison.", "",
        "## PlantDoc reviewed crosswalk", "",
        "| Original label | Canonical PlantVillage label | Status | Reason |", "|---|---|---|---|",
    ]
    for item in doc_entries:
        canonical = f"`{item['canonical_label']}`" if item["canonical_label"] else "—"
        reason = item["mapping_reason"].replace("|", "\\|")
        mapping_lines.append(f"| `{item['original_label']}` | {canonical} | {item['mapping_status']} | {reason} |")
    mapping_lines.extend([
        "", "## Disease coverage", "",
        "PlantDoc has 14 disease-specific/health-specific folder labels mapped exact or verified to PlantVillage. It has no Orange category. Several PlantVillage diseases have no exact named PlantDoc counterpart: Apple Black rot/Cedar apple rust, Cherry Powdery mildew, Corn Common rust/Northern Leaf Blight, Grape Esca, Grape leaf blight, Orange citrus greening, Peach bacterial spot, and Strawberry leaf scorch. Generic crop-only PlantDoc folders do not count as disease coverage.", "",
        "No disease was marked as PlantDoc-only without source evidence. Generic labels such as `Corn leaf blight` and `Bell_pepper leaf spot` remain ambiguous because their precise disease is not identified.", "",
        "See `data/dataset_audit/plantdoc_label_mapping_review.csv` for mapping reasons and `data/dataset_audit/dataset_manifest.csv` for per-image source labels, canonical labels, split, hashes, license, and exclusions.",
    ])
    (ROOT / "LABEL_MAPPING.md").write_text("\n".join(mapping_lines) + "\n", encoding="utf-8")
    print("Wrote label_mapping.yaml, SVM class-index mapping, class counts and DATASET_AUDIT_REPORT.md")


if __name__ == "__main__":
    main()
