from __future__ import annotations

import pytest

from scripts.prepare_domain_adaptation_data import plantdoc_training_class
from scripts.train import capped_rows_by_class_and_source, manifest_dataset


def test_plantdoc_train_accepts_reviewed_classes_already_in_plantvillage() -> None:
    registry_indices = {
        "Tomato___Early_blight": 0,
        "Tomato___New_disease": 38,
    }

    overlapping = {
        "mapping_status": "exact",
        "canonical_label": "Tomato___Early_blight",
        "class_index": "0",
    }
    novel = {
        "mapping_status": "verified",
        "canonical_label": "Tomato___New_disease",
        "class_index": "38",
    }
    ambiguous = {
        "mapping_status": "ambiguous",
        "canonical_label": "",
        "class_index": "",
    }

    assert plantdoc_training_class(overlapping, registry_indices) == (
        "Tomato___Early_blight",
        None,
    )
    assert plantdoc_training_class(novel, registry_indices) == (
        "Tomato___New_disease",
        None,
    )
    assert plantdoc_training_class(ambiguous, registry_indices) == (
        None,
        "unreviewed_or_unmapped",
    )


def test_plantdoc_novel_class_must_be_registered_with_the_same_index() -> None:
    row = {
        "mapping_status": "verified",
        "canonical_label": "Tomato___New_disease",
        "class_index": "37",
    }

    with pytest.raises(SystemExit, match="canonical registry assigns 38"):
        plantdoc_training_class(row, {"Tomato___New_disease": 38})

    with pytest.raises(SystemExit, match="not in data/registry/canonical_classes.csv"):
        plantdoc_training_class(row, {})


def test_legacy_manifest_source_uses_dataset_field() -> None:
    assert manifest_dataset({"source": "", "dataset": "PlantVillage Color"}) == "PlantVillage"
    assert manifest_dataset({"source": "PlantDoc", "dataset": ""}) == "PlantDoc"
    with pytest.raises(SystemExit, match="source and dataset disagree"):
        manifest_dataset({"source": "PlantVillage-color", "dataset": "PlantDoc"})


def test_smoke_sample_retains_each_source_for_shared_classes() -> None:
    rows = [
        {"split": "validation", "label": "Tomato___Early_blight", "source": "PlantVillage-color"},
        {"split": "validation", "label": "Tomato___Early_blight", "source": "PlantDoc"},
        {"split": "validation", "label": "Tomato___Early_blight", "source": "PlantDoc"},
    ]

    sampled = capped_rows_by_class_and_source(
        rows,
        ["Tomato___Early_blight"],
        "validation",
        max_per_class=1,
    )

    assert {row["source"] for row in sampled} == {"PlantVillage-color", "PlantDoc"}
