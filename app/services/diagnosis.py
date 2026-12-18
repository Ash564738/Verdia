from __future__ import annotations

import base64
import hashlib
import io
import json
from collections import Counter
from pathlib import Path
from typing import Any
import logging
import time

from PIL import Image

logger = logging.getLogger("smart-plant-care.diagnosis")


class DiagnosisService:
    """Phụ trách dùng model đã huấn luyện để xem ảnh lá mới.

    Luồng dễ hình dung:
    1. load() mở model và các tờ hướng dẫn đi kèm khi backend khởi động.
    2. predict() đổi ảnh thành dạng model hiểu, lấy điểm cho từng lớp,
       rồi quyết định trả chẩn đoán hay "chưa chắc".
    3. explain() tạo ảnh phủ màu để minh họa vùng ảnh có ảnh hưởng tới kết quả.
    4. info()/analytics() cung cấp thông tin model và thống kê runtime.
    """

    def __init__(self) -> None:
        # Các biến bắt đầu ở trạng thái "chưa nạp". Backend gọi load() sau.
        self.model_status = "fallback"
        self._model = None
        self._transform = None
        self._cam_layer_name: str | None = None
        self._input_size = 224
        # Nếu file threshold có mặt, load() sẽ thay ngưỡng mặc định này.
        self._confidence_threshold = 0.60
        # Chỉ dùng cho thống kê runtime trong tiến trình hiện tại.
        self._predictions: list[dict[str, Any]] = []
        # Nhãn dự phòng; khi model hoạt động sẽ được thay bằng danh sách 38 nhãn.
        self._labels = ["healthy", "apple_scab", "tomato_early_blight", "potato_late_blight"]
        self._class_registry: dict[str, dict[str, str]] = {}
        self._registry_version = "unavailable"
        self._checkpoint_path: Path | None = None
        self._checkpoint_signature: tuple[int, int] | None = None
        self._checkpoint_sha256: str | None = None

    def load(self) -> None:
        """Nạp model và mọi thông tin cần để giải nghĩa đầu ra của model.

        Các file đi cùng checkpoint có vai trò khác nhau:
        - .pth: các trọng số PyTorch đã học;
        - .pt: bản TorchScript có thể chạy trực tiếp nếu không có .pth;
        - .labels.txt: thứ tự tên lớp ứng với các điểm đầu ra;
        - .metadata.json: kiến trúc, kích thước ảnh, phiên bản và checksum;
        - .threshold.json: mốc dưới đó kết quả được coi là chưa chắc.
        """
        checkpoint = Path(__file__).parents[2] / "models" / "plant_health.pt"
        state_checkpoint = checkpoint.with_suffix(".pth")
        labels_file = checkpoint.with_suffix(".labels.txt")
        metadata_file = checkpoint.with_suffix(".metadata.json")
        self._checkpoint_path = None
        self._checkpoint_signature = None
        self._checkpoint_sha256 = None
        metadata: dict[str, Any] = {}
        logger.info("model_load_started torchscript_exists=%s state_dict_exists=%s labels_exists=%s metadata_exists=%s", checkpoint.exists(), state_checkpoint.exists(), labels_file.exists(), metadata_file.exists())
        # Model trả ra danh sách điểm theo index, không tự trả tên bệnh.
        # File này cho biết index 0, 1, 2... tương ứng với tên lớp nào.
        if labels_file.exists():
            self._labels = [line.strip() for line in labels_file.read_text().splitlines() if line.strip()]
        if metadata_file.exists():
            import json
            metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
        # Threshold giống như vạch "đủ chắc chưa?". Nó được hiệu chỉnh trên
        # validation, không phải một loại bệnh hay nhãn mà model học.
        threshold_file = checkpoint.with_suffix(".threshold.json")
        if threshold_file.exists():
            threshold_config = json.loads(threshold_file.read_text(encoding="utf-8"))
            candidate_threshold = float(threshold_config.get("confidence_threshold", self._confidence_threshold))
            if 0.0 <= candidate_threshold <= 1.0:
                self._confidence_threshold = candidate_threshold
            else:
                logger.warning("model_threshold_invalid value=%s; using default=0.6", candidate_threshold)
        if not checkpoint.exists() and not state_checkpoint.exists():
            logger.warning("diagnosis_checkpoint_missing path=%s", checkpoint)
            return
        try:
            import torch
            from torch import nn
            from torchvision import transforms
            from app.taxonomy import taxonomy

            active_taxonomy = taxonomy()
            self._registry_version = active_taxonomy["registry_version"]
            self._class_registry = active_taxonomy["class_by_label"]
            # Registry là danh sách chuẩn của ứng dụng. Phải khớp từng vị trí
            # với file labels, nếu không điểm của model sẽ mang tên bệnh sai.
            if self._labels != [row["model_label"] for row in active_taxonomy["classes"]]:
                raise ValueError("Model class order does not match the active canonical class registry")

            if state_checkpoint.exists():
                from torchvision import models

                # .pth chỉ chứa trọng số, nên phải dựng đúng kiểu mạng và lớp cuối
                # trước, sau đó mới đặt lại các con số đã học vào mạng.
                architecture = metadata.get("architecture", "efficientnet_b0")
                constructors = {
                    "efficientnet_b0": models.efficientnet_b0,
                    "mobilenet_v3_small": models.mobilenet_v3_small,
                    "resnet18": models.resnet18,
                }
                if architecture not in constructors:
                    raise ValueError(f"Unsupported model architecture: {architecture}")
                self._model = constructors[architecture](weights=None)
                if architecture == "efficientnet_b0":
                    self._model.classifier[1] = nn.Linear(self._model.classifier[1].in_features, len(self._labels))
                elif architecture == "mobilenet_v3_small":
                    self._model.classifier[3] = nn.Linear(self._model.classifier[3].in_features, len(self._labels))
                else:
                    self._model.fc = nn.Linear(self._model.fc.in_features, len(self._labels))
                payload = torch.load(state_checkpoint, map_location="cpu", weights_only=True)
                self._model.load_state_dict(payload["state_dict"], strict=True)
                self._cam_layer_name = metadata.get("gradcam_layer")
                self.model_status = "pytorch"
            else:
                # Nếu không có .pth, .pt đã đóng gói sẵn cấu trúc và phép tính
                # để có thể gọi model trực tiếp.
                self._model = torch.jit.load(str(checkpoint), map_location="cpu").eval()
                self.model_status = "torchscript"
            self._model.eval()
            self._input_size = int(metadata.get("image_size", 224))
            # Dùng đúng kích thước và cách đổi màu như lúc train.
            # Nếu xử lý ảnh khác, model sẽ nhận dữ liệu theo một "thang đo" lạ.
            self._transform = transforms.Compose(
                [
                    transforms.Resize((self._input_size, self._input_size)),
                    transforms.ToTensor(),
                    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
                ]
            )
            self._model_version = str(metadata.get("version", "1.0.0"))
            actual_path = state_checkpoint if state_checkpoint.exists() else checkpoint
            fingerprint = hashlib.sha256(actual_path.read_bytes()).hexdigest()
            expected_fingerprint = metadata.get("checkpoint_sha256")
            # Hash giống dấu vân tay của file: nếu trọng số không giống file
            # mà metadata mô tả, không coi checkpoint đó là bản hợp lệ.
            if expected_fingerprint and str(expected_fingerprint).lower() != fingerprint.lower():
                raise ValueError("Checkpoint SHA-256 does not match its model metadata")
            checkpoint_stat = actual_path.stat()
            self._checkpoint_path = actual_path
            self._checkpoint_signature = (checkpoint_stat.st_mtime_ns, checkpoint_stat.st_size)
            self._checkpoint_sha256 = fingerprint
            logger.info("model_load_succeeded source=%s architecture=%s version=%s class_count=%s image_size=%s threshold=%.6f checkpoint_bytes=%s checkpoint_sha256=%s", "pytorch_state_dict" if state_checkpoint.exists() else "torchscript", metadata.get("architecture", "unknown"), self._model_version, len(self._labels), self._input_size, self._confidence_threshold, actual_path.stat().st_size, fingerprint)
        except Exception as exc:
            # Không tiếp tục với model nạp lỗi: đánh dấu unavailable và để API
            # báo rõ rằng model chưa sẵn sàng.
            self.model_status = f"checkpoint_unavailable:{type(exc).__name__}"
            self._model = None
            self._transform = None
            logger.exception("model_load_failed exception_type=%s", type(exc).__name__)

    def info(self) -> dict[str, Any]:
        """Trả thông tin model, trạng thái nạp và metric đánh giá đã lưu.

        Không tính lại accuracy ở đây. Chỉ trả metric nếu checksum của báo cáo
        trùng checkpoint hiện tại, để tránh hiển thị điểm của model cũ.
        """
        root = Path(__file__).parents[2]
        checkpoint = root / "models" / "plant_health.pt"
        metadata_path = checkpoint.with_suffix(".metadata.json")
        training_path = checkpoint.with_suffix(".training.json")
        evaluation_path = checkpoint.with_suffix(".evaluation.json")
        plantdoc_evaluation_path = checkpoint.with_suffix(".plantdoc-evaluation.json")
        metadata = json.loads(metadata_path.read_text(encoding="utf-8")) if metadata_path.exists() else {}
        training = json.loads(training_path.read_text(encoding="utf-8")) if training_path.exists() else {}
        evaluation = json.loads(evaluation_path.read_text(encoding="utf-8")) if evaluation_path.exists() else {}
        plantdoc_evaluation = json.loads(plantdoc_evaluation_path.read_text(encoding="utf-8")) if plantdoc_evaluation_path.exists() else {}
        active_path = self._checkpoint_path if self._model is not None and self._checkpoint_path else checkpoint
        import torch

        active_checkpoint_sha256 = self._checkpoint_sha256 if self._model is not None else None
        checkpoint_current = False
        if self._model is not None and self._checkpoint_signature is not None and active_path.exists():
            active_stat = active_path.stat()
            checkpoint_current = (active_stat.st_mtime_ns, active_stat.st_size) == self._checkpoint_signature
        evaluation_is_current = (
            checkpoint_current
            and evaluation.get("checkpoint_sha256") == active_checkpoint_sha256
            and evaluation.get("dataset") == "PlantVillage official test"
            and bool(evaluation.get("confusion_matrix"))
            and bool(evaluation.get("per_class"))
        )
        plantdoc_evaluation_is_current = (
            checkpoint_current
            and plantdoc_evaluation.get("checkpoint_sha256") == active_checkpoint_sha256
            and plantdoc_evaluation.get("dataset") == "PlantDoc official test"
            and bool(plantdoc_evaluation.get("mapped_metrics"))
        )
        return {
            "status": self.model_status,
            "loaded": self._model is not None and self._transform is not None,
            "architecture": metadata.get("architecture"),
            "version": getattr(self, "_model_version", "1.0.0"),
            "class_count": len(self._labels),
            "classes": self._labels,
            "registry_version": self._registry_version,
            "image_size": self._input_size,
            "confidence_threshold": self._confidence_threshold,
            "checkpoint": active_path.name if active_path.exists() else None,
            "checkpoint_bytes": active_path.stat().st_size if active_path.exists() else None,
            "checkpoint_sha256": active_checkpoint_sha256,
            "checkpoint_current": checkpoint_current,
            "torch_version": torch.__version__,
            "cuda_available": torch.cuda.is_available(),
            "training_complete": training.get("complete"),
            "completed_epochs": training.get("completed_epochs"),
            "requested_epochs": training.get("requested_epochs"),
            "plantvillage_test_accuracy": evaluation.get("accuracy") if evaluation_is_current else None,
            "plantvillage_test_macro_f1": evaluation.get("macro_f1") if evaluation_is_current else None,
            "plantdoc_test_accuracy": (
                plantdoc_evaluation["mapped_metrics"].get("accuracy")
                if plantdoc_evaluation_is_current
                else None
            ),
            "plantdoc_test_macro_f1": (
                plantdoc_evaluation["mapped_metrics"].get("macro_f1")
                if plantdoc_evaluation_is_current
                else None
            ),
            "plantdoc_test_known_rejection_rate": (
                plantdoc_evaluation.get("known_rejection_rate")
                if plantdoc_evaluation_is_current
                else None
            ),
            "plantdoc_test_mapped_samples": (
                plantdoc_evaluation.get("mapped_known_samples")
                if plantdoc_evaluation_is_current
                else None
            ),
        }

    @staticmethod
    def _normalize_crop(value: str) -> str:
        # Các tên như "Corn (maize)" và "corn" cần quy về cùng dạng
        # để so sánh lựa chọn của người dùng với nhãn của model.
        crop = value.strip().lower().replace("_", " ")
        return {
            "pepper, bell": "bell pepper", "bell pepper": "bell pepper",
            "corn (maize)": "corn", "maize": "corn",
            "cherry (including sour)": "cherry",
        }.get(crop, crop)

    def predict(self, image: Image.Image, request_id: str = "-", expected_species: str | None = None) -> dict[str, Any]:
        """Dự đoán bệnh từ một ảnh và tạo kết quả cho API.

        Args:
            image: Ảnh lá đã được API kiểm tra và giải mã.
            request_id: Mã để tìm log của đúng request nếu cần dò lỗi.
            expected_species: Loài cây người dùng chọn; nếu bỏ trống, model
                tự chọn trong tất cả loài nó biết.

        Kết quả là lớp có điểm cao nhất cùng confidence, vài lớp đứng sau,
        trạng thái healthy/diagnosed/uncertain/unsupported_crop và hướng dẫn.
        Confidence là điểm model nghiêng về lớp đó, không phải lời cam kết chắc chắn.
        """
        started = time.perf_counter()
        original_mode = image.mode
        logger.info("diagnosis_inference_started request_id=%s width=%s height=%s source_mode=%s model_status=%s threshold=%.6f", request_id, image.width, image.height, original_mode, self.model_status, self._confidence_threshold)
        if image.width < 32 or image.height < 32:
            logger.warning("diagnosis_inference_rejected request_id=%s reason=dimensions width=%s height=%s", request_id, image.width, image.height)
            raise ValueError("Image dimensions must be at least 32x32 pixels")

        if self._model is not None and self._transform is not None:
            import torch

            # Nếu người dùng chọn cây, chuẩn hóa tên rồi tìm các lớp bệnh của cây đó.
            # Model vẫn chấm mọi lớp: nhờ vậy ta phát hiện được trường hợp ảnh
            # có vẻ thuộc loài khác với loài người dùng đã chọn.
            expected_crop = self._normalize_crop(expected_species) if expected_species else None
            crop_indices = [i for i, candidate in enumerate(self._labels)
                            if self._normalize_crop(self._split_label(candidate)[0]) == expected_crop] if expected_crop else []
            if expected_crop and not crop_indices:
                # Model registry không có lớp nào cho loài được chọn;
                # trả unsupported thay vì đoán một bệnh thuộc cây khác.
                logger.info("diagnosis_predict_completed request_id=%s expected_species=%s status=unsupported_crop duration_ms=%.2f", request_id, expected_species, (time.perf_counter() - started) * 1000)
                return {
                    "diagnosis": "unsupported_crop", "canonical_class_id": None,
                    "plant_id": None, "disease_id": None, "registry_version": self._registry_version,
                    "confidence": 0.0, "model": {"name": self.model_status, "version": getattr(self, "_model_version", "1.0.0")},
                    "plant": {"name": expected_species, "name_vi": expected_species, "plant_id": None},
                    "disease": {"code": "unsupported_crop", "name": "Unsupported crop", "name_vi": "Loài cây chưa được hỗ trợ", "canonical_class_id": None, "plant_id": None, "disease_id": None},
                    "symptoms": "Không có lớp mô hình phù hợp với loài cây này.",
                    "cause": "Loài cây chưa nằm trong phạm vi lớp đã huấn luyện.",
                    "prevention": "Chụp lại ảnh với một loài cây trong danh mục hỗ trợ.",
                    "recommendation": "Mô hình không hỗ trợ loài cây đã chọn; không đưa ra kết luận bệnh.",
                    "expected_species": expected_species, "model_top_species": None, "species_mismatch": False,
                    "health_assessment": {"status": "needs_review", "risk": "unassessed", "confidence": 0.0, "scope": "Chỉ đánh giá lớp cây có trong model registry."},
                    "status": "unsupported_crop", "prediction": None, "severity": "unassessed",
                    "explainability": {"available": False, "message": "Không có lớp model cho loài cây này."},
                    "message": "Loài cây này chưa nằm trong phạm vi hỗ trợ của model.",
                }

            try:
                # Một ảnh được đổi RGB, resize/chuẩn hóa rồi thêm chiều batch.
                # Batch ở đây có đúng 1 ảnh, dù model dùng cùng giao diện
                # tính toán như lúc train theo nhóm.
                rgb_image = image.convert("RGB")
                tensor = self._transform(rgb_image).unsqueeze(0)
                with torch.inference_mode():
                    # Model tạo một điểm cho mỗi bệnh/loài (logits).
                    # Softmax đổi điểm thành các giá trị cộng lại bằng 1 để
                    # xếp hạng dễ đọc; đây vẫn chỉ là mức độ model nghiêng về,
                    # không có nghĩa confidence 90% chắc chắn đúng 9/10 lần.
                    logits = self._model(tensor)
                    probabilities = torch.softmax(logits, dim=1)[0]
                if not torch.isfinite(probabilities).all():
                    raise RuntimeError("Model output contains NaN or infinite probabilities")
            except Exception:
                logger.exception("diagnosis_inference_failed request_id=%s stage=forward", request_id)
                raise
            global_index = int(probabilities.argmax())
            global_label = self._labels[global_index]
            global_plant, _ = self._split_label(global_label)
            crop_mismatch = False
            if expected_crop:
                # Nếu có chọn cây, top-3 hiển thị là ba bệnh điểm cao nhất
                # trong cây đó. crop_mismatch ghi lại nếu lớp cao nhất toàn cục
                # thuộc về một cây khác.
                crop_mismatch = self._normalize_crop(global_plant) != expected_crop
                ranked = sorted(crop_indices, key=lambda i: float(probabilities[i]), reverse=True)[:3]
                top_indices = torch.tensor(ranked, dtype=torch.long)
                top_values = probabilities[top_indices]
                index = ranked[0]
            else:
                # Nếu không chọn cây, xếp hạng mọi lớp và lấy ba lớp đầu.
                top_values, top_indices = torch.topk(probabilities, k=min(3, len(probabilities)))
                index = int(top_indices[0])
            label = self._labels[index] if index < len(self._labels) else f"class_{index}"
            confidence = float(probabilities[index])
            recommendation = "Follow the crop-specific treatment guidance and consult an agronomist for severe symptoms."
        else:
            # Nhánh an toàn khi gọi service trực tiếp mà model chưa sẵn sàng.
            # "healthy" ở đây chỉ là giá trị dự phòng để tạo cấu trúc nội bộ,
            # KHÔNG phải model đã xem ảnh và kết luận lá khỏe. API kiểm tra
            # require_model() trước nên không trả nhánh này như chẩn đoán thật.
            label = "healthy"
            confidence = 0.5
            recommendation = "No trained checkpoint is loaded. Run scripts/train.py before using this result."
            top_values, top_indices = [], []
        record = {"label": label, "confidence": confidence}
        self._predictions.append(record)
        plant_name, disease_name = self._split_label(label)
        disease_key = disease_name.lower()
        # Model vừa chọn tên lớp. Bảng này chỉ đổi một số tên bệnh thành câu
        # giải thích/khuyến nghị dễ đọc; những câu này không được model học
        # và không ảnh hưởng tới điểm dự đoán.
        disease_info = {
            "bacterial": {
                "name_vi": "Bệnh đốm vi khuẩn",
                "symptoms": "Vết ướt nâu/xám, có thể lan nhanh và làm lá héo.",
                "cause": "Vi khuẩn phát triển mạnh trong điều kiện ấm, ẩm và lá bị thương.",
                "treatment": "Cách ly lá/cây nghi bệnh, loại bỏ lá nặng, vệ sinh dụng cụ và tham khảo cán bộ chuyên môn về biện pháp khuyến cáo địa phương.",
                "prevention": "Tưới vào gốc, tránh tưới làm lá ướt, luân canh và chọn giống phù hợp.",
            },
            "blight": {
                "name_vi": "Bệnh cháy lá/đốm lá",
                "symptoms": "Vết nâu/sẫm màu lan trên lá, lá già có thể bị tổn thương trước.",
                "cause": "Thường liên quan nấm hoặc vi khuẩn và điều kiện lá ẩm kéo dài.",
                "treatment": "Loại bỏ lá bị bệnh nặng bằng dụng cụ sạch, giữ tán lá thông thoáng và theo dõi diễn tiến.",
                "prevention": "Giữ lá khô, tránh tưới lên lá và kiểm tra cây định kỳ.",
            },
            "mildew": {
                "name_vi": "Bệnh phấn/trắng phấn",
                "symptoms": "Vùng trắng hoặc bạc trên lá, sau đó lá có thể vàng và rụng.",
                "cause": "Nấm phát triển trong môi trường ẩm và thông thoáng kém.",
                "treatment": "Loại bỏ lá nặng bệnh, tăng thông thoáng và theo dõi; tham khảo chuyên gia trước khi dùng hóa chất.",
                "prevention": "Không tưới lên lá, tách gốc cây đủ khoảng cách và vệ sinh lá rụng.",
            },
            "rust": {
                "name_vi": "Bệnh gỉ sắt",
                "symptoms": "Đốm màu cam/vàng nâu trên mặt lá.",
                "cause": "Nấm gỉ phát triển khi lá ẩm kéo dài.",
                "treatment": "Loại bỏ lá bị nặng, tránh để lá ướt lâu và theo dõi lại sau vài ngày.",
                "prevention": "Tưới gốc, tăng thông thoáng và luân canh cây trồng.",
            },
            "mosaic": {
                "name_vi": "Bệnh khảm/đốm virus",
                "symptoms": "Mảng xanh-vàng xen kẽ, lá biến dạng hoặc còi cọc.",
                "cause": "Thường do virus và có thể lây qua côn trùng hoặc dụng cụ.",
                "treatment": "Cách ly cây nghi nhiễm, loại bỏ tàn dư và kiểm soát côn trùng mang bệnh.",
                "prevention": "Vệ sinh dụng cụ, dùng cây giống khỏe và kiểm soát tuyến trùng/rệp.",
            },
            "healthy": {
                "name_vi": "Lá khỏe mạnh",
                "symptoms": "Không phát hiện dấu hiệu tổn thương rõ ràng trên vùng lá đã phân tích.",
                "cause": "Không phát hiện lớp bệnh trong dự đoán của mô hình.",
                "treatment": "Tiếp tục chăm sóc bình thường và chụp lại nếu lá xuất hiện biểu hiện mới.",
                "prevention": "Duy trì tưới đúng, dinh dưỡng cân bằng, thông thoáng và vệ sinh lá rụng.",
            },
        }
        matched = next((info for key, info in disease_info.items() if key in disease_key), None)
        if matched is None:
            # Lớp chưa có mẫu diễn giải cụ thể sẽ nhận lời khuyên thận trọng chung.
            matched = {
                "name_vi": disease_name or "Chưa xác định",
                "symptoms": "Mô hình phát hiện một lớp bệnh trong tập dữ liệu huấn luyện.",
                "cause": "Nguyên nhân cụ thể cần xác nhận bởi người có chuyên môn.",
                "treatment": "Không tự dùng hóa chất; cách ly lá nghi bệnh và tham khảo cán bộ chuyên môn.",
                "prevention": "Theo dõi lá mới, giữ ẩm độ phù hợp và vệ sinh dụng cụ.",
            }
        supported_crops = {
            "Apple", "Bell Pepper", "Blueberry", "Cherry", "Corn", "Orange",
            "Grape", "Peach", "Potato", "Raspberry", "Soybean",
            "Squash", "Strawberry", "Tomato",
        }
        normalized_plant = plant_name.strip().lower()
        normalized_plant = {
            "pepper, bell": "bell pepper",
            "bell pepper": "bell pepper",
            "corn (maize)": "corn",
        }.get(normalized_plant, normalized_plant)
        # Quy tắc gắn trạng thái theo thứ tự:
        # 1. Cây không nằm trong danh sách hỗ trợ -> unsupported_crop.
        # 2. Model cho rằng ảnh là cây khác với cây đã chọn -> uncertain.
        # 3. Điểm cao nhất dưới threshold -> uncertain.
        # 4. Lớp là healthy -> healthy; còn lại -> diagnosed.
        if expected_species and self._normalize_crop(expected_species) not in {crop.lower() for crop in supported_crops}:
            status = "unsupported_crop"
        elif normalized_plant not in {crop.lower() for crop in supported_crops}:
            status = "unsupported_crop"
        elif expected_species and crop_mismatch:
            status = "uncertain"
        elif confidence < self._confidence_threshold:
            status = "uncertain"
        elif label == "healthy" or label.endswith("_healthy") or "healthy" in disease_name.lower():
            status = "healthy"
        else:
            status = "diagnosed"
        disease_code = "healthy" if status == "healthy" else label.lower().replace("___", "_").replace(" ", "_")
        if self._model is not None:
            # Mỗi lựa chọn top-3 gồm tên lớp, điểm và ID chuẩn để giao diện
            # có thể hiển thị các đáp án gần nhất và liên kết tới danh mục bệnh.
            top_predictions = [
                {
                    "class": self._labels[int(class_index)] if int(class_index) < len(self._labels) else f"class_{int(class_index)}",
                    "canonical_class_id": self._class_registry.get(self._labels[int(class_index)], {}).get("canonical_class_id"),
                    "plant_id": self._class_registry.get(self._labels[int(class_index)], {}).get("plant_id"),
                    "disease_id": self._class_registry.get(self._labels[int(class_index)], {}).get("disease_id"),
                    "confidence": round(float(value), 4),
                }
                for value, class_index in zip(top_values, top_indices)
            ]
        else:
            top_predictions = [{"class": label, "confidence": round(confidence, 4)}]
        # Heatmap chỉ là hình minh họa vùng ảnh có ảnh hưởng đến lớp đã chọn,
        # không phải bằng chứng y khoa. Nếu loài cây bị bất đồng thì bỏ qua
        # để tránh tô vùng theo một lớp có thể không thuộc cây trong ảnh.
        explainability = self.explain(image, index) if self._model is not None and not crop_mismatch else {
            "available": False,
            "message": "A model disagreement makes a crop-specific heatmap misleading." if self._model is not None else "A trained checkpoint is required for explainability.",
        }
        prediction = {
            "status": status,
            "confidence": round(confidence, 4),
            "top_predictions": top_predictions,
        } if status != "unsupported_crop" else None
        uncertain = status in {"uncertain", "unknown_disease"}
        display_plant = expected_species if expected_species and status != "unsupported_crop" else plant_name
        # Ghép các phần thành JSON trả cho frontend. Với uncertain, không gán
        # mã bệnh chuẩn vì model chưa đủ căn cứ để khẳng định một bệnh cụ thể.
        response = {
            "diagnosis": "uncertain" if uncertain else label,
            "canonical_class_id": self._class_registry.get(label, {}).get("canonical_class_id") if not uncertain and status != "unsupported_crop" else None,
            "plant_id": self._class_registry.get(label, {}).get("plant_id") if status != "unsupported_crop" else None,
            "disease_id": self._class_registry.get(label, {}).get("disease_id") if not uncertain and status != "unsupported_crop" else None,
            "registry_version": self._registry_version,
            "confidence": confidence,
            "model": {"name": self.model_status, "version": getattr(self, "_model_version", "1.0.0")},
            "recommendation": ("Retake a sharp, well-lit leaf photo. The model disagrees with the selected crop, so no disease conclusion is provided." if crop_mismatch else "Retake a sharp, well-lit leaf photo. Confidence is too low for a disease conclusion.") if uncertain else matched["treatment"],
            "plant": {"name": display_plant, "name_vi": display_plant, "plant_id": self._class_registry.get(label, {}).get("plant_id")},
            "disease": {
                "canonical_class_id": self._class_registry.get(label, {}).get("canonical_class_id") if not uncertain and status != "unsupported_crop" else None,
                "plant_id": self._class_registry.get(label, {}).get("plant_id") if status != "unsupported_crop" else None,
                "disease_id": self._class_registry.get(label, {}).get("disease_id") if not uncertain and status != "unsupported_crop" else None,
                "code": "uncertain" if uncertain else disease_code,
                "name": "Uncertain" if uncertain else disease_name,
                "name_vi": "Chưa xác định" if uncertain else matched["name_vi"],
            },
            "symptoms": "Cannot confirm disease symptoms from this image." if uncertain else matched["symptoms"],
            "cause": "Unknown; retake a clearer image or consult a plant specialist." if uncertain else matched["cause"],
            "prevention": "Monitor the plant and retake a clear leaf photo; do not apply disease-specific treatment yet." if uncertain else matched["prevention"],
            "expected_species": expected_species,
            "model_top_species": global_plant if self._model is not None else None,
            "species_mismatch": crop_mismatch if self._model is not None else False,
            "health_assessment": {
                "status": "healthy" if status == "healthy" else "disease_detected" if status == "diagnosed" else "needs_review",
                "risk": "none" if status == "healthy" else "unassessed",
                "confidence": round(confidence, 4),
                "scope": "Chỉ đánh giá vùng lá trên ảnh, không xác định sức khỏe rễ, dinh dưỡng đất hoặc cả cây.",
            },
            "status": status,
            "prediction": prediction,
            "severity": "none" if status == "healthy" else "unassessed",
            "explainability": explainability,
        }
        if status == "unsupported_crop":
            response["message"] = "Loại cây này chưa nằm trong phạm vi hỗ trợ của mô hình."
        elif status == "uncertain":
            response["message"] = (
                f"Bạn chọn {expected_species}, nhưng mô hình đang nghiêng về {global_plant}. "
                "Kết quả dưới đây chỉ là các lớp trong loài đã chọn; hãy kiểm tra lại loài và chụp ảnh lá rõ hơn."
                if crop_mismatch else "Mô hình chưa đủ tin cậy để đưa ra kết luận."
            )
        logger.info("diagnosis_predict_completed request_id=%s expected_species=%s model_top_species=%s species_mismatch=%s status=%s label=%s plant=%s disease=%s confidence=%.6f threshold=%.6f top_k=%s duration_ms=%.2f", request_id, expected_species or "none", global_plant if self._model is not None else "none", crop_mismatch if self._model is not None else False, status, label, display_plant, disease_name, confidence, self._confidence_threshold, top_predictions, (time.perf_counter() - started) * 1000)
        return response

    def require_model(self) -> None:
        """Đảm bảo model đang dùng đúng checkpoint đã nạp lúc khởi động.

        Kiểm tra file còn tồn tại và kích thước/thời điểm sửa chưa đổi. Nếu
        thay checkpoint giữa lúc backend đang chạy, yêu cầu khởi động lại để
        tránh dùng model trong bộ nhớ nhưng báo phiên bản file mới.
        """
        if self._model is None or self._transform is None:
            raise RuntimeError("A trained model checkpoint is not available. Deploy models/plant_health.pt before enabling diagnosis.")
        if self._checkpoint_path is None or self._checkpoint_signature is None:
            raise RuntimeError("The loaded model checkpoint has no verified file signature")
        try:
            checkpoint_stat = self._checkpoint_path.stat()
        except OSError as exc:
            raise RuntimeError("The loaded model checkpoint is no longer available; restart the backend after deployment") from exc
        if (checkpoint_stat.st_mtime_ns, checkpoint_stat.st_size) != self._checkpoint_signature:
            raise RuntimeError("The model checkpoint changed after startup; restart the backend to load the latest model")

    def explain(self, image: Image.Image, target: int) -> dict[str, Any]:
        """Tạo ảnh phủ màu giải thích vùng nào ảnh hưởng tới một lớp dự đoán.

        target là vị trí lớp model vừa chọn. Heatmap giúp nhìn vùng model chú ý,
        nhưng không chứng minh model đã hiểu đúng bệnh.
        """
        import torch

        if self._cam_layer_name:
            # Grad-CAM lấy bản đồ đặc trưng ở một tầng gần cuối mạng và xem
            # khi tăng/giảm đặc trưng đó thì điểm của lớp target thay đổi ra sao.
            # Vùng đóng góp nhiều được tô màu nóng rồi phủ lên ảnh gốc.
            layers = dict(self._model.named_modules())
            layer = layers.get(self._cam_layer_name)
            if layer is not None:
                activations: list[torch.Tensor] = []
                gradients: list[torch.Tensor] = []

                def capture(_module: Any, _inputs: Any, output: torch.Tensor) -> None:
                    activations.append(output)
                    output.register_hook(lambda gradient: gradients.append(gradient))

                handle = layer.register_forward_hook(capture)
                try:
                    tensor = self._transform(image).unsqueeze(0)
                    self._model.zero_grad(set_to_none=True)
                    logits = self._model(tensor)
                    logits[0, target].backward()
                finally:
                    handle.remove()
                if activations and gradients:
                    activation, gradient = activations[-1].detach(), gradients[-1].detach()
                    weights = gradient.mean(dim=(2, 3), keepdim=True)
                    cam = torch.relu((weights * activation).sum(dim=1, keepdim=True))
                    cam = torch.nn.functional.interpolate(cam, size=(self._input_size, self._input_size), mode="bilinear", align_corners=False)[0, 0]
                    cam -= cam.min()
                    maximum = float(cam.max())
                    if maximum:
                        cam /= maximum
                    heat = cam.cpu().numpy()
                    import numpy as np

                    red = np.clip(1.5 * heat - 0.25, 0, 1)
                    green = np.clip(1.25 - np.abs(2 * heat - 1.0) * 1.25, 0, 1)
                    blue = np.clip(1.0 - 1.5 * heat, 0, 1)
                    colors = np.stack([red, green, blue], axis=-1)
                    colors = (colors * 255).astype(np.uint8)
                    colors_image = Image.fromarray(colors).resize(image.size)
                    overlay = Image.blend(image.convert("RGB"), colors_image, 0.42)
                    buffer = io.BytesIO()
                    overlay.save(buffer, format="PNG")
                    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
                    return {"available": True, "method": "grad-cam", "heatmap": f"data:image/png;base64,{encoded}"}

        # Nếu không có tầng phù hợp cho Grad-CAM, tính gradient trực tiếp theo
        # pixel: pixel nào làm điểm target nhạy hơn sẽ sáng hơn trên heatmap.
        tensor = self._transform(image).unsqueeze(0).requires_grad_(True)
        self._model.zero_grad()
        logits = self._model(tensor)
        logits[0, target].backward()
        gradient = tensor.grad.detach().abs().amax(dim=1)[0]
        gradient -= gradient.min()
        maximum = float(gradient.max())
        if maximum:
            gradient /= maximum
        heat = (gradient.mul(255).byte().cpu().numpy())
        heat_image = Image.fromarray(heat).resize(image.size)
        overlay = Image.new("RGB", image.size, (255, 0, 0))
        overlay.putalpha(heat_image)
        blended = Image.blend(image.convert("RGBA"), overlay, 0.35)
        buffer = io.BytesIO()
        blended.save(buffer, format="PNG")
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
        return {"available": True, "method": "input-gradient", "heatmap": f"data:image/png;base64,{encoded}"}

    @staticmethod
    def _split_label(label: str) -> tuple[str, str]:
        """Tách tên kỹ thuật của lớp thành (tên cây, tên bệnh).

        Ví dụ "Tomato___Early_blight" trở thành ("Tomato", "Early blight")
        để dễ trình bày trong response.
        """
        if "___" in label:
            plant, disease = label.split("___", 1)
            crop = {
                "Pepper,_bell": "Bell pepper",
                "Corn_(maize)": "Corn",
                "Cherry_(including_sour)": "Cherry",
            }.get(plant.strip(), plant.strip().replace("_", " "))
            disease_name = " ".join(disease.replace("_", " ").split()).strip()
            return crop, disease_name or "Leaf condition"
        normalized = label.strip().replace("_", " ")
        prefixes = [
            ("Tomato", "Tomato"),
            ("Bell pepper", "Bell pepper"),
            ("Potato", "Potato"),
            ("Corn", "Corn"),
            ("Grape", "Grape"),
            ("Apple", "Apple"),
            ("Peach", "Peach"),
            ("Strawberry", "Strawberry"),
            ("Raspberry", "Raspberry"),
            ("Soybean", "Soybean"),
            ("Squash", "Squash"),
            ("Blueberry", "Blueberry"),
            ("Cherry", "Cherry"),
        ]
        for prefix, plant_name in prefixes:
            if normalized.lower().startswith(prefix.lower()):
                disease = normalized[len(prefix):].strip(" _")
                if not disease:
                    disease = "Leaf condition"
                return plant_name, disease or "Leaf condition"
        if "_" in label:
            plant, disease = label.split("_", 1)
            return plant.title(), disease.replace("_", " ").title()
        return "Unknown", label.replace("_", " ").title()

    def analytics(self) -> dict[str, Any]:
        # Đếm những lần predict service này đã xử lý kể từ khi backend bật.
        # Dữ liệu chỉ nằm trong RAM: restart sẽ xóa; đây không phải lịch sử
        # bền vững trong database và cũng không phải metric train/test.
        total = len(self._predictions)
        distribution = Counter(item["label"] for item in self._predictions)
        average = (
            sum(item["confidence"] for item in self._predictions) / total
            if total
            else 0.0
        )
        return {
            "total_predictions": total,
            "average_confidence": round(average, 4),
            "class_distribution": dict(distribution),
        }
