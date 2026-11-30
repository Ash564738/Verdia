# Model evaluation status

## Frozen checkpoint

- Artifact: `models/plant_health.pt` and `models/plant_health.pth`
- Architecture: EfficientNet-B0, ImageNet pretrained, RGB 224x224
- Data: PlantVillage Color only; 38,940 train and 4,338 validation images; 8 completed epochs
- Selection: validation Macro-F1 0.9526797
- Loss: unweighted cross-entropy
- No PlantDoc images or test images were used for training or checkpoint selection.

## Previously measured internal result

| Split | n | Accuracy | Macro-F1 | Top-3 accuracy | ECE |
|---|---:|---:|---:|---:|---:|
| PlantVillage official test | 10,709 | 0.9600 | 0.9510 | 0.9948 | 0.0815 |

These aggregate results were recorded earlier after freezing the checkpoint. This checkout was missing the detailed per-class JSON, so `models/plant_health.evaluation.json` contains only those recovered aggregate numbers and explicitly records that the detailed confusion matrix is unavailable. The official test has already been inspected; do not use it for new tuning or claim a fresh blind evaluation.

## Previously inspected PlantDoc result (legacy mapping)

The committed report was measured with an earlier label-mapping revision: 69 mapped known samples, accuracy 0.1884, Macro-F1 0.1595, 156 unmapped samples treated as unknown, max-softmax AUROC 0.5059, known rejection 69.6%, unknown acceptance 26.9%, threshold 0.4736. The threshold was calibrated on PlantVillage validation, not PlantDoc test. This is a poor cross-domain result and an exploratory historical measurement only. The PlantDoc official test has already been inspected; do not rerun it to compare revised mappings or select a model.

## Limitations

- PlantDoc is a domain shift and only labels explicitly mapped exact/verified belong in closed-set metrics. Current mapping has 12 exact, 2 verified, 14 ambiguous, and 1 unmapped source labels.
- The PlantDoc test result predates the current reviewed mapping; it is not a final benchmark under the current mapping.
- No independent field test is present. Do not present the PlantVillage score as expected accuracy on phone photos.
- Max-softmax thresholding is a baseline and does not guarantee OOD detection. The current validator does not reliably identify all non-leaf images.
- Per-class PlantVillage metrics, confusion matrix, bootstrap intervals, Brier score, latency and model-size report are not available in this checkout; do not invent them.

The existing target of PlantVillage Accuracy >=95% and Macro-F1 >=0.93 is met by the reported aggregate historical metrics, but this does not establish cross-domain or field performance.
