# Label coverage and dataset audit

## Dataset roles and current model

- Current classifier training uses only `data/prepared/plantvillage/manifest.csv` rows in `train` and `validation`; source images are under `data/plantvillage/raw/color/`.
- PlantDoc `train/` was not used by this checkpoint. It is reserved for a separately defined domain-adaptation experiment.
- PlantDoc `test/` is reserved for cross-domain evaluation. Its metrics have already been inspected for the previous checkpoint; treat new comparisons on it as exploratory and do not tune against it.
- The SVM numeric folders are legacy derived copies and are not the current model split.

## Verified dataset counts and integrity findings

- PlantVillage Color: 54,305 local images; pinned official split lists contain 43,596 train and 10,709 test. The upstream README's 54,306 total differs by one from these local/pinned counts.
- Current PlantVillage manifest: 38,940 train, 4,338 validation, 10,709 official test; 285 train rows were removed for detected train/test leaf-group overlap and 33 exact duplicate train rows were quarantined.
- 12,886 retained manifest rows use fallback image identifiers rather than a verified leaf ID; 1,028 of them enter validation. The split script asserts no group ID overlap by its available keys, but physical-leaf validation independence is weaker for fallback rows and must be stated as a limitation.
- PlantDoc checkout: 2,582 images under its official train/test directories plus one root-level unclassified image (2,583 decoded locally), versus 2,598 stated in its README. No corrupt images were found in the previous audit.
- PlantDoc has 11 exact duplicate groups across train/test and four additional cross-split pHash candidate pairs. Exact train copies must be excluded from adaptation training; near-duplicate candidates need manual review.
- Legacy SVM folders: mapping files contain 8,751 train copies and 10,547 test copies, and their source lists do not overlap each other. However, 1,697 SVM-train sources belong to the pinned official PlantVillage test split, while 8,378 SVM-test sources belong to official train. There are also 63 leaf groups crossing the SVM split. Do not use these folders as a leakage-safe benchmark for this model.

## PlantDoc to PlantVillage label harmonization

PlantDoc folders: 29 labels (12 exact, 2 verified, 14 ambiguous, 1 unmapped). Only exact/verified labels receive a canonical class index. Generic labels such as `Apple leaf` are not treated as healthy.

Clear PlantVillage classes with no exact/verified named PlantDoc counterpart include Apple Black rot/Cedar apple rust, Cherry powdery mildew, Corn Common rust/Northern Leaf Blight, Grape Esca, Grape leaf blight, Orange citrus greening, Peach bacterial spot, Strawberry leaf scorch, and several crop-specific healthy classes. Some have generic PlantDoc crop-only folders, but those are ambiguous and excluded from closed-set scoring. PlantDoc has no Orange crop folder.

No PlantDoc disease-specific folder was declared PlantDoc-only without evidence. Labels that may correspond to a PlantVillage class but are too generic (for example Bell pepper leaf spot or Corn leaf blight) remain ambiguous rather than being forced into a disease class.

## Class imbalance

The PlantVillage training split ranges from 108 Potato healthy images to 4,117 Orange citrus greening images (38.12:1). Validation ranges from 12 to 443 (36.92:1); official test ranges from 32 to 1,100 (34.38:1). The previous run used unweighted cross-entropy, so a new experiment should use predeclared class weighting and report per-class support/recall. Do not change weights based on official-test results.

## Generated artifacts

- `label_mapping.yaml`: reviewed source-to-canonical records and stable class indices.
- `data/dataset_audit/plantvillage_svm_class_index.csv`: translates numeric 0-37 SVM directories to crop and disease names.
- `data/dataset_audit/plantdoc_label_mapping_review.csv`: every PlantDoc folder label with mapping decision and reason.
- `data/dataset_audit/plantvillage_class_distribution.csv`: counts by split and named class.
