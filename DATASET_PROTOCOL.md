# Dataset protocol

## Source roles

- PlantVillage Color is the known-class training source. Preserve the pinned 43,596/10,709 official split. Validation is carved only from official train by the best available leaf/source group key.
- PlantDoc official train can supplement known classes only when mapping is exact/verified and duplicate review passes. Ambiguous rows are never supervised labels.
- PlantDoc official test is a separate cross-domain set. Its legacy metrics have already been inspected; it is exploratory for this project and must not select models, labels, thresholds, or hyperparameters.
- Website uploads are private inference data in Supabase Storage. They never enter training or evaluation automatically.
- Formal real-world accuracy requires a new, independently ground-truthed, locked field set. `data/field_test_locked/` currently has no images.

## Project manifests

`data/manifests/` contains source and experiment CSVs. `final_train.csv`, `final_validation.csv`, and `final_test_internal.csv` define the current PlantVillage-only baseline. `experiment_v1_manifest.csv` is the trainer input with split rows; the trainer drops test rows before class-map construction and image loading. `final_test_external.csv` contains PlantDoc test rows and mapping/exclusion metadata; do not use it for model selection. SHA-256 entries are in `data/manifests/SHA256SUMS.json`.

Source images remain in existing raw directories to avoid duplicate storage. `data/raw/.../README.md` documents aliases. `data/processed/experiment_v1/<split>/manifest.csv` provides the expected manifest-driven split layout; it does not copy or augment images.

## Leakage controls

- Keep color RGB as the PlantVillage view; do not add gray/segmented derivatives as independent leaves.
- Verify content, decode and convert to RGB at load time, retain SHA-256/pHash/source version/license.
- Group by source leaf ID when available; disclose fallback identifiers.
- Exclude official-test overlaps and exact train copies. Review near-duplicate candidates before claiming an independent experiment.
- Train, validation, internal test, external test, and field inference are different flows.

## Frozen checkpoint

The current EfficientNet-B0 checkpoint is the historical PlantVillage-only run: 38,940 train, 4,338 validation, 8 completed epochs, validation Macro-F1 0.9527. It used unweighted cross-entropy. The checkpoint was restored from the repository commit after its working-tree files were found missing; weights were not retrained or changed.
