from __future__ import annotations

import argparse
import csv
import hashlib
import json
import logging
import os
import random
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def configure_logging(log_path: Path, level: str) -> None:
    """Ghi tiến trình huấn luyện ra màn hình và một file log."""
    log_path.parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
        handlers=[logging.StreamHandler(), logging.FileHandler(log_path, encoding="utf-8")],
        force=True,
    )


def verify_manifest_checksum(manifest: Path) -> None:
    """Nếu manifest có checksum đã lưu, kiểm tra để tránh train nhầm dữ liệu bị sửa."""
    checksum_file = PROJECT_ROOT / "data" / "manifests" / "SHA256SUMS.json"
    if not checksum_file.is_file():
        return
    try:
        relative = manifest.resolve().relative_to(PROJECT_ROOT).as_posix()
    except ValueError:
        return
    checksums = json.loads(checksum_file.read_text(encoding="utf-8"))
    expected = checksums.get(relative)
    if expected is None:
        return
    actual = hashlib.sha256(manifest.read_bytes()).hexdigest()
    if actual != expected:
        raise SystemExit(f"Manifest checksum mismatch for {relative}; do not train on a modified manifest")


def make_model(torch, models, nn, architecture: str, class_count: int, pretrained: bool):
    """Tạo bộ não nhận diện ảnh và chỉnh số đáp án đầu ra.

    pretrained=True nghĩa là bắt đầu từ một mạng đã học nhận diện hình ảnh
    nói chung. Lớp cuối được thay để mạng chọn giữa đúng class_count lớp cây.
    """
    weights_name = {
        "efficientnet_b0": "EfficientNet_B0_Weights",
        "mobilenet_v3_small": "MobileNet_V3_Small_Weights",
        "resnet18": "ResNet18_Weights",
    }[architecture]
    weights = getattr(models, weights_name).DEFAULT if pretrained else None
    model = getattr(models, architecture)(weights=weights)
    if architecture == "efficientnet_b0":
        model.classifier[1] = nn.Linear(model.classifier[1].in_features, class_count)
    elif architecture == "mobilenet_v3_small":
        model.classifier[3] = nn.Linear(model.classifier[3].in_features, class_count)
    else:
        model.fc = nn.Linear(model.fc.in_features, class_count)
    return model


def manifest_dataset(row: dict[str, str]) -> str:
    """Trả về tên nguồn thống nhất: PlantVillage hoặc PlantDoc.

    Các manifest có thể ghi nguồn ở cột source hoặc dataset. Hàm này chấp nhận
    hai cách ghi hợp lệ, nhưng dừng nếu hai cột cùng có mà nói khác nhau.
    """
    source = row.get("source") or ""
    dataset = row.get("dataset") or ""
    source_family = "PlantVillage" if source.startswith("PlantVillage") else "PlantDoc" if source.startswith("PlantDoc") else None
    dataset_family = "PlantVillage" if dataset == "PlantVillage Color" else "PlantDoc" if dataset == "PlantDoc" else None
    if source and source_family is None:
        raise SystemExit(f"Unsupported manifest source: {source!r}")
    if dataset and dataset_family is None:
        raise SystemExit(f"Unsupported manifest dataset: {dataset!r}")
    if source_family and dataset_family and source_family != dataset_family:
        raise SystemExit(f"Manifest source and dataset disagree: source={source!r}, dataset={dataset!r}")
    if source_family or dataset_family:
        return source_family or dataset_family or ""
    raise SystemExit(f"Unsupported training source in manifest: source={source!r}, dataset={dataset!r}")


def capped_rows_by_class_and_source(
    rows: list[dict[str, str]],
    classes: list[str],
    split: str,
    max_per_class: int,
) -> list[dict[str, str]]:
    """Lấy tối đa N ảnh mỗi lớp, riêng trong từng nguồn dữ liệu.

    Đây là tiện ích cho lần chạy thử nhỏ; mặc định max_per_class=0 nên không
    cắt bớt dữ liệu khi huấn luyện thật.
    """
    selected: list[dict[str, str]] = []
    for label in classes:
        rows_by_source: dict[str, list[dict[str, str]]] = defaultdict(list)
        for row in rows:
            if (row.get("canonical_label") or row["label"]) == label:
                rows_by_source[manifest_dataset(row)].append(row)
        for source, source_rows in sorted(rows_by_source.items()):
            random.Random(f"42:{split}:{label}:{source}").shuffle(source_rows)
            selected.extend(source_rows[:max_per_class])
    return selected


def train(manifest: Path, output: Path, epochs: int, batch_size: int, architecture: str, image_size: int, freeze_epochs: int, log_interval: int, log_file: Path, log_level: str, max_per_class: int, resume: bool, class_weighting: str, patience: int, selection_metric: str) -> None:
    """Huấn luyện mạng phân loại ảnh lá từ manifest.

    Hãy hình dung manifest là sổ hướng dẫn: mỗi dòng chỉ đường dẫn tới ảnh,
    tên lớp đúng, nguồn ảnh và ảnh thuộc nhóm nào. Hàm này chỉ đọc train để
    dạy mạng và validation để kiểm tra tiến bộ; dòng test được để dành đánh giá
    cuối, tuyệt đối không dùng để cập nhật trọng số hay chọn model.

    Một epoch là một lượt đi qua tất cả ảnh train. Ảnh được chia thành các
    batch (nhóm nhỏ) để máy xử lý. Sau mỗi batch, model đo lỗi và chỉnh trọng
    số; sau mỗi epoch, validation giúp chọn bản model tốt hơn.

    Args:
        manifest: File CSV liệt kê ảnh, nhãn, class_index và train/validation/test.
        output: Tên checkpoint và nơi ghi các file phụ trợ.
        epochs: Số lượt tối đa học qua toàn bộ ảnh train.
        batch_size: Số ảnh xử lý cùng lúc trong một batch.
        architecture: Kiểu mạng ảnh; lần train hiện tại thường dùng EfficientNet-B0.
        image_size: Cạnh ảnh sau resize trước khi đưa vào mạng.
        freeze_epochs: Số epoch đầu chỉ học lớp phân loại cuối.
        max_per_class: Giới hạn ảnh/lớp cho smoke test; 0 là dùng toàn bộ.
        resume: Tiếp tục từ checkpoint trước thay vì khởi tạo model mới.
        class_weighting: Cách cân bằng ảnh giữa lớp nhiều ảnh và ít ảnh.
        patience: Số epoch cho phép không tiến bộ trước khi dừng sớm.
        selection_metric: Chỉ số validation dùng để chọn checkpoint tốt nhất.
    """
    configure_logging(log_file, log_level)
    logger = logging.getLogger("smart-plant-care.training")
    try:
        import torch
        from PIL import Image
        from torch import nn
        from torch.utils.data import DataLoader, Dataset
        from torchvision import models, transforms
    except ImportError as exc:
        raise SystemExit("Training requires torch, torchvision and Pillow") from exc
    if epochs < 1 or freeze_epochs < 0 or freeze_epochs > epochs:
        raise SystemExit("epochs must be positive and freeze-epochs must be between 0 and epochs (inclusive)")
    if log_interval < 1:
        raise SystemExit("log-interval must be positive")
    if max_per_class < 0:
        raise SystemExit("max-per-class cannot be negative")
    if patience < 1:
        raise SystemExit("patience must be at least 1")
    # Kiểm tra xem danh sách ảnh có bị sửa ngoài dự kiến không, rồi ghi lại
    # mã băm của nó để sau này biết checkpoint được train từ manifest nào.
    # Seed cố định giúp việc xáo trộn ảnh/khởi tạo gần lặp lại được.
    verify_manifest_checksum(manifest)
    manifest_digest = hashlib.sha256(manifest.read_bytes()).hexdigest()
    random.seed(42)
    torch.manual_seed(42)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(42)
    # Chỉ lấy hai nhóm cần thiết:
    # - train: mạng được phép học từ ảnh và đáp án;
    # - validation: chỉ xem mạng làm tốt đến đâu, không dạy mạng từ ảnh này.
    # test bị bỏ qua để dành cho lần đánh giá cuối sau khi đã chọn model.
    rows = [row for row in csv.DictReader(manifest.open(encoding="utf-8", newline="")) if row["split"] in {"train", "validation"}]
    plantvillage_train_labels = {
        row.get("canonical_label") or row["label"]
        for row in rows
        if row["split"] == "train" and manifest_dataset(row) == "PlantVillage"
    }
    plantvillage_validation_labels = {
        row.get("canonical_label") or row["label"]
        for row in rows
        if row["split"] == "validation" and manifest_dataset(row) == "PlantVillage"
    }
    if not plantvillage_train_labels or not plantvillage_validation_labels:
        raise SystemExit("Training requires PlantVillage train and validation rows; PlantDoc cannot be the primary dataset")
    # Mạng trả về một dãy điểm số, ví dụ vị trí 0..37. Vì thế mỗi số phải
    # gắn với đúng một tên bệnh và thứ tự phải trùng registry dùng toàn hệ thống.
    # Sai thứ tự sẽ khiến điểm ở vị trí 0 bị gắn nhầm tên bệnh.
    class_by_index: dict[int, str] = {}
    for row in rows:
        label = row.get("canonical_label") or row.get("label")
        try:
            class_index = int(row["class_index"])
        except (KeyError, TypeError, ValueError) as exc:
            raise SystemExit("Manifest must include reviewed canonical_label and explicit class_index columns; regenerate it with prepare_training_data.py") from exc
        if class_index in class_by_index and class_by_index[class_index] != label:
            raise SystemExit(f"Manifest class_index {class_index} maps to multiple labels")
        class_by_index[class_index] = label
    if sorted(class_by_index) != list(range(len(class_by_index))):
        raise SystemExit("Manifest class_index values must be unique and contiguous from zero")
    classes = [class_by_index[index] for index in range(len(class_by_index))]
    registry_path = PROJECT_ROOT / "data" / "registry" / "canonical_classes.csv"
    with registry_path.open(encoding="utf-8-sig", newline="") as stream:
        registry_rows = list(csv.DictReader(stream))
    registry_rows.sort(key=lambda row: int(row["class_index"]))
    registry_classes = [row["model_label"] for row in registry_rows]
    if classes != registry_classes:
        raise SystemExit("Manifest class order does not exactly match data/registry/canonical_classes.csv")
    class_to_index = {label: index for index, label in enumerate(classes)}
    # Tạo mã nhận diện tập ảnh train + validation. Metadata lưu mã này để
    # truy lại dữ liệu đã dùng, không lưu nội dung ảnh vào metadata.
    training_sample_ids = sorted(
        "|".join((row["split"], row.get("sha256", ""), row.get("path", ""), row.get("canonical_label") or row.get("label", "")))
        for row in rows
    )
    training_data_digest = hashlib.sha256("\n".join(training_sample_ids).encode("utf-8")).hexdigest()

    class PlantDataset(Dataset):
        """Cầu nối giữa CSV manifest và ảnh mà PyTorch cần đọc.

        Mỗi lần được hỏi một mẫu, lớp này mở đúng file ảnh, biến đổi ảnh,
        đổi tên lớp thành số và trả về (ảnh, đáp án số, nguồn dataset).
        """

        def __init__(self, split: str):
            # Mỗi đối tượng chỉ chứa một nhóm, ví dụ train hoặc validation.
            self.rows = [row for row in rows if row["split"] == split]
            if max_per_class:
                self.rows = capped_rows_by_class_and_source(self.rows, classes, split, max_per_class)
            self.transform = transforms.Compose([
                transforms.Resize((image_size, image_size)),
                # Chỉ làm ảnh train hơi khác mỗi lần xem: lật, xoay nhẹ, đổi màu.
                # Nhờ vậy model học dấu hiệu của lá thay vì học thuộc góc chụp.
                # Validation không bị biến đổi để kết quả giữa các epoch so được.
                *([transforms.RandomHorizontalFlip(), transforms.RandomRotation(15), transforms.ColorJitter(0.15, 0.15, 0.12)] if split == "train" else []),
                transforms.ToTensor(),
                # Đổi ảnh thành các con số và chuẩn hóa màu giống cách mạng
                # pretrained đã quen nhìn ảnh.
                transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
            ])

        def __len__(self):
            return len(self.rows)

        def __getitem__(self, index):
            # PyTorch yêu cầu một phần tử cụ thể khi lấy dataset[index].
            row = self.rows[index]
            image_path = Path(row["path"])
            if not image_path.is_absolute():
                image_path = PROJECT_ROOT / image_path
            with Image.open(image_path) as image:
                label = row.get("canonical_label") or row["label"]
                # Ví dụ kết quả: tensor ảnh, số lớp đúng, "PlantDoc".
                # Số lớp là đáp án dùng tính lỗi; nguồn giúp xem riêng model
                # làm tốt trên PlantVillage hay PlantDoc.
                return self.transform(image.convert("RGB")), class_to_index[label], row.get("source", "PlantVillage-color")

    datasets = {split: PlantDataset(split) for split in ("train", "validation")}
    if not datasets["train"] or not datasets["validation"]:
        raise SystemExit("Manifest must contain non-empty train and validation splits")
    if selection_metric == "validation_plantdoc_macro_f1" and not any(row.get("source") == "PlantDoc" for row in datasets["validation"].rows):
        raise SystemExit("validation_plantdoc_macro_f1 requires PlantDoc validation rows; use prepare_domain_adaptation_data.py first")
    # Dùng card đồ họa nếu máy có; nếu không thì chạy trên CPU.
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    loaders = {
        # DataLoader gom ảnh thành batch. Train xáo trộn để model không học
        # theo thứ tự file; validation giữ thứ tự vì chỉ cần đo kết quả.
        "train": DataLoader(datasets["train"], batch_size=batch_size, shuffle=True, num_workers=0, pin_memory=device.type == "cuda"),
        "validation": DataLoader(datasets["validation"], batch_size=batch_size, shuffle=False, num_workers=0, pin_memory=device.type == "cuda"),
    }
    if resume:
        # Tiếp tục train chỉ an toàn khi model cũ và dữ liệu mới cùng kiểu:
        # phải giữ nguyên kiến trúc, thứ tự nhãn, kích thước ảnh, cách cân bằng
        # lớp và chỉ số chọn model.
        state_path = output.with_suffix(".pth")
        metadata_path = output.with_suffix(".metadata.json")
        if not state_path.is_file() or not metadata_path.is_file():
            raise SystemExit(f"Cannot resume: checkpoint or metadata is missing for {output}")
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        if metadata.get("architecture") != architecture or metadata.get("classes") != classes or metadata.get("image_size") != image_size:
            raise SystemExit("Cannot resume: architecture, manifest class mapping, or image size differs from checkpoint")
        if metadata.get("class_weighting") != class_weighting:
            raise SystemExit("Cannot resume: checkpoint training class_weighting is missing or differs; start a new named experiment instead")
        if metadata.get("selection_metric", "validation_macro_f1") != selection_metric:
            raise SystemExit("Cannot resume: checkpoint selection metric differs; start a new named experiment instead")
        start_epoch = int(metadata["epoch"])
        if start_epoch >= epochs:
            raise SystemExit(f"Checkpoint already reached epoch {start_epoch}; requested total epochs is {epochs}")
        model = make_model(torch, models, nn, architecture, len(classes), pretrained=False)
        checkpoint = torch.load(state_path, map_location="cpu", weights_only=True)
        model.load_state_dict(checkpoint["state_dict"])
        best_f1 = float(metadata.get("best_selection_metric_value", metadata.get("best_validation_macro_f1", -1.0)))
        status_path = output.with_suffix(".training.json")
        previous = json.loads(status_path.read_text(encoding="utf-8")) if status_path.is_file() else {}
        history = list(previous.get("history", []))[:start_epoch]
        logger.info("checkpoint_resume_loaded checkpoint=%s completed_epochs=%s best_validation_macro_f1=%.6f", state_path.resolve(), start_epoch, best_f1)
    else:
        start_epoch = 0
        best_f1 = -1.0
        history: list[dict[str, Any]] = []
        # Bắt đầu bằng các trọng số đã học từ trước: model đã biết các nét ảnh
        # chung như cạnh, màu, hình dạng, rồi sẽ học đặc điểm lá cây cụ thể.
        model = make_model(torch, models, nn, architecture, len(classes), pretrained=True)
    model = model.to(device)
    logger.info("training_started architecture=%s epochs=%s freeze_epochs=%s batch_size=%s image_size=%s device=%s cuda_available=%s torch=%s torchvision=%s cpu_threads=%s classes=%s train_images=%s validation_images=%s manifest=%s", architecture, epochs, freeze_epochs, batch_size, image_size, device, torch.cuda.is_available(), torch.__version__, __import__("torchvision").__version__, torch.get_num_threads(), len(classes), len(datasets["train"]), len(datasets["validation"]), manifest.resolve())
    if architecture == "efficientnet_b0":
        feature_parameters = list(model.features.parameters())
        head_parameters = list(model.classifier.parameters())
    elif architecture == "mobilenet_v3_small":
        feature_parameters = list(model.features.parameters())
        head_parameters = list(model.classifier.parameters())
    else:
        feature_parameters = list(model.layer1.parameters()) + list(model.layer2.parameters()) + list(model.layer3.parameters()) + list(model.layer4.parameters())
        head_parameters = list(model.fc.parameters())
    # "Feature" là phần đầu/cuối mạng nhận ra mẫu ảnh; "classifier" là phần
    # cuối chọn tên lớp. Đầu tiên giữ nguyên feature và chỉ dạy classifier.
    # Sau freeze_epochs thì cho cả hai phần học để thích nghi tốt hơn với lá.
    backbone_frozen = start_epoch < freeze_epochs
    for parameter in feature_parameters:
        parameter.requires_grad = not backbone_frozen
    optimizer = torch.optim.AdamW(head_parameters if backbone_frozen else model.parameters(), lr=1e-3 if backbone_frozen else 1e-4, weight_decay=1e-4)
    # Nếu validation đứng yên, giảm learning rate (độ lớn mỗi lần chỉnh)
    # để các bước học nhỏ và nhẹ hơn.
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode="max", factor=0.5, patience=1, threshold=0.001, min_lr=1e-6)
    train_counts = [0] * len(classes)
    for row in datasets["train"].rows:
        train_counts[class_to_index[row.get("canonical_label") or row["label"]]] += 1
    if any(count == 0 for count in train_counts):
        raise SystemExit("Every mapped class must have at least one training image")
    if class_weighting == "sqrt_inverse":
        # Lớp có ít ảnh được tính lỗi nặng hơn một chút để model không chỉ
        # giỏi các lớp phổ biến. Căn bậc hai làm mức ưu tiên dịu hơn.
        # Label smoothing không bắt model phải tự tin 100% với từng ảnh train.
        max_count = max(train_counts)
        weights = torch.tensor([(max_count / count) ** 0.5 for count in train_counts], dtype=torch.float32, device=device)
        weights = weights / weights.mean()
        criterion = nn.CrossEntropyLoss(weight=weights, label_smoothing=0.05)
    else:
        weights = None
        criterion = nn.CrossEntropyLoss(label_smoothing=0.05)
    logger.info("training_class_balance strategy=%s class_counts=%s class_weights=%s", class_weighting, json.dumps(dict(zip(classes, train_counts)), ensure_ascii=False), json.dumps([round(float(x), 4) for x in weights.cpu()] if weights is not None else None))
    started = time.time()
    output.parent.mkdir(parents=True, exist_ok=True)
    epochs_without_improvement = 0
    stopped_early = False

    for epoch in range(start_epoch, epochs):
        # Bắt đầu một vòng học mới; mỗi vòng xử lý tất cả batch train,
        # rồi chạy validation để xem có tiến bộ so với vòng trước không.
        epoch_started = time.time()
        if epoch == freeze_epochs:
            # Mở backbone sau giai đoạn warm-up và dùng tốc độ học nhỏ hơn
            # để không làm hỏng nhanh các đặc trưng đã học trước.
            for parameter in feature_parameters:
                parameter.requires_grad = True
            optimizer = torch.optim.AdamW(model.parameters(), lr=1e-4, weight_decay=1e-4)
            scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode="max", factor=0.5, patience=1, threshold=0.001, min_lr=1e-6)
        record: dict[str, Any] = {"epoch": epoch + 1, "learning_rate": optimizer.param_groups[0]["lr"]}
        for split in ("train", "validation"):
            # Train bật chế độ học. Validation bật chế độ kiểm tra và bên dưới
            # sẽ không tính gradient, vì validation không được phép dạy model.
            model.train(split == "train")
            loss_sum = correct = total = 0
            true_counts = [0] * len(classes)
            predicted_counts = [0] * len(classes)
            true_positive = [0] * len(classes)
            confusion = [[0] * len(classes) for _ in classes]
            confidence_bins = [[0, 0.0, 0] for _ in range(15)]
            top3_correct = 0
            brier_sum = 0.0
            source_predictions: dict[str, list[tuple[int, int]]] = defaultdict(list)
            for batch_index, (images, targets, sources) in enumerate(loaders[split], start=1):
                images, targets = images.to(device), targets.to(device)
                if split == "train":
                    optimizer.zero_grad(set_to_none=True)
                with torch.set_grad_enabled(split == "train"):
                    # Bước 1: model nhìn batch ảnh và cho điểm từng lớp.
                    logits = model(images)
                    # Bước 2: loss đo mức lệch giữa các điểm và đáp án thật.
                    loss = criterion(logits, targets)
                    if split == "train":
                        # Bước 3: lần ngược từ lỗi để biết cần chỉnh trọng số nào,
                        # rồi optimizer thực hiện việc chỉnh. Chỉ train mới làm vậy.
                        loss.backward()
                        optimizer.step()
                predictions = logits.argmax(1)
                probabilities = logits.softmax(dim=1)
                # Chuyển điểm thành xác suất tương đối; top-3 xem đáp án đúng
                # có nằm trong ba lựa chọn đầu không.
                top3 = probabilities.topk(min(3, len(classes)), dim=1).indices
                top3_correct += int((top3 == targets.unsqueeze(1)).any(dim=1).sum())
                one_hot = torch.nn.functional.one_hot(targets, num_classes=len(classes)).to(probabilities.dtype)
                brier_sum += float((probabilities - one_hot).square().sum(dim=1).sum())
                for source, target, prediction in zip(sources, targets.detach().cpu().tolist(), predictions.detach().cpu().tolist()):
                    source_predictions[source].append((target, prediction))
                for target, prediction, score in zip(targets.detach().cpu().tolist(), predictions.detach().cpu().tolist(), probabilities.max(dim=1).values.detach().cpu().tolist()):
                    confusion[target][prediction] += 1
                    bucket = min(int(score * len(confidence_bins)), len(confidence_bins) - 1)
                    confidence_bins[bucket][0] += 1
                    confidence_bins[bucket][1] += score
                    confidence_bins[bucket][2] += int(target == prediction)
                loss_sum += float(loss.detach()) * targets.size(0)
                correct += int((predictions == targets).sum())
                total += targets.size(0)
                for target, prediction in zip(targets.detach().cpu().tolist(), predictions.detach().cpu().tolist()):
                    true_counts[target] += 1
                    predicted_counts[prediction] += 1
                    if target == prediction:
                        true_positive[target] += 1
                if batch_index % log_interval == 0 or batch_index == len(loaders[split]):
                    elapsed = time.time() - epoch_started
                    batches_done = batch_index if split == "train" else len(loaders["train"]) + batch_index
                    batches_total = len(loaders["train"]) + len(loaders["validation"])
                    batches_per_second = batches_done / max(elapsed, 1e-6)
                    eta_seconds = (batches_total - batches_done) / max(batches_per_second, 1e-6)
                    logger.info("epoch_progress epoch=%s/%s split=%s batch=%s/%s samples=%s/%s running_loss=%.5f elapsed_seconds=%.1f eta_seconds=%.1f", epoch + 1, epochs, split, batch_index, len(loaders[split]), total, len(datasets[split]), loss_sum / max(total, 1), elapsed, eta_seconds)
            # Sau khi chạy hết split, tính precision/recall/F1 cho từng lớp.
            # Chúng bổ sung cho accuracy, vì accuracy chung có thể che giấu
            # việc model bỏ sót một lớp ít ảnh.
            recalls = [tp / support if support else 0 for tp, support in zip(true_positive, true_counts)]
            precisions = [tp / predicted if predicted else 0 for tp, predicted in zip(true_positive, predicted_counts)]
            f1s = [2 * p * r / (p + r) if p + r else 0 for p, r in zip(precisions, recalls)]
            per_class = {
                classes[index]: {
                    "precision": precisions[index],
                    "recall": recalls[index],
                    "f1": f1s[index],
                    "support": true_counts[index],
                }
                for index in range(len(classes))
            }
            record[f"{split}_loss"] = loss_sum / max(total, 1)
            record[f"{split}_accuracy"] = correct / max(total, 1)
            record[f"{split}_macro_precision"] = sum(precisions) / len(precisions)
            record[f"{split}_macro_recall"] = sum(recalls) / len(recalls)
            record[f"{split}_macro_f1"] = sum(f1s) / len(f1s)
            record[f"{split}_weighted_precision"] = sum(p * support for p, support in zip(precisions, true_counts)) / max(total, 1)
            record[f"{split}_weighted_recall"] = sum(r * support for r, support in zip(recalls, true_counts)) / max(total, 1)
            record[f"{split}_weighted_f1"] = sum(f1 * support for f1, support in zip(f1s, true_counts)) / max(total, 1)
            record[f"{split}_top3_accuracy"] = top3_correct / max(total, 1)
            record[f"{split}_brier_score"] = brier_sum / max(total, 1)
            record[f"{split}_expected_calibration_error_15_bins"] = sum(
                abs(correct_count / count - confidence_sum / count) * count
                for count, confidence_sum, correct_count in confidence_bins
                if count
            ) / max(total, 1)
            record[f"{split}_per_class"] = per_class
            record[f"{split}_confusion_matrix"] = confusion
            # Tính Macro-F1 riêng cho từng nguồn ảnh. Nếu điểm PlantVillage cao
            # nhưng PlantDoc thấp, model còn khó xử lý ảnh từ nguồn khác.
            for source, pairs in source_predictions.items():
                present = [i for i, support in enumerate([sum(t == i for t, _ in pairs) for i in range(len(classes))]) if support]
                source_f1 = []
                for class_index in present:
                    tp = sum(t == class_index and p == class_index for t, p in pairs)
                    support = sum(t == class_index for t, _ in pairs)
                    predicted_count = sum(p == class_index for _, p in pairs)
                    precision = tp / predicted_count if predicted_count else 0.0
                    recall = tp / support if support else 0.0
                    source_f1.append(2 * precision * recall / (precision + recall) if precision + recall else 0.0)
                record[f"{split}_{source.lower().replace('-', '_')}_macro_f1"] = sum(source_f1) / len(source_f1) if source_f1 else 0.0
        history.append(record)
        logger.info("epoch_completed metrics=%s", json.dumps(record, ensure_ascii=False))
        # Lưu lịch sử sau mỗi epoch để vẫn còn số liệu nếu lần chạy bị ngắt.
        output.with_suffix(".training.json").write_text(json.dumps({
            "history": history,
            "completed_epochs": len(history),
            "requested_epochs": epochs,
            "complete": False,
            "max_per_class": max_per_class,
            "train_images": len(datasets["train"]),
            "validation_images": len(datasets["validation"]),
            "seconds_this_resume": round(time.time() - started, 2),
            "resumed_from_epoch": start_epoch,
        }, indent=2), encoding="utf-8")
        if selection_metric not in record:
            raise SystemExit(f"Selection metric {selection_metric!r} is not present in this validation split; available: {[key for key in record if key.startswith('validation_') and key.endswith('_macro_f1')]}")
        # Metric là thước đo được chọn để so các vòng học. Chỉ validation được
        # dùng ở đây, không dùng test. Scheduler sẽ giảm tốc độ học nếu điểm đứng yên.
        val_f1 = float(record[selection_metric])
        scheduler.step(val_f1)
        if val_f1 > best_f1:
            best_f1 = val_f1
            epochs_without_improvement = 0
            model.cpu().eval()
            # Chỉ thay bản lưu tốt nhất khi điểm validation tăng.
            # .pt là model đóng gói để chạy; .pth là các con số trọng số để
            # backend dựng lại kiến trúc PyTorch.
            scripted_tmp = output.with_suffix(".pt.tmp")
            state_tmp = output.with_suffix(".pth.tmp")
            torch.jit.script(model).save(str(scripted_tmp))
            torch.save({"architecture": architecture, "state_dict": model.state_dict()}, state_tmp)
            os.replace(scripted_tmp, output)
            state_path = output.with_suffix(".pth")
            os.replace(state_tmp, state_path)
            checkpoint_digest = hashlib.sha256(state_path.read_bytes()).hexdigest()
            model.to(device)
            output.with_suffix(".labels.txt").write_text("\n".join(classes) + "\n", encoding="utf-8")
            class_to_index_payload = {label: index for index, label in enumerate(classes)}
            index_to_class_payload = {str(index): label for index, label in enumerate(classes)}
            registry_path = Path(__file__).parents[1] / "data" / "registry" / "canonical_classes.csv"
            try:
                with registry_path.open(encoding="utf-8-sig", newline="") as registry_stream:
                    registry_rows = csv.DictReader(registry_stream)
                    canonical_by_label = {item["model_label"]: item["canonical_class_id"] for item in registry_rows}
                canonical_classes = {label: canonical_by_label[label] for label in classes if label in canonical_by_label}
            except (OSError, KeyError, TypeError, ValueError):
                canonical_classes = {}
            output.with_suffix(".metadata.json").write_text(json.dumps({
                # Metadata là tờ hướng dẫn đi kèm model: tên/ thứ tự lớp,
                # kích thước và cách chuẩn hóa ảnh, phiên bản và dấu vân tay dữ liệu.
                "architecture": architecture, "version": f"1.0.0+{checkpoint_digest[:12]}",
                "checkpoint_sha256": checkpoint_digest,
                "manifest_sha256": manifest_digest,
                "training_data_sha256": training_data_digest,
                "classes": classes, "image_size": image_size,
                "canonical_classes": canonical_classes, "registry_version": "plant-disease-v1",
                "class_to_idx": class_to_index_payload,
                "gradcam_layer": {"efficientnet_b0": "features.8", "mobilenet_v3_small": "features.12", "resnet18": "layer4"}[architecture],
                "normalization": {"mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225]},
                "pretrained": True, "best_validation_macro_f1": float(record["validation_macro_f1"]),
                "best_selection_metric_value": best_f1,
                "epoch": epoch + 1, "seed": 42, "manifest": str(manifest.resolve()),
                "max_per_class": max_per_class,
                "class_weighting": class_weighting,
                "selection_metric": selection_metric,
                "freeze_epochs": freeze_epochs,
                "scheduler": "ReduceLROnPlateau(mode=max, factor=0.5, patience=1, threshold=0.001)",
                "early_stopping_patience": patience,
                "train_images": len(datasets["train"]),
                "validation_images": len(datasets["validation"]),
            }, indent=2), encoding="utf-8")
        else:
            epochs_without_improvement += 1
        if epochs_without_improvement >= patience:
            stopped_early = True
            logger.info("early_stopping_triggered epoch=%s best_validation_macro_f1=%.6f patience=%s", epoch + 1, best_f1, patience)
            break
    # Báo cáo cuối cho biết run hoàn tất hay dừng sớm, số epoch và hash dữ liệu.
    output.with_suffix(".training.json").write_text(json.dumps({
        "history": history,
        "completed_epochs": len(history),
        "requested_epochs": epochs,
        "complete": True,
        "max_per_class": max_per_class,
        "class_weighting": class_weighting,
        "train_images": len(datasets["train"]),
        "validation_images": len(datasets["validation"]),
        "seconds": round(time.time() - started, 2),
        "resumed_from_epoch": start_epoch,
        "stopped_early": stopped_early,
        "stop_reason": "validation_macro_f1_patience" if stopped_early else "requested_epochs_completed",
        "manifest_sha256": manifest_digest,
        "training_data_sha256": training_data_digest,
    }, indent=2), encoding="utf-8")
    logger.info("training_completed selection_metric=%s best_metric=%.6f checkpoint=%s log=%s", selection_metric, best_f1, output.resolve(), log_file.resolve())


if __name__ == "__main__":
    # Các giá trị ở đây là mặc định khi chạy scripts/train.py từ dòng lệnh.
    # Có thể đổi manifest, kiến trúc, epoch, batch size và metric chọn checkpoint.
    parser = argparse.ArgumentParser(description="Train a transfer learning classifier; choose checkpoints on a declared validation macro-F1 metric.")
    parser.add_argument(
        "--manifest",
        type=Path,
        required=True,
        help="Prepared dataset manifest; train/validation rows only are used, and reviewed PlantDoc images may augment registered classes",
    )
    parser.add_argument("--output", type=Path, default=Path("models/plant_health.pt"))
    # Tham số học chính: epochs là số lượt học, batch-size là số ảnh/lượt,
    # image-size là kích thước đầu vào, freeze-epochs là giai đoạn chỉ học lớp cuối.
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--freeze-epochs", type=int, default=2)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--architecture", choices=["efficientnet_b0", "mobilenet_v3_small", "resnet18"], default="efficientnet_b0")
    parser.add_argument("--log-interval", type=int, default=50, help="Write progress after this many batches")
    parser.add_argument("--log-file", type=Path, default=Path("data/logs/training.log"))
    parser.add_argument("--log-level", choices=["DEBUG", "INFO", "WARNING"], default="INFO")
    parser.add_argument("--max-per-class", type=int, default=0, help="Deterministic per-class cap on train/validation for smoke runs; 0 means use all rows")
    parser.add_argument("--resume", action="store_true", help="Resume weights and epoch count from the existing output checkpoint")
    parser.add_argument("--class-weighting", choices=["sqrt_inverse", "none"], default="sqrt_inverse", help="Use gentle inverse-square-root weights from train class counts")
    parser.add_argument("--patience", type=int, default=4, help="Early-stop after this many epochs without validation Macro-F1 improvement")
    parser.add_argument("--selection-metric", choices=["validation_macro_f1", "validation_plantdoc_macro_f1"], default="validation_macro_f1", help="Use PlantDoc validation Macro-F1 for domain adaptation; never select on test metrics")
    args = parser.parse_args()
    train(args.manifest, args.output, args.epochs, args.batch_size, args.architecture, args.image_size, args.freeze_epochs, args.log_interval, args.log_file, args.log_level, args.max_per_class, args.resume, args.class_weighting, args.patience, args.selection_metric)
