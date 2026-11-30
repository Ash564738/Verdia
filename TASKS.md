# Task register

## Completed in this pass

- [x] Restore the tracked EfficientNet checkpoint files that were missing from the working tree; preserve the weights.
- [x] Reconstruct model metadata/labels and save forward/reverse class maps with SHA-256.
- [x] Export plant, disease, canonical-class, and source-label registries.
- [x] Export source and final train/validation/internal/external manifests with checksums.
- [x] Create manifest-driven processed split folders and locked field-test placeholder without inventing field labels.
- [x] Make backend crop catalog derive from active taxonomy and expose `/api/v1/catalog/classes`.
- [x] Return canonical identifiers with inference and persist them in diagnoses.
- [x] Require authentication on the legacy inference route and expose the canonical `POST /api/v1/diagnoses` route.
- [x] Align diagnosis history/dashboard response shape with frontend types; generate explanation from the owner-checked private S3 image.
- [x] Remove green-color rejection as a hard leaf gate; green ratio is diagnostic only.
- [x] Prevent Docker from creating/mounting local user-upload storage.
- [x] Run Python API tests and frontend tests/typecheck/build.

## Remaining before research/production acceptance

- [ ] Implement and train the custom CNN baseline; compare on a new blind test protocol.
- [ ] Train Experiment B (PlantVillage + exact/verified PlantDoc train) on an isolated output; report PlantDoc validation Macro-F1 separately.
- [ ] Verify all 4 PlantDoc near-duplicate candidates visually or maintain exclusion.
- [ ] Obtain independent, expert-labeled field photos and lock them before final evaluation.
- [ ] Add a real OOD calibration/test set (unsupported crop, unknown disease, non-leaf) and a method beyond max-softmax; declare operating point.
- [ ] Produce fresh detailed per-class evaluation artifacts only from a valid untouched holdout; the current official tests are already inspected.
- [ ] Verify Supabase connectivity, bucket privacy policies, ownership isolation, backup/restore, deployment and mobile workflows in the target environment.
- [ ] Decide whether to migrate the existing psycopg SQL layer to SQLAlchemy/Alembic; it currently does not satisfy that requested implementation choice.
