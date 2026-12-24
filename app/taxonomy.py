from __future__ import annotations

from app.catalog import CATALOG, CATALOG_VI, BY_CODE, plant_vi
import csv
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_DIR = ROOT / "data" / "registry"
@lru_cache(maxsize=1)
def taxonomy() -> dict[str, Any]:
    """Nạp danh mục lớp/cây chuẩn một lần và tạo các bảng tra cứu nhanh.

    class_index phải giữ đúng thứ tự đầu ra của model; các dictionary giúp
    tra lớp theo tên hoặc ID mà không phải dò toàn bộ danh sách mỗi lần.
    """
    meta_path = REGISTRY_DIR / "registry_metadata.json"
    classes_path = REGISTRY_DIR / "canonical_classes.csv"
    plants_path = REGISTRY_DIR / "plant_registry.csv"
    metadata = json.loads(meta_path.read_text(encoding="utf-8"))
    with classes_path.open(encoding="utf-8-sig", newline="") as stream:
        classes = list(csv.DictReader(stream))
    with plants_path.open(encoding="utf-8-sig", newline="") as stream:
        plants = list(csv.DictReader(stream))
    classes.sort(key=lambda row: int(row["class_index"]))
    return {
        "registry_version": metadata["registry_version"],
        "classes": classes,
        "class_by_label": {row["model_label"]: row for row in classes},
        "class_by_id": {row["canonical_class_id"]: row for row in classes},
        "plants": plants,
        "plant_by_id": {row["plant_id"]: row for row in plants},
    }


def supported_plants() -> list[dict[str, str]]:
    """Tạo danh sách loài được giao diện/API hiển thị cho người dùng."""
    data = taxonomy()
    result = []
    for plant in data["plants"]:
        pid = plant["plant_id"]
        result.append({
            "id": plant["name_en"],
            "plant_id": pid,
            "name": plant["name_en"],
            "name_en": plant["name_en"],
            "name_vi": plant_vi(plant["name_en"]),
        })
    return result


def annotate_disease_record(row: dict[str, Any]) -> dict[str, Any]:
    """Bổ sung ID chuẩn cho một bản ghi bệnh có thể dùng tên viết khác nhau.

    So khớp tên cây và tên bệnh đã chuẩn hóa; chỉ gắn ID bệnh khi tìm được
    đúng một lớp phù hợp, tránh tự chọn khi kết quả còn mơ hồ.
    """
    data = taxonomy()
    key = BY_CODE.get(row.get("code"))
    if key and key in data["class_by_id"]:
        match = data["class_by_id"][key]
        entry = CATALOG[key]
        # Localize old seed data at read time. Preserve admin edits in English.
        for field, value in entry.items():
            if field not in {"id", "code"} and (not row.get(field) or not row[field].isascii()):
                row[field] = value
        row["plant"] = entry["plant"]
        return {**row, "name_vi": CATALOG_VI[key]["name"], "vi": CATALOG_VI[key], "canonical_class_id": key,
                "plant_id": match["plant_id"], "disease_id": match["disease_id"],
                "registry_version": data["registry_version"]}
    row["name_vi"] = row.get("name_vi") or row["name"]
    plant_aliases = {"pepper, bell": "bell_pepper", "bell pepper": "bell_pepper", "corn (maize)": "corn"}
    plant_name = str(row.get("plant", "")).strip().lower()
    plant_id = plant_aliases.get(plant_name, re.sub(r"[^a-z0-9]+", "_", plant_name).strip("_"))
    disease_name = str(row.get("name", "")).strip().lower()
    disease_slug = re.sub(r"[^a-z0-9]+", "_", disease_name).strip("_")
    candidates = [
        # Một lớp chỉ phù hợp nếu đồng thời đúng cây và tên bệnh có phần trùng.
        item for item in data["classes"]
        if item["plant_id"] == plant_id
        and (disease_slug in item["disease_id"] or item["disease_id"] in disease_slug)
    ]
    if len(candidates) == 1:
        # Chỉ có một đáp án rõ ràng thì mới gắn canonical_class_id/disease_id.
        match = candidates[0]
        return {**row, "canonical_class_id": match["canonical_class_id"], "plant_id": match["plant_id"], "disease_id": match["disease_id"], "registry_version": data["registry_version"]}
    # Không đoán ID nếu không có kết quả hoặc có nhiều kết quả cùng khớp.
    return {**row, "canonical_class_id": None, "plant_id": plant_id or None, "disease_id": None, "registry_version": data["registry_version"]}
