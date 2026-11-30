# Label mapping register

`label_mapping.yaml` is the machine-readable source of truth. PlantVillage class indices are explicit, stable, and match the frozen classifier and legacy SVM numeric IDs. PlantDoc labels are harmonized only when crop and disease semantics agree; ambiguous labels are never treated as healthy.

Allowed statuses: `exact`, `verified`, `ambiguous`, `unmapped`. Only exact/verified mappings have `canonical_label` and may enter a closed-set PlantDoc comparison.

## PlantDoc reviewed crosswalk

| Original label | Canonical PlantVillage label | Status | Reason |
|---|---|---|---|
| `Apple Scab Leaf` | `Apple___Apple_scab` | exact | Scab is the explicit disease in both labels. |
| `Apple leaf` | — | ambiguous | Healthy vs disease is not stated. |
| `Apple rust leaf` | — | ambiguous | Rust subtype is not specified; do not assume Cedar apple rust. |
| `Bell_pepper leaf` | — | ambiguous | Healthy vs disease is not stated. |
| `Bell_pepper leaf spot` | — | ambiguous | Leaf spot is not specific enough to assert bacterial spot. |
| `Blueberry leaf` | — | ambiguous | Healthy vs disease is not stated. |
| `Cherry leaf` | — | ambiguous | Healthy vs powdery mildew is not stated. |
| `Corn Gray leaf spot` | `Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot` | verified | Corn gray leaf spot is the common name represented by this PlantVillage class. |
| `Corn leaf blight` | — | ambiguous | Blight does not identify Northern Leaf Blight specifically. |
| `Corn rust leaf` | — | ambiguous | Rust subtype is not specified; do not assume common rust. |
| `Peach leaf` | — | ambiguous | Healthy vs bacterial spot is not stated. |
| `Potato leaf early blight` | `Potato___Early_blight` | exact | Same crop and explicit Early blight disease. |
| `Potato leaf late blight` | `Potato___Late_blight` | exact | Same crop and explicit Late blight disease. |
| `Raspberry leaf` | — | ambiguous | No explicit health or disease annotation. |
| `Soyabean leaf` | — | ambiguous | No explicit health or disease annotation. |
| `Squash Powdery mildew leaf` | `Squash___Powdery_mildew` | exact | Same crop and explicit Powdery mildew disease. |
| `Strawberry leaf` | — | ambiguous | Healthy vs leaf scorch is not stated. |
| `Tomato Early blight leaf` | `Tomato___Early_blight` | exact | Same crop and explicit Early blight disease. |
| `Tomato Septoria leaf spot` | `Tomato___Septoria_leaf_spot` | exact | Same crop and explicit Septoria leaf spot. |
| `Tomato leaf` | — | ambiguous | The specific disease or healthy state is not stated. |
| `Tomato leaf bacterial spot` | `Tomato___Bacterial_spot` | exact | Same crop and explicit bacterial spot disease. |
| `Tomato leaf late blight` | `Tomato___Late_blight` | exact | Same crop and explicit Late blight disease. |
| `Tomato leaf mosaic virus` | `Tomato___Tomato_mosaic_virus` | exact | Same crop and explicit mosaic virus disease. |
| `Tomato leaf yellow virus` | `Tomato___Tomato_Yellow_Leaf_Curl_Virus` | verified | The PlantDoc class refers to tomato yellow leaf curl virus; verify against original annotations before publication. |
| `Tomato mold leaf` | `Tomato___Leaf_Mold` | exact | Same crop and explicit leaf mold disease. |
| `Tomato two spotted spider mites leaf` | `Tomato___Spider_mites Two-spotted_spider_mite` | exact | Same crop and explicit two-spotted spider mite pest class. |
| `grape leaf` | — | ambiguous | Healthy vs disease is not stated. |
| `grape leaf black rot` | `Grape___Black_rot` | exact | Same crop and explicit Black rot disease; source folder uses lowercase initial letter. |
| `unclassified` | — | unmapped | Image is outside a named class folder and has no usable label. |

## Disease coverage

PlantDoc has 14 disease-specific/health-specific folder labels mapped exact or verified to PlantVillage. It has no Orange category. Several PlantVillage diseases have no exact named PlantDoc counterpart: Apple Black rot/Cedar apple rust, Cherry Powdery mildew, Corn Common rust/Northern Leaf Blight, Grape Esca, Grape leaf blight, Orange citrus greening, Peach bacterial spot, and Strawberry leaf scorch. Generic crop-only PlantDoc folders do not count as disease coverage.

No disease was marked as PlantDoc-only without source evidence. Generic labels such as `Corn leaf blight` and `Bell_pepper leaf spot` remain ambiguous because their precise disease is not identified.

See `data/dataset_audit/plantdoc_label_mapping_review.csv` for mapping reasons and `data/dataset_audit/dataset_manifest.csv` for per-image source labels, canonical labels, split, hashes, license, and exclusions.
