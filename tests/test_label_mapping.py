from __future__ import annotations

import json
from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]


def test_plantdoc_json_mapping_matches_yaml_and_class_indices() -> None:
    mapping = yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))
    view = json.loads((ROOT / "ml/configs/plantdoc_label_mapping.json").read_text(encoding="utf-8"))

    plantdoc = [row for row in mapping["mappings"] if row["dataset_name"] == "PlantDoc"]
    pv_class_indices = {
        row["canonical_label"]: int(row["class_index"])
        for row in mapping["mappings"]
        if row["dataset_name"] == "PlantVillage Color"
    }
    expected_mapped = {
        row["original_label"]: row["canonical_label"]
        for row in plantdoc
        if row["mapping_status"] in {"exact", "verified"} and row.get("canonical_label")
    }
    expected_unknown = [
        row["original_label"]
        for row in plantdoc
        if row["mapping_status"] not in {"exact", "verified"} or not row.get("canonical_label")
    ]

    assert len(expected_mapped) == 28
    assert expected_unknown == ["unclassified"]
    assert all(row["mapping_status"] not in {"ambiguous", "uncertain"} for row in plantdoc)
    assert view["mapped"] == expected_mapped
    assert view["unknown_classes"] == expected_unknown
    for row in plantdoc:
        if row.get("canonical_label"):
            assert row["canonical_label"] in pv_class_indices
            assert int(row["class_index"]) == pv_class_indices[row["canonical_label"]]


def test_user_confirmed_plantdoc_aliases_map_to_canonical_classes() -> None:
    mapping = yaml.safe_load((ROOT / "label_mapping.yaml").read_text(encoding="utf-8"))
    plantdoc = {
        row["original_label"]: row
        for row in mapping["mappings"]
        if row["dataset_name"] == "PlantDoc"
    }

    expected = {
        "Tomato leaf yellow virus": "Tomato___Tomato_Yellow_Leaf_Curl_Virus",
        "Apple rust leaf": "Apple___Cedar_apple_rust",
        "Bell_pepper leaf spot": "Pepper,_bell___Bacterial_spot",
        "Corn leaf blight": "Corn_(maize)___Northern_Leaf_Blight",
        "Corn rust leaf": "Corn_(maize)___Common_rust_",
        "Apple leaf": "Apple___healthy",
        "Bell_pepper leaf": "Pepper,_bell___healthy",
        "Blueberry leaf": "Blueberry___healthy",
        "Cherry leaf": "Cherry_(including_sour)___healthy",
        "Peach leaf": "Peach___healthy",
        "Raspberry leaf": "Raspberry___healthy",
        "Soyabean leaf": "Soybean___healthy",
        "Strawberry leaf": "Strawberry___healthy",
        "Tomato leaf": "Tomato___healthy",
        "grape leaf": "Grape___healthy",
    }

    for source_label, canonical_label in expected.items():
        assert plantdoc[source_label]["canonical_label"] == canonical_label
        assert plantdoc[source_label]["mapping_status"] == "verified"

    assert plantdoc["Corn leaf blight"]["mapping_status"] == "verified"
    assert plantdoc["Corn rust leaf"]["mapping_status"] == "verified"
