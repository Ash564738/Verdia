# Label mapping register

`label_mapping.yaml` is the machine-readable source of truth. PlantVillage class indices are explicit and stable. PlantDoc aliases are mapped to the matching canonical classes. Per the user's dataset clarification, crop-only PlantDoc folder names without a disease name denote healthy leaves; labels that name a disease retain their disease mapping.

Allowed statuses: `exact`, `verified`, `ambiguous`, `unmapped`. Only exact/verified mappings have `canonical_label` and may enter a closed-set PlantDoc comparison.

## PlantDoc reviewed crosswalk

| Original label | Canonical PlantVillage label | Status | Reason |
|---|---|---|---|
| `Apple Scab Leaf` | `Apple___Apple_scab` | exact | Scab is the explicit disease in both labels. |
| `Apple leaf` | `Apple___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Apple rust leaf` | `Apple___Cedar_apple_rust` | verified | User confirmed this alias maps to Apple Cedar apple rust. |
| `Bell_pepper leaf` | `Pepper,_bell___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Bell_pepper leaf spot` | `Pepper,_bell___Bacterial_spot` | verified | User confirmed this label maps to Bell pepper Bacterial spot. |
| `Blueberry leaf` | `Blueberry___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Cherry leaf` | `Cherry_(including_sour)___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Corn Gray leaf spot` | `Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot` | verified | Corn gray leaf spot is the common name represented by this PlantVillage class. |
| `Corn leaf blight` | `Corn_(maize)___Northern_Leaf_Blight` | verified | User confirmed this label maps to Corn Northern Leaf Blight. |
| `Corn rust leaf` | `Corn_(maize)___Common_rust_` | verified | User confirmed this label maps to Corn Common rust. |
| `Peach leaf` | `Peach___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Potato leaf early blight` | `Potato___Early_blight` | exact | Same crop and explicit Early blight disease. |
| `Potato leaf late blight` | `Potato___Late_blight` | exact | Same crop and explicit Late blight disease. |
| `Raspberry leaf` | `Raspberry___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Soyabean leaf` | `Soybean___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Squash Powdery mildew leaf` | `Squash___Powdery_mildew` | exact | Same crop and explicit Powdery mildew disease. |
| `Strawberry leaf` | `Strawberry___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Tomato Early blight leaf` | `Tomato___Early_blight` | exact | Same crop and explicit Early blight disease. |
| `Tomato Septoria leaf spot` | `Tomato___Septoria_leaf_spot` | exact | Same crop and explicit Septoria leaf spot. |
| `Tomato leaf` | `Tomato___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `Tomato leaf bacterial spot` | `Tomato___Bacterial_spot` | exact | Same crop and explicit bacterial spot disease. |
| `Tomato leaf late blight` | `Tomato___Late_blight` | exact | Same crop and explicit Late blight disease. |
| `Tomato leaf mosaic virus` | `Tomato___Tomato_mosaic_virus` | exact | Same crop and explicit mosaic virus disease. |
| `Tomato leaf yellow virus` | `Tomato___Tomato_Yellow_Leaf_Curl_Virus` | verified | PlantDoc class refers to Tomato Yellow Leaf Curl Virus; verify against original annotations before publication. |
| `Tomato mold leaf` | `Tomato___Leaf_Mold` | exact | Same crop and explicit leaf mold disease. |
| `Tomato two spotted spider mites leaf` | `Tomato___Spider_mites Two-spotted_spider_mite` | exact | Same crop and explicit two-spotted spider mite pest class. |
| `grape leaf` | `Grape___healthy` | verified | User confirmed crop-only labels without disease names denote healthy leaves. |
| `grape leaf black rot` | `Grape___Black_rot` | exact | Same crop and explicit Black rot disease; source folder uses lowercase initial letter. |
| `unclassified` | — | unmapped | Image is outside a named class folder and has no usable label. |

## Disease coverage

PlantDoc has 28 source labels mapped exact or verified to PlantVillage classes. The only unmapped label is `unclassified`, which is a root-level group without a reliable class name. There are no `ambiguous` or `uncertain` PlantDoc statuses. Several PlantVillage diseases have no PlantDoc counterpart, including Apple Black rot, Cherry Powdery mildew, Grape Esca, Grape leaf blight, Orange citrus greening, and Strawberry leaf scorch.

The updated user-confirmed crosswalk is the basis for using the newly mapped PlantDoc train folders.

The latest model predicts among its 38 registered PlantVillage classes for any uploaded image; it does not check whether an image came from either dataset. All exact/verified PlantDoc source labels can contribute supervised training and mapped evaluation. Checkpoint `1.0.0+f2d91fc9e338` was selected at epoch 7 with PlantDoc validation macro-F1 0.6405. Its exploratory PlantDoc test score was 0.6800 accuracy / 0.6647 macro-F1 over 225 images after excluding 11 exact duplicates; PlantVillage test accuracy / macro-F1 was 0.9948 / 0.9926.

The PlantDoc test directory remains held out and must never be used for training or checkpoint selection. Its confidence threshold 0.8517 was calibrated on PlantVillage validation, and 61.3% of mapped PlantDoc test images were rejected as uncertain. Test images have already been inspected in earlier runs, so these metrics are exploratory rather than fresh blind evidence. Rebuild audit and manifest reports to inspect per-image source labels, canonical labels, splits, hashes, license, and exclusions.
