# Dataset audit

Audit generated from the checked-out files and pinned split lists, not from upstream README counts alone. Raw source files remain under `data/plantvillage/raw/color` and `data/plantdoc`; scripts use CSV manifests.

## Inventory

| Source | Actual files | Classes/folders | Invalid/corrupt | Source split |
|---|---:|---:|---:|---|
| PlantVillage Color | 54,305 | 38 | 0 | pinned official train 43,596; official test 10,709 |
| PlantDoc checkout | 2,583 decoded | 29 label folders + 1 root image | 0 | official train/test folders contain 2,582 |

PlantVillage upstream README states 54,306, one more than the files present here. PlantDoc README states 2,598; this checkout is short by 15 even when counting the one root-level image. Do not silently invent or download replacement rows into these manifests. The official PlantDoc train/test folders represent 13 documented crops, which are within the PlantVillage crop set; no new crop was inferred.

PlantVillage images are 54,304 RGB and 1 RGBA. PlantDoc includes 2,571 RGB, 6 RGBA, 5 CMYK, and 1 grayscale image; inference/training preprocessing converts all inputs to RGB.

## Active canonical classes

The active class order is generated from the reviewed mapping and matches the committed checkpoint output order.

- `apple__apple_scab` ? `Apple___Apple_scab`
- `apple__black_rot` ? `Apple___Black_rot`
- `apple__cedar_apple_rust` ? `Apple___Cedar_apple_rust`
- `apple__healthy` ? `Apple___healthy`
- `blueberry__healthy` ? `Blueberry___healthy`
- `cherry__powdery_mildew` ? `Cherry_(including_sour)___Powdery_mildew`
- `cherry__healthy` ? `Cherry_(including_sour)___healthy`
- `corn__cercospora_leaf_spot_gray_leaf_spot` ? `Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot`
- `corn__common_rust` ? `Corn_(maize)___Common_rust_`
- `corn__northern_leaf_blight` ? `Corn_(maize)___Northern_Leaf_Blight`
- `corn__healthy` ? `Corn_(maize)___healthy`
- `grape__black_rot` ? `Grape___Black_rot`
- `grape__esca_black_measles` ? `Grape___Esca_(Black_Measles)`
- `grape__leaf_blight_isariopsis_leaf_spot` ? `Grape___Leaf_blight_(Isariopsis_Leaf_Spot)`
- `grape__healthy` ? `Grape___healthy`
- `orange__huanglongbing_citrus_greening` ? `Orange___Haunglongbing_(Citrus_greening)`
- `peach__bacterial_spot` ? `Peach___Bacterial_spot`
- `peach__healthy` ? `Peach___healthy`
- `bell_pepper__bacterial_spot` ? `Pepper,_bell___Bacterial_spot`
- `bell_pepper__healthy` ? `Pepper,_bell___healthy`
- `potato__early_blight` ? `Potato___Early_blight`
- `potato__late_blight` ? `Potato___Late_blight`
- `potato__healthy` ? `Potato___healthy`
- `raspberry__healthy` ? `Raspberry___healthy`
- `soybean__healthy` ? `Soybean___healthy`
- `squash__powdery_mildew` ? `Squash___Powdery_mildew`
- `strawberry__leaf_scorch` ? `Strawberry___Leaf_scorch`
- `strawberry__healthy` ? `Strawberry___healthy`
- `tomato__bacterial_spot` ? `Tomato___Bacterial_spot`
- `tomato__early_blight` ? `Tomato___Early_blight`
- `tomato__late_blight` ? `Tomato___Late_blight`
- `tomato__leaf_mold` ? `Tomato___Leaf_Mold`
- `tomato__septoria_leaf_spot` ? `Tomato___Septoria_leaf_spot`
- `tomato__spider_mites_two_spotted_spider_mite` ? `Tomato___Spider_mites Two-spotted_spider_mite`
- `tomato__target_spot` ? `Tomato___Target_Spot`
- `tomato__tomato_yellow_leaf_curl_virus` ? `Tomato___Tomato_Yellow_Leaf_Curl_Virus`
- `tomato__tomato_mosaic_virus` ? `Tomato___Tomato_mosaic_virus`
- `tomato__healthy` ? `Tomato___healthy`

## PlantVillage split

The pinned split manifest contains 43,596 official-train and 10,709 official-test files. From official train, 318 rows were quarantined (285 detected leaf-group overlaps with official test and 33 exact-duplicate copies), then the remaining rows were split into 38,940 train and 4,338 validation. The official test remains 10,709. The manifest validator reports zero path/group-ID intersections between train, validation, and test.

Caveat: 12,886 retained rows use fallback filename-derived IDs instead of verified leaf IDs; 1,028 are in validation. Their physical-leaf independence cannot be guaranteed from the source metadata. The grouping assertion is only as strong as the available IDs.

## PlantDoc label harmonization

The source has 29 folder labels. The reviewed crosswalk marks 12 exact, 2 verified, 14 ambiguous, and 1 unmapped. Only exact/verified labels receive canonical IDs and are eligible for closed-set evaluation or supervised supplementation. Crop-only labels are not assumed healthy. No label was asserted as a new PlantDoc-only disease without evidence. The current crosswalk is in `data/registry/label_mapping.csv` and `LABEL_MAPPING.md`.

### Source-label decisions

| PlantDoc original label | PlantVillage label | Status | Review note |
|---|---|---|---|
| `Apple Scab Leaf` | `Apple___Apple_scab` | exact | Scab is the explicit disease in both labels. |
| `Apple leaf` | `` | ambiguous | Healthy vs disease is not stated. |
| `Apple rust leaf` | `` | ambiguous | Rust subtype is not specified; do not assume Cedar apple rust. |
| `Bell_pepper leaf` | `` | ambiguous | Healthy vs disease is not stated. |
| `Bell_pepper leaf spot` | `` | ambiguous | Leaf spot is not specific enough to assert bacterial spot. |
| `Blueberry leaf` | `` | ambiguous | Healthy vs disease is not stated. |
| `Cherry leaf` | `` | ambiguous | Healthy vs powdery mildew is not stated. |
| `Corn Gray leaf spot` | `Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot` | verified | Corn gray leaf spot is the common name represented by this PlantVillage class. |
| `Corn leaf blight` | `` | ambiguous | Blight does not identify Northern Leaf Blight specifically. |
| `Corn rust leaf` | `` | ambiguous | Rust subtype is not specified; do not assume common rust. |
| `Peach leaf` | `` | ambiguous | Healthy vs bacterial spot is not stated. |
| `Potato leaf early blight` | `Potato___Early_blight` | exact | Same crop and explicit Early blight disease. |
| `Potato leaf late blight` | `Potato___Late_blight` | exact | Same crop and explicit Late blight disease. |
| `Raspberry leaf` | `` | ambiguous | No explicit health or disease annotation. |
| `Soyabean leaf` | `` | ambiguous | No explicit health or disease annotation. |
| `Squash Powdery mildew leaf` | `Squash___Powdery_mildew` | exact | Same crop and explicit Powdery mildew disease. |
| `Strawberry leaf` | `` | ambiguous | Healthy vs leaf scorch is not stated. |
| `Tomato Early blight leaf` | `Tomato___Early_blight` | exact | Same crop and explicit Early blight disease. |
| `Tomato Septoria leaf spot` | `Tomato___Septoria_leaf_spot` | exact | Same crop and explicit Septoria leaf spot. |
| `Tomato leaf` | `` | ambiguous | The specific disease or healthy state is not stated. |
| `Tomato leaf bacterial spot` | `Tomato___Bacterial_spot` | exact | Same crop and explicit bacterial spot disease. |
| `Tomato leaf late blight` | `Tomato___Late_blight` | exact | Same crop and explicit Late blight disease. |
| `Tomato leaf mosaic virus` | `Tomato___Tomato_mosaic_virus` | exact | Same crop and explicit mosaic virus disease. |
| `Tomato leaf yellow virus` | `Tomato___Tomato_Yellow_Leaf_Curl_Virus` | verified | The PlantDoc class refers to tomato yellow leaf curl virus; verify against original annotations before publication. |
| `Tomato mold leaf` | `Tomato___Leaf_Mold` | exact | Same crop and explicit leaf mold disease. |
| `Tomato two spotted spider mites leaf` | `Tomato___Spider_mites Two-spotted_spider_mite` | exact | Same crop and explicit two-spotted spider mite pest class. |
| `grape leaf` | `` | ambiguous | Healthy vs disease is not stated. |
| `grape leaf black rot` | `Grape___Black_rot` | exact | Same crop and explicit Black rot disease; source folder uses lowercase initial letter. |
| `unclassified` | `` | unmapped | Image is outside a named class folder and has no usable label. |

PlantVillage classes with no exact/verified named PlantDoc counterpart include Apple black rot and cedar apple rust, Cherry powdery mildew, Corn common rust and northern leaf blight, Grape Esca and leaf blight, Orange citrus greening, Peach bacterial spot, and Strawberry leaf scorch. Some PlantDoc crop-only folders could include these conditions, but they are ambiguous and excluded from closed-set scoring. There is no Orange folder.

## Duplicates and unsafe legacy split

The exact-hash audit found 21 PlantVillage duplicate groups (33 train rows quarantined), 16 PlantDoc duplicate groups, including 11 cross-split duplicate groups. The perceptual-hash audit identified four additional cross-split PlantDoc near-duplicate candidates; corresponding training candidates are excluded pending review. The SHA-based cross-dataset duplicate audit found no exact PlantVillage/PlantDoc duplicate.

Do not use `data/plantvillage/data_distribution_for_SVM/{train,test}` for this model: it is a legacy numeric-folder split. Its mapping files contain 8,751 train copies and 10,547 test copies; 1,697 SVM-train sources are in the official PlantVillage test, 8,378 SVM-test sources are in official train, and 63 leaf groups cross its splits. The numeric mapping is `data/dataset_audit/plantvillage_svm_class_index.csv`.

## Imbalance and audit outputs

PlantVillage training has 108 Potato healthy examples versus 4,117 Orange citrus greening examples (38.12:1). Validation has 12 examples in its smallest class, making per-class estimates noisy. The frozen checkpoint used unweighted cross-entropy. Any new run must report per-class support and recall; do not change training based on the already inspected final test.

Detailed source hashes, dimensions, formats, splits, quality status, and exclusions: `data/dataset_audit/dataset_manifest.csv`. Required project manifests: `data/manifests/`. Integrity summary: `data/dataset_audit/plantvillage_split_integrity.json`.
