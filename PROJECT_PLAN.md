# Project plan and acceptance status

Last audit: 2026-11-30. Requirement.md is preserved as user-provided input. Status is based on files present and commands run in this workspace.

| Gate | Status | Evidence / remaining work |
|---|---|---|
| Dataset inventory, labels, duplicates, split manifests | PASS WITH CAVEATS | Audited 54,305 PlantVillage Color and 2,583 PlantDoc local images; registry/manifests exported; no corrupt images; split validator PASS. PlantVillage fallback leaf IDs limit physical grouping certainty. PlantDoc upstream count differs from checkout. |
| PlantVillage baseline train/validation | PASS HISTORICAL | Restored committed EfficientNet-B0 weights and reconstructed missing metadata/class maps from training history and reviewed registry. 8 epochs, 38,940/4,338, validation Macro-F1 0.9527; unweighted CE. No retraining in this work. |
| Internal/external evaluation | PARTIAL | Prior PlantVillage aggregate test results exist in history. PlantDoc legacy mapping metrics exist but test already inspected. Detailed PV per-class JSON is missing; no blind external/field test remains. Do not rerun test to tune. |
| Model comparison (custom CNN / Experiment B) | NOT COMPLETE | No custom CNN result and no PlantVillage+PlantDoc adaptation checkpoint have been trained/evaluated in this pass. A mapped adaptation manifest generator exists. |
| Model registry and inference API | PARTIAL / WORKING BASELINE | Canonical registry/class maps, authenticated upload alias, private S3 persistence, prediction IDs, source-specific class IDs, crop-filtered top-k, and history serialization implemented. OOD uses a validation-calibrated max-softmax baseline, not guaranteed OOD detection. |
| PostgreSQL/storage and privacy | IMPLEMENTED, NOT LIVE-VERIFIED | Supabase PostgreSQL/S3 configuration is required in development; user files are private object storage, DB filters by authenticated user. No live Supabase connection was tested during this audit. DB layer is psycopg wrapper, not SQLAlchemy/Alembic. |
| Frontend integration | BUILD VERIFIED | React/Vite app calls real APIs and has responsive flows. Frontend test, typecheck, and production build pass. No browser/mobile end-to-end test was run. |
| Production deploy | NOT VERIFIED | Docker/runtime configuration updated to avoid local upload storage; no live deploy, backup restore, HTTPS/domain, or production secret validation performed. |

## Current run order

1. `scripts/audit_datasets.py` and `scripts/audit_perceptual_hashes.py` update inventory/hash reports.
2. `scripts/build_dataset_artifacts.py`, `scripts/build_dataset_manifest.py`, `scripts/export_project_manifests.py`, `scripts/validate_training_manifest.py` rebuild the reviewed manifests and integrity checks.
3. `scripts/train.py --manifest data/manifests/experiment_v1_manifest.csv` trains an isolated experiment; use a new output path. Never point a new run at external or field test rows for model selection.
4. Evaluate a frozen model only with a test set that has not been inspected or tuned against; for this project, acquire a new locked field set first.
5. Start FastAPI with Supabase PostgreSQL and private S3 env configured; start frontend with `npm run dev`.
