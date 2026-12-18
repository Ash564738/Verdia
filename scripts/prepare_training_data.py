"""Create reproducible PlantVillage train/validation/test manifests.

The published color train/test split is preserved. Validation is sampled only
from official train and grouped by the image UUID (the leaf identifier used by
the repository's color export), so related views cannot cross train/validation.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import urllib.request
import yaml
from collections import defaultdict
from pathlib import Path


SPLIT_REVISION = "9e97599868962bd0079b8db4b7f1efa9185fa1e7"
SPLIT_URL = f"https://huggingface.co/datasets/mohanty/PlantVillage/resolve/{SPLIT_REVISION}/splits/color_{{split}}.txt"


def read_official_split(root: Path, split: str) -> list[Path]:
    """Đọc danh sách train/test chính thức và xác nhận ảnh đều có trên máy."""
    url = SPLIT_URL.format(split=split)
    request = urllib.request.Request(url, headers={"User-Agent": "SmartPlantCareAI/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        paths = response.read().decode("utf-8").splitlines()
    result = [root / item.strip() for item in paths if item.strip()]
    missing = [str(path) for path in result if not path.is_file()]
    if missing:
        raise SystemExit(f"{len(missing)} files from official {split} split are missing; example: {missing[0]}")
    return result


def group_id(path: Path, label: str, leaf_map: dict[str, list[str]]) -> tuple[str, bool]:
    """Tìm ID lá để các ảnh cùng một lá không bị chia sang nhiều tập.

    Giá trị bool cho biết ID lấy được từ leaf-map đáng tin cậy hay phải dùng
    mã dự phòng rút từ tên file.
    """
    # Match the dataset publisher's image-identifier -> leaf_id mapping.
    identifier = path.name.split("___")[-1].split("copy")[0]
    for suffix in (".jpg", ".JPG", ".png", ".PNG"):
        identifier = identifier.replace(suffix, "")
    identifier = identifier.strip()
    suggestions = leaf_map.get(identifier.lower(), [])
    if len(suggestions) == 1:
        return suggestions[0], True
    for suggestion in suggestions:
        if label in suggestion:
            return suggestion, True
    return f"fallback_{identifier}", False


def main() -> None:
    """Tạo manifest PlantVillage có train, validation và test tách biệt."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dataset-root",
        type=Path,
        default=Path("data/plantvillage"),
        help="PlantVillage checkout root; training images are read from its raw/color directory",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("data/prepared/plantvillage"),
        help="Output folder for the PlantVillage train/validation/internal-test manifest",
    )
    parser.add_argument("--validation-fraction", type=float, default=0.1)
    args = parser.parse_args()
    if not 0 < args.validation_fraction < 0.5:
        raise SystemExit("validation-fraction must be between 0 and 0.5")

    # Giữ nguyên test chính thức; validation sẽ được lấy riêng từ official train.
    official_train = read_official_split(args.dataset_root, "train")
    official_test = read_official_split(args.dataset_root, "test")
    leaf_map_path = args.dataset_root / "leaf_grouping" / "leaf-map.json"
    if not leaf_map_path.is_file():
        raise SystemExit(f"PlantVillage leaf identity metadata is missing: {leaf_map_path}")
    leaf_map = json.loads(leaf_map_path.read_text(encoding="utf-8"))
    audit_path = Path("data/dataset_audit/dataset_audit.json")
    duplicate_train_paths: set[str] = set()
    # Audit đã có sẽ cung cấp các ảnh trùng chính xác cần loại khỏi train.
    if audit_path.exists():
        audit = json.loads(audit_path.read_text(encoding="utf-8"))
        for group in audit.get("plantvillage_color", {}).get("duplicates", []):
            for relative in group:
                candidate = (args.dataset_root / "raw" / "color" / relative).resolve().as_posix()
                duplicate_train_paths.add(candidate)

    perceptual_manifest = Path("data/dataset_audit/phase1_perceptual_manifest.csv")
    if not perceptual_manifest.is_file():
        raise SystemExit("Current perceptual-hash audit is required before preparing training data")
    audited_rows = list(csv.DictReader(perceptual_manifest.open(encoding="utf-8", newline="")))
    # SHA-256 nhận diện ảnh trùng từng byte, kể cả khi bản sao có tên file khác.
    test_hashes = {
        row["sha256"]
        for row in audited_rows
        if row["split"] in {"official_test", "test"}
    }
    plantvillage_hashes = {
        row["image_path"]: row["sha256"]
        for row in audited_rows
        if row["dataset"] == "PlantVillage-color"
    }

    # Nếu nhóm ảnh train trùng nhóm ảnh test, bỏ nhóm train để không lộ ảnh test.
    test_group_lookup = {str(path): group_id(path, path.parent.name, leaf_map)[0] for path in official_test}
    test_groups = {(path.parent.name, test_group_lookup[str(path)]) for path in official_test}
    # Tạo validation theo nhóm lá, không bốc từng ảnh độc lập. Hash cố định
    # giúp lần chạy sau chọn lại cùng nhóm khi dữ liệu không thay đổi.
    by_class: dict[str, dict[str, list[Path]]] = defaultdict(lambda: defaultdict(list))
    group_lookup: dict[str, tuple[str, bool]] = {}
    removed_train_overlap = 0
    removed_train_exact_duplicates = 0
    removed_train_test_duplicates = 0
    for path in official_train:
        identity = group_id(path, path.parent.name, leaf_map)
        group_lookup[str(path)] = identity
        if path.resolve().as_posix() in duplicate_train_paths:
            removed_train_exact_duplicates += 1
            continue
        relative_path = path.relative_to(args.dataset_root / "raw" / "color").as_posix()
        if plantvillage_hashes.get(relative_path) in test_hashes:
            removed_train_test_duplicates += 1
            continue
        if (path.parent.name, identity[0]) in test_groups:
            removed_train_overlap += 1
            continue
        by_class[path.parent.name][identity[0]].append(path)
    # Split by the best available group key. The manifest marks whether each
    # key is a verified leaf ID or a filename-derived fallback so reports do
    # not overstate physical-leaf isolation.
    validation_groups: set[tuple[str, str]] = set()
    for class_name, groups in sorted(by_class.items()):
        ranked = sorted(
            groups,
            key=lambda group: hashlib.sha256(f"42:{class_name}:{group}".encode()).hexdigest(),
        )
        target = max(1, round(len(groups) * args.validation_fraction))
        validation_groups.update((class_name, group) for group in ranked[:target])

    # Dùng file mapping đã được rà soát để đổi tên folder nguồn thành nhãn chuẩn.
    mapping_file = Path(__file__).parents[1] / "label_mapping.yaml"
    if not mapping_file.is_file():
        raise SystemExit(f"Reviewed class mapping is required before preparing training data: {mapping_file}")
    mapping_document = yaml.safe_load(mapping_file.read_text(encoding="utf-8"))
    pv_mapping = {
        item["original_label"]: item
        for item in mapping_document["mappings"]
        if item["dataset_name"] == "PlantVillage Color" and item["mapping_status"] == "exact"
    }
    if set(by_class) - set(pv_mapping):
        raise SystemExit(f"PlantVillage labels missing from reviewed mapping: {sorted(set(by_class) - set(pv_mapping))}")

    rows: list[dict[str, str]] = []
    for path in official_train:
        group, matched = group_lookup[str(path)]
        if path.resolve().as_posix() in duplicate_train_paths:
            continue
        relative_path = path.relative_to(args.dataset_root / "raw" / "color").as_posix()
        if plantvillage_hashes.get(relative_path) in test_hashes:
            continue
        if (path.parent.name, group) in test_groups:
            continue
        split = "validation" if (path.parent.name, group) in validation_groups else "train"
        mapping = pv_mapping[path.parent.name]
        # Ghi metadata của ảnh vào manifest; ảnh vẫn nằm ở thư mục dataset gốc.
        rows.append({
            "split": split, "path": path.resolve().as_posix(), "label": path.parent.name,
            "canonical_label": mapping["canonical_label"], "class_index": mapping["class_index"],
            "plant": mapping["plant_species"], "disease": mapping["disease_name"],
            "group_id": group, "group_source": "leaf-map" if matched else "fallback-image-identifier",
            "source": "PlantVillage-color", "source_version": mapping["source_version"],
            "license": "CC BY-SA 3.0 (upstream dataset card)",
        })
    # Test được đưa vào manifest để evaluator dùng, nhưng train.py sẽ bỏ qua.
    for path in official_test:
        group, matched = group_id(path, path.parent.name, leaf_map)
        mapping = pv_mapping[path.parent.name]
        rows.append({
            "split": "test", "path": path.resolve().as_posix(), "label": path.parent.name,
            "canonical_label": mapping["canonical_label"], "class_index": mapping["class_index"],
            "plant": mapping["plant_species"], "disease": mapping["disease_name"],
            "group_id": group, "group_source": "leaf-map" if matched else "fallback-image-identifier",
            "source": "PlantVillage-color-official-test", "source_version": mapping["source_version"],
            "license": "CC BY-SA 3.0 (upstream dataset card)",
        })

    # Dừng ngay nếu cùng một nhóm lá lọt vào hai split khác nhau.
    groups_by_split = {
        split: {(r["label"], r["group_id"]) for r in rows if r["split"] == split}
        for split in ("train", "validation", "test")
    }
    for left, right in (("train", "validation"), ("train", "test"), ("validation", "test")):
        overlap = groups_by_split[left] & groups_by_split[right]
        if overlap:
            raise SystemExit(f"Leaf group leakage detected between {left} and {right}: {len(overlap)} groups")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    manifest = args.output_dir / "manifest.csv"
    # Ghi một dòng cho mỗi ảnh; script train dùng các cột này để tìm ảnh,
    # lấy nhãn và biết ảnh thuộc train/validation/test nào.
    with manifest.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=["split", "path", "label", "canonical_label", "class_index", "plant", "disease", "group_id", "group_source", "source", "source_version", "license"])
        writer.writeheader()
        writer.writerows(rows)
    counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for row in rows:
        counts[row["split"]][row["label"]] += 1
    summary = {split: {"images": sum(classes.values()), "classes": len(classes)} for split, classes in sorted(counts.items())}
    fallback_count = sum(row["group_source"] != "leaf-map" for row in rows)
    print(f"Manifest: {manifest}")
    print(f"Split summary: {summary}")
    print(f"Official-train rows quarantined due to leaf group overlap with official test: {removed_train_overlap}")
    print(f"Official-train exact duplicates quarantined: {removed_train_exact_duplicates}")
    print(f"Official-train exact duplicates of any held-out test image quarantined: {removed_train_test_duplicates}")
    fallback_validation = sum(row["group_source"] != "leaf-map" and row["split"] == "validation" for row in rows)
    print(f"Rows using fallback image identifiers because leaf-map has no exact leaf ID: {fallback_count}/{len(rows)}; in validation={fallback_validation}")
    print("Label list:", ", ".join(sorted(by_class)))


if __name__ == "__main__":
    main()
