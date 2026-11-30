from __future__ import annotations

import csv
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_DIR = ROOT / "data" / "registry"
DISPLAY_NAMES_VI = {
    "apple": "Táo", "bell_pepper": "Ớt chuông", "blueberry": "Việt quất",
    "cherry": "Anh đào", "corn": "Ngô", "grape": "Nho", "orange": "Cam",
    "peach": "Đào", "potato": "Khoai tây", "raspberry": "Mâm xôi",
    "soybean": "Đậu nành", "squash": "Bí", "strawberry": "Dâu tây", "tomato": "Cà chua",
}


@lru_cache(maxsize=1)
def taxonomy() -> dict[str, Any]:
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
    data = taxonomy()
    result = []
    for plant in data["plants"]:
        pid = plant["plant_id"]
        result.append({
            "id": plant["name_en"],
            "plant_id": pid,
            "name": DISPLAY_NAMES_VI.get(pid, plant["name_en"]),
            "name_en": plant["name_en"],
        })
    return result


def annotate_disease_record(row: dict[str, Any]) -> dict[str, Any]:
    data = taxonomy()
    plant_aliases = {"pepper, bell": "bell_pepper", "bell pepper": "bell_pepper", "corn (maize)": "corn"}
    plant_name = str(row.get("plant", "")).strip().lower()
    plant_id = plant_aliases.get(plant_name, re.sub(r"[^a-z0-9]+", "_", plant_name).strip("_"))
    disease_name = str(row.get("name", "")).strip().lower()
    disease_slug = re.sub(r"[^a-z0-9]+", "_", disease_name).strip("_")
    candidates = [
        item for item in data["classes"]
        if item["plant_id"] == plant_id
        and (disease_slug in item["disease_id"] or item["disease_id"] in disease_slug)
    ]
    if len(candidates) == 1:
        match = candidates[0]
        return {**row, "canonical_class_id": match["canonical_class_id"], "plant_id": match["plant_id"], "disease_id": match["disease_id"], "registry_version": data["registry_version"]}
    return {**row, "canonical_class_id": None, "plant_id": plant_id or None, "disease_id": None, "registry_version": data["registry_version"]}
