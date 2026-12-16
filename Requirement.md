https://github.com/pkparthk/Plant-Disease-Detection.git
https://github.com/zawrabh/Plant-Disease-Detection.git
https://github.com/manthan89-py/Plant-Disease-Detection.git
https://github.com/pratikkayal/PlantDoc-Dataset.git
https://github.com/spMohanty/PlantVillage-Dataset.git

Hiểu rồi. Lần này phải đặc tả theo đúng mục tiêu bạn đang xây dựng, không được đánh đồng Test Set trong quá trình đánh giá mô hình với việc người dùng đăng nhập website rồi tự upload một ảnh mới để kiểm tra AI.

Bạn muốn xây dựng một hệ thống mà:
1. Lấy PlantVillage làm dataset nền tảng để huấn luyện.
2. Lấy PlantDoc để bổ sung những loại cây hoặc bệnh mà PlantVillage chưa có, đồng thời bổ sung ảnh thực tế cho những lớp đã có.
3. Hai dataset phải được chuẩn hóa tên cây, tên bệnh và nhãn trước khi đưa vào mô hình.
4. Model phải có Train, Validation, Offline Test và báo cáo Evaluation rõ ràng.
5. Khi deploy, người dùng đăng nhập và upload ảnh hoàn toàn mới, chưa từng xuất hiện trong dữ liệu huấn luyện, để kiểm tra khả năng nhận diện thực tế.
6. Frontend, Backend, Database, AI Model và toàn bộ API phải thống nhất, không có chức năng chỉ là giao diện giả.

2. CHIẾN LƯỢC DATASET – QUY ĐỊNH BẮT BUỘC
2.1. PlantVillage là dataset nền tảng
Dataset chính
Sử dụng:

PlantVillage-Dataset

PlantVillage công bố 54.306 ảnh, 14 loại cây và 26 bệnh. Cấu hình RGB (color) được ưu tiên vì phù hợp với hình ảnh màu mà người dùng chụp bằng điện thoại. Nguồn Hugging Face có official split 43.596 ảnh train và 10.709 ảnh test, có giữ nhóm ảnh theo cùng lá để tránh data leakage. 

GitHub+1

Dataset này được dùng để:
- Huấn luyện mô hình baseline.
- Xác định bộ class nền tảng.
- Validation.
- Đánh giá nội bộ trên ảnh chưa từng dùng khi train.
Bắt buộc: Không được lấy thư mục color, grayscale, segmented rồi gộp tất cả thành một dataset. Chúng có thể là các biến thể của cùng ảnh.
2.2. PlantDoc là dataset bổ sung
Dataset bổ sung
Sử dụng:

PlantDoc-Dataset

PlantDoc có hai thư mục nguồn train/ và test/. Bài báo gốc công bố 2.598 ảnh thuộc 13 loài cây và tối đa 17 nhóm bệnh. Các bản đóng gói classification có thể có 28 nhãn thư mục, gồm cả lớp lá khỏe mạnh. 

GitHub+1

PlantDoc được phép sử dụng với ba mục đích:
1. Bổ sung ảnh thực tế cho những class đã tồn tại trong PlantVillage.
2. Bổ sung một class bệnh mới nếu đã xác minh bệnh đó thực sự khác với các class của PlantVillage.
3. Tạo một tập kiểm thử riêng để đánh giá khả năng nhận diện ảnh có nền và điều kiện chụp tự nhiên.
Một điểm quan trọng tôi đã kiểm tra: 13 loài cây được liệt kê trong PlantDoc gồm Apple, Bell Pepper, Blueberry, Cherry, Corn, Grape, Peach, Potato, Raspberry, Soybean, Squash, Strawberry và Tomato. Những loài này đều có trong danh mục 14 cây của PlantVillage. Vì vậy, với đúng hai dataset hiện tại, PlantDoc không thực sự bổ sung một loài cây mới mà chủ yếu bổ sung ảnh thực địa và một số nhãn cần kiểm tra tính tương đương. 


2.3. Quy tắc sử dụng PlantDoc
AI phải thực hiện quy tắc sau:
Trường hợp	Xử lý
PlantDoc có cùng cây và cùng bệnh trong PlantVillage	Chuẩn hóa nhãn rồi có thể bổ sung ảnh vào Train
PlantDoc có ảnh thực địa của một class đã có	Dùng bổ sung để tăng khả năng tổng quát hóa
PlantDoc có bệnh mới thật sự	Tạo canonical class mới sau khi xác minh
PlantDoc có nhãn không rõ nghĩa	Đưa vào ambiguous, không tự động train
PlantDoc có class quá ít ảnh	Chưa đưa vào model production nếu không đủ dữ liệu
PlantDoc Test	Giữ riêng, không đưa vào Train

Ví dụ đáng lưu ý: Tomato two spotted spider mites leaf trong bản classification PlantDoc được kiểm kê có chỉ 2 ảnh train và không có ảnh test. Trong khi đó, PlantVillage đã có class Tomato Spider Mites. Không được coi đây là một class mới đủ dữ liệu để huấn luyện độc lập. 


2.4. Bắt buộc chuẩn hóa tên cây và bệnh
AI không được lấy tên folder làm nhãn cuối cùng rồi train trực tiếp.

Ví dụ:
Tên gốc PlantVillage	Tên gốc PlantDoc	Canonical ID
Tomato___Early_blight	Tomato Early blight leaf	tomato__early_blight
Tomato___Late_blight	Tomato leaf late blight	tomato__late_blight
Tomato___Bacterial_spot	Tomato leaf bacterial spot	tomato__bacterial_spot
Tomato___Leaf_Mold	Tomato mold leaf	tomato__leaf_mold
Tomato___Septoria_leaf_spot	Tomato Septoria leaf spot	tomato__septoria_leaf_spot
Tomato___Tomato_mosaic_virus	Tomato leaf mosaic virus	tomato__tomato_mosaic_virus
Potato___Early_blight	Potato leaf early blight	potato__early_blight
Potato___Late_blight	Potato leaf late blight	potato__late_blight
Grape___Black_rot	grape leaf black rot	grape__black_rot
Corn_(maize)___Common_rust_	Corn rust leaf	corn__common_rust
Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot	Corn Gray leaf spot	corn__gray_leaf_spot

Hệ thống phải có bảng label_mapping.csv, ghi rõ nhãn nguồn, nhãn chuẩn, trạng thái xác minh và người duyệt.

3. CẤU TRÚC FOLDER DATASET CHÍNH THỨC

3.1. Folder nào làm gì trong repository hiện tại

| Folder/file | Tác dụng | Được dùng để train? |
|---|---|---|
| `data/plantvillage/raw/color/` | Ảnh nguồn PlantVillage màu | Có, thông qua manifest đã chia |
| `data/plantdoc/train/` | Ảnh train gốc PlantDoc | Chỉ ảnh có mapping `exact`/`verified`, đủ nhóm độc lập và không trùng |
| `data/plantdoc/test/` | Ảnh test gốc PlantDoc | Không; chỉ offline cross-domain evaluation |
| `data/prepared/plantvillage/manifest.csv` | Manifest baseline PlantVillage với `train`, `validation`, `test` | Chỉ rows `train` |
| `data/prepared/domain_adaptation/manifest.csv` | Manifest hiện tại gồm PlantVillage + PlantDoc đã map | Chỉ rows `train`; trainer tự bỏ `test` |
| `data/dataset_audit/` | Audit ảnh lỗi, hash, trùng lặp, mapping, split | Không; đầu vào để tạo manifest |
| `data/manifests/` | Các CSV xuất cho inventory, nhóm split và checksum | Không phải folder ảnh train |
| `data/processed/experiment_v1/` | Bản sao CSV manifest để tiện tham khảo theo split | Không phải input mặc định của trainer |
| `data/registry/` | Danh mục class/cây/bệnh và index chuẩn dùng chung | Không chứa ảnh |
| `data/field_test_locked/` | Khung cho ảnh thực địa mới đã được chuyên gia gán nhãn | Không; giữ riêng để đánh giá cuối |

`data/processed` hiện là các bản sao manifest, không phải các thư mục ảnh
train/validation/test như mô tả cũ. Manifest là CSV chứa đường dẫn, nhãn,
group và split; ảnh vẫn nằm ở các folder dataset nguồn. Khi sửa mapping,
`label_mapping.yaml` là nguồn chuẩn; không sửa riêng JSON/CSV sinh ra.

Web upload không nằm trong folder dataset: ảnh lưu ở private Supabase Storage,
lịch sử ở PostgreSQL. Ảnh upload không tự động trở thành train hay accuracy
test. Muốn tính accuracy trên ảnh thực địa phải có nhãn độc lập trong
`data/field_test_locked/`.

3.2. Mapping và model sau lần train gần nhất

- PlantVillage Color có 38 canonical classes.
- PlantDoc có 29 source labels: 28 nhãn thư mục đã được map `exact`/`verified`
  sang canonical classes; root label `unclassified` vẫn `unmapped` vì không có
  tên cây/bệnh đáng tin cậy. Không có PlantDoc mapping nào mang trạng thái
  `ambiguous` hoặc `uncertain`. Các nhãn chỉ ghi tên cây đã được xác nhận là
  healthy; các alias bệnh được xác nhận theo `LABEL_MAPPING.md`.
- `label_mapping.yaml` là nguồn mapping chuẩn. JSON/CSV trong `ml/configs/` và
  các thư mục audit/registry/manifests là output được sinh lại, không chỉnh tay.
- Sau clean reset, các output bắt buộc đã được rebuild và model
  `1.0.0+f2d91fc9e338` đã train thành công. Checkpoint chọn epoch 7 với
  PlantDoc validation Macro-F1 `0.6405`; epoch 8 giảm còn `0.6064`.
- Offline PlantVillage test: accuracy `0.9948`, macro-F1 `0.9926`.
  PlantDoc test: accuracy `0.6800`, macro-F1 `0.6647` trên 225 ảnh, 27 lớp
  represented, sau khi loại 11 ảnh duplicate chính xác. PlantDoc confidence
  threshold `0.8517` vẫn từ PlantVillage validation, khiến 61.3% ảnh PlantDoc
  test mapped bị trả về uncertain. Các test đã được xem trước đây, nên các số
  này chỉ exploratory, không phải đánh giá blind mới.
- Dữ liệu source vẫn nằm trong `data/plantvillage/raw/color/`,
  `data/plantdoc/train/` và `data/plantdoc/test/`.
- Backend và bộ test API cũng cần registry được sinh lại; hãy chạy xong các lệnh
  rebuild trước khi khởi động backend hoặc chạy toàn bộ pytest.
- PlantDoc test luôn tách khỏi train/validation. Ảnh test đã được xem trong
  những lần chạy trước, nên điểm số tương lai trên tập này chỉ mang tính
  exploratory, không phải đánh giá blind mới.

3.3. Lệnh rebuild input bắt buộc và train model

Chạy PowerShell từ thư mục gốc repository sau khi cài dependencies vào
`.venv`. Các lệnh bắt buộc audit source, tạo manifest và registry cần cho
`train.py`, rồi kiểm tra leakage. Chế độ `--registry-only` không tạo các bản
sao tùy chọn dưới `data/manifests/`, `data/processed/` và
`data/field_test_locked/`:

```powershell
$python = ".\.venv\Scripts\python.exe"
& $python scripts\audit_datasets.py
& $python scripts\audit_perceptual_hashes.py
& $python scripts\prepare_training_data.py
& $python scripts\build_dataset_manifest.py
& $python scripts\export_project_manifests.py --registry-only
& $python scripts\prepare_domain_adaptation_data.py
& $python scripts\validate_training_manifest.py --manifest data\prepared\domain_adaptation\manifest.csv
```

Chỉ khi sửa `label_mapping.yaml`, chạy thêm
`& $python scripts\build_dataset_artifacts.py` để xác nhận coverage folder và
làm mới JSON/report mapping được sinh ra. Đây không phải input trực tiếp của
training; canonical registry được tạo bởi exporter phía trên.

Chỉ tiếp tục nếu validation báo `PASS`, không có path/group overlap và
`official_test_used_for_training_or_validation: false`. Sau đó train và đánh
giá:

```powershell
& $python scripts\train.py `
  --manifest data\prepared\domain_adaptation\manifest.csv `
  --output models\plant_health.pt `
  --epochs 8 --freeze-epochs 2 --batch-size 32 --image-size 224 `
  --architecture efficientnet_b0 --class-weighting sqrt_inverse `
  --selection-metric validation_plantdoc_macro_f1
& $python scripts\evaluate.py --manifest data\prepared\plantvillage\manifest.csv --split test --checkpoint models\plant_health.pt
& $python scripts\evaluate_plantdoc.py --checkpoint models\plant_health.pt
```

Không thêm `--max-per-class` vào lệnh train chính thức; đó chỉ là tùy chọn
smoke test. Không dùng PlantVillage test hoặc PlantDoc test để chọn checkpoint
hay chỉnh threshold. Registry-only exporter tạo `data/registry/` và `models/`
với class-index JSON cần thiết. Full exporter mặc định có thể tạo thêm các bản
sao manifest và template field-test, nhưng không cần cho training. Model mới
chỉ sẵn sàng cho API sau khi train thành công.

4. TRAIN – VALIDATION – OFFLINE TEST – WEB UPLOAD

Đây là bốn luồng khác nhau, không được nhập làm một:

1. **Train/validation:** `scripts/train.py` nhận
   `data/prepared/domain_adaptation/manifest.csv`; train cập nhật trọng số,
   validation chọn checkpoint và hiệu chỉnh ngưỡng. PlantDoc chỉ dùng các ảnh
   train đã map; validation tách group và vẫn ghi rõ nguồn.
2. **PlantVillage offline test:** 10.709 official held-out images, chỉ dùng
   `scripts/evaluate.py`; không được train hay chọn checkpoint bằng kết quả.
3. **PlantDoc offline test:** PlantDoc `test/`, chỉ dùng
   `scripts/evaluate_plantdoc.py`; mapping không chắc chắn được thống kê unknown,
   không chấm closed-set. Các test này đã được xem nên kết quả hiện tại chỉ là
   exploratory, không còn blind.
4. **Web upload inference:** người dùng đăng nhập, upload ảnh mới, API gọi model
   và lưu ảnh riêng tư. Đây là thử nghiệm chức năng/inference, không phải phép
   đo accuracy nếu chưa có nhãn thật.

Để có đánh giá thực địa độc lập, cần bổ sung ảnh mới và nhãn chuyên gia vào
`data/field_test_locked/`, không dùng để train hoặc tune. Không tự động đưa ảnh
người dùng vào dataset.

5. DATA MAPPING – ĐẢM BẢO MODEL KHÔNG NHẦM CÂY VÀ BỆNH
Đây là một yêu cầu bắt buộc của toàn bộ hệ thống.

Không được để mỗi module tự định nghĩa tên cây và tên bệnh theo cách riêng.

Tạo một Canonical Class Registry dùng chung giữa:
- Dataset.
- Training.
- Model artifact.
- AI Backend.
- PostgreSQL.
- Frontend.
Ví dụ:

canonical_classes.csv
class_id	plant_id	disease_id	is_healthy
tomato__early_blight	tomato	early_blight	false
tomato__late_blight	tomato	late_blight	false
tomato__healthy	tomato	healthy	true
potato__early_blight	potato	early_blight	false
potato__late_blight	potato	late_blight	false
potato__healthy	potato	healthy	true

Mỗi class phải có:
class_id
plant_id
disease_id
display_name_vi
display_name_en
is_healthy
supported
source_datasets
mapping_status


5.1. Cơ chế mapping
label_mapping.csv phải có:
dataset
original_label
canonical_class_id
mapping_status
verification_note
verified_by


Trạng thái:
- exact: Tên/ý nghĩa trùng khớp.
- verified: Đã xác minh tương đương.
- ambiguous: Chưa đủ căn cứ.
- unmapped: Chưa có class tương ứng.
- insufficient_data: Có thể xác định nhãn nhưng không đủ dữ liệu huấn luyện, đánh giá.
Không cho ambiguous, unmapped hoặc insufficient_data tự động tham gia supervised training.
5.2. Model không được hardcode 38 hoặc 39 class
PlantVillage có 38 class trong cấu hình chuẩn. Repository manthan89-py mô tả model 39 categories, vì vậy phải kiểm tra class mapping trước khi tái sử dụng. 

Model cần đọc class mapping từ metadata của checkpoint.

Ví dụ:
{
  "model_name": "efficientnet_b0",
  "version": "1.0.0",
  "registry_version": "1.0",
  "num_classes": 38,
  "class_mapping": {
    "0": "apple__apple_scab",
    "1": "apple__black_rot",
    "2": "apple__cedar_apple_rust",
    "3": "apple__healthy"
  }
}


Số lớp trong ví dụ là của mô hình baseline PlantVillage. Mô hình mở rộng phải sử dụng danh sách class thực tế của lần train tương ứng.

Điều kiện nghiệm thu: Số output của model phải bằng chính xác số class trong registry; class index phải ánh xạ chính xác sang cùng một class_id mà Backend và Frontend sử dụng.

Các chức năng bắt buộc:

Dataset Management
- Tải và kiểm kê dataset.
- Phân tích số ảnh theo class.
- Phát hiện ảnh lỗi.
- Phát hiện ảnh trùng.
- Chuẩn hóa nhãn.
- Kiểm tra label mapping.
- Tạo manifest.
- Chia dữ liệu theo nhóm ảnh.
- Lưu báo cáo nguồn dữ liệu.
Training
- CNN baseline.
- EfficientNet-B0 Transfer Learning.
- Training loop.
- Early stopping.
- Checkpoint.
- Learning rate scheduling.
- Theo dõi train/validation loss và metrics.
- Lưu cấu hình từng experiment.
Evaluation
- Accuracy.
- Precision.
- Recall.
- F1-score.
- Macro-F1.
- Weighted-F1.
- Top-3 Accuracy.
- Per-class metrics.
- Confusion Matrix.
- Calibration.
- Inference latency.
- Cross-domain evaluation.
- OOD evaluation.
- Model comparison.
Không được điền sẵn các kết quả AI vào report. Tất cả số liệu phải sinh ra từ quá trình chạy thực nghiệm.

Các chức năng bắt buộc
Module	Chức năng
Authentication	Đăng ký, đăng nhập, đăng xuất
Authorization	USER, ADMIN
Model Loader	Load model đã phê duyệt
Image Validation	Kiểm tra file và chất lượng ảnh
AI Prediction	Phân loại cây và bệnh
OOD Detection	Phát hiện ảnh ngoài phạm vi
Class Mapping	Ánh xạ canonical class
Grad-CAM	Giải thích vùng ảnh ảnh hưởng đến dự đoán
Plant Management	Quản lý cây cá nhân
Diagnosis	Lưu kết quả phân tích
History	Truy vấn lịch sử
Disease Library	Thông tin bệnh
Analytics	Thống kê và theo dõi
Storage	Lưu ảnh riêng tư
Admin	Quản lý model và dữ liệu

7. FRONTEND – PHẢI KHỚP 100% VỚI BACKEND
Frontend không được tự đặt danh sách class, trạng thái kết quả hay dữ liệu bệnh.

Các danh mục phải lấy từ Backend dựa trên model đang được triển khai.

7.2. Những trang phải có
Trang	Chức năng
Home	Giới thiệu
Register/Login	Tài khoản
Dashboard	Tổng quan
AI Detection	Upload ảnh mới
Diagnosis Result	Kết quả AI
My Plants	Quản lý cây
Plant Detail	Chi tiết cây
History	Lịch sử nhận diện
Health Analytics	Phân tích tình trạng
Disease Library	Tra cứu bệnh
Care Schedule	Lịch chăm sóc
Profile	Hồ sơ
Admin Dashboard	Quản trị
Dataset Evaluation	Báo cáo mô hình

Điểm đặc biệt: Trang AI Detection phải nhận được ảnh mới, chưa có trong dataset huấn luyện và gửi thẳng đến Backend.

Người dùng không cần biết class index hay folder dataset nằm ở đâu.
7.3. Chức năng upload và nhận diện
Frontend cần có:
- Upload ảnh từ máy tính.
- Chụp ảnh bằng camera điện thoại.
- Xem trước.
- Xóa ảnh.
- Thay ảnh.
- Chọn loại cây dự kiến nếu người dùng biết.
- Chọn cây đang theo dõi.
- Nhập ghi chú.
- Gửi ảnh đến API.
- Hiển thị trạng thái xử lý.
- Hiển thị kết quả và mức độ tin cậy.
- Hiển thị Top 3.
- Hiển thị Grad-CAM nếu có.
- Lưu kết quả vào cây.
- Xem lại lịch sử.
Trạng thái trả về từ Backend phải được dùng thống nhất:
diagnosed
healthy
uncertain
unsupported_crop
unknown_disease
poor_image_quality
invalid_image


Frontend không được chỉ xử lý hai trạng thái bệnh và khỏe mạnh. Phải xử lý cả trường hợp ảnh không hỗ trợ và model không đủ tin cậy.

8. API CONTRACT – PHẦN KHÔNG ĐƯỢC PHÉP SAI LỆCH
Đây là bảng giao tiếp chính thức giữa Frontend và Backend.
Method	API	Chức năng
POST	/api/v1/auth/register	Đăng ký
POST	/api/v1/auth/login	Đăng nhập
POST	/api/v1/auth/logout	Đăng xuất
GET	/api/v1/auth/me	Tài khoản hiện tại
GET	/api/v1/catalog/plants	Danh mục cây
GET	/api/v1/catalog/classes	Danh sách class model hỗ trợ
POST	/api/v1/diagnoses	Upload ảnh và dự đoán
GET	/api/v1/diagnoses	Lịch sử
GET	/api/v1/diagnoses/{id}	Chi tiết
GET	/api/v1/diagnoses/{id}/explanation	Grad-CAM
POST	/api/v1/diagnoses/{id}/feedback	Phản hồi
GET	/api/v1/my-plants	Cây cá nhân
POST	/api/v1/my-plants	Thêm cây
PUT	/api/v1/my-plants/{id}	Cập nhật cây
DELETE	/api/v1/my-plants/{id}	Xóa cây
GET	/api/v1/diseases	Danh sách bệnh
GET	/api/v1/diseases/{id}	Chi tiết bệnh
GET	/api/v1/analytics/dashboard	Thống kê
GET	/api/v1/analytics/plant/{id}	Phân tích cây
GET	/api/v1/admin/models	Quản lý model
GET	/api/v1/admin/evaluations	Báo cáo evaluation

API cụ thể phải được xác minh và đồng bộ trong file OpenAPI. Không để AI tạo một endpoint ở Frontend nhưng Backend không có.
8.1. Response chuẩn của chức năng dự đoán
Ví dụ:
{
  "diagnosis_id": 1001,
  "status": "diagnosed",

  "predicted_class": {
    "class_id": "tomato__early_blight",
    "plant_id": "tomato",
    "disease_id": "early_blight",
    "plant_name_vi": "Cà chua",
    "disease_name_vi": "Bệnh đốm vòng sớm"
  },

  "prediction": {
    "confidence": 0.94,
    "top_k": [
      {
        "class_id": "tomato__early_blight",
        "confidence": 0.94
      },
      {
        "class_id": "tomato__late_blight",
        "confidence": 0.04
      },
      {
        "class_id": "tomato__healthy",
        "confidence": 0.02
      }
    ]
  },

  "model": {
    "name": "efficientnet_b0",
    "version": "1.0.0",
    "registry_version": "1.0"
  },

  "created_at": "2026-11-30T08:00:00Z"
}


Đây là JSON mẫu. Kết quả thật phải do model trả về.

Frontend phải sử dụng class_id để lấy dữ liệu tương ứng từ API hoặc thông tin đã được Backend trả về. Không tự suy ra tên cây bằng cách cắt chuỗi tên bệnh.

9. TIÊU CHÍ EVALUATION – BẮT BUỘC PHẢI CÓ
AI không được chỉ báo cáo Accuracy.

Mỗi experiment phải xuất đầy đủ các chỉ số:
Metric	Yêu cầu
Accuracy	Có
Macro Precision	Có
Macro Recall	Có
Macro-F1	Có
Weighted Precision	Có
Weighted Recall	Có
Weighted-F1	Có
Per-class Precision	Có
Per-class Recall	Có
Per-class F1	Có
Top-3 Accuracy	Có
Confusion Matrix	Có
Train/Validation Loss	Có
Train/Validation Accuracy	Có
Inference Time	Có
Model Size	Có
ECE / Calibration	Có
Brier Score	Nên có
OOD AUROC	Có nếu triển khai OOD
OOD FPR95	Có nếu triển khai OOD
95% Confidence Interval	Nên có

Quy định lựa chọn model
- Không chọn model chỉ dựa trên Train Accuracy.
- Ưu tiên Validation Macro-F1 và các tiêu chí được định trước.
- Có kiểm tra overfitting.
- Có so sánh CNN và EfficientNet-B0.
- Có so sánh PlantVillage-only với PlantVillage + PlantDoc.
- Có đánh giá riêng theo từng nguồn.
- Có báo cáo lớp nào nhận diện kém.
- Có thử nghiệm upload ảnh thực tế.
- Không sử dụng Test để tuning lại model.
Mức mục tiêu nội bộ đề xuất
Đây là mục tiêu để nhóm kiểm soát chất lượng, không phải chuẩn bắt buộc của mọi mô hình bệnh cây:
Tiêu chí	Mục tiêu ban đầu
PlantVillage Accuracy	≥95%
PlantVillage Macro-F1	≥0.93
PlantDoc Cross-domain Macro-F1	Phải báo cáo và phân tích riêng
OOD AUROC	Mục tiêu ≥0.85
Inference latency	Báo cáo trên cấu hình máy xác định

Không được chỉnh sửa test set hoặc loại bỏ các class khó nhận diện chỉ để đạt những con số này.

Đặc biệt, kết quả cross-domain phải cho thấy model có cải thiện khi bổ sung PlantDoc Train hay không. Không được mặc định bổ sung dataset sẽ làm Accuracy tăng.

10. DATABASE – ĐẢM BẢO DỮ LIỆU FRONTEND VÀ BACKEND NHẤT QUÁN
Các bảng quan trọng:
Bảng	Nội dung
users	Tài khoản
roles	Quyền
plants	Danh mục cây
diseases	Danh mục bệnh
canonical_classes	Danh mục class chuẩn
model_class_mappings	Quan hệ class với từng model
user_plants	Cây cá nhân
diagnoses	Lịch sử chẩn đoán
diagnosis_predictions	Top-K predictions
diagnosis_images	Ảnh gốc và ảnh giải thích
diagnosis_feedback	Phản hồi
care_logs	Nhật ký chăm sóc
reminders	Nhắc nhở
model_versions	Phiên bản AI
model_evaluations	Chỉ số đánh giá
audit_logs	Nhật ký hệ thống

Điều bắt buộc:
- Mỗi chẩn đoán có user_id.
- Mỗi ảnh có storage_key và quyền sở hữu.
- Mỗi kết quả có model_version.
- Mỗi class prediction có class_id tồn tại trong registry của model đó.
- Mỗi cây cá nhân liên kết với tài khoản.
- Mỗi lần query phải kiểm tra quyền.
- Admin có quyền quản lý toàn hệ thống theo phân quyền riêng.

11. CÁC ĐIỀU KIỆN NGHIỆM THU AI CODING AGENT PHẢI TỰ KIỂM TRA
Đây là checklist quan trọng nhất. Không được tuyên bố hoàn thành dự án chỉ vì đã tạo đủ file và giao diện.
Project acceptance checklist
0/31



[ ] 
Dataset
PlantVillage Color được tải và kiểm kê.

[ ] 
Dataset
PlantDoc train và test được kiểm kê riêng.

[ ] 
Dataset
Có thống kê số lượng ảnh và class thực tế.

[ ] 
Dataset
Có phát hiện ảnh trùng giữa hai nguồn.

[ ] 
Mapping
Có canonical class registry.

[ ] 
Mapping
Mọi class dùng trong Train đều có mapping đã xác minh.

[ ] 
Mapping
Nhãn mơ hồ không bị tự động gộp.

[ ] 
Mapping
Model class mapping khớp số output của model.

[ ] 
Train
Model A được train bằng PlantVillage.

[ ] 
Train
Model B có thể dùng PlantVillage và PlantDoc train đã duyệt.

[ ] 
Train
Không đưa PlantVillage test hoặc PlantDoc test vào Train.

[ ] 
Validation
Có validation tách riêng theo nhóm ảnh.

[ ] 
Evaluation
Có Accuracy, Precision, Recall và F1-score.

[ ] 
Evaluation
Có Macro-F1, Weighted-F1 và từng class.

[ ] 
Evaluation
Có confusion matrix và learning curves.

[ ] 
Evaluation
Có so sánh PlantVillage-only với model bổ sung PlantDoc.

[ ] 
Evaluation
Có báo cáo PlantDoc cross-domain riêng.

[ ] 
Model
Có checkpoint, class mapping, preprocessing và version.

[ ] 
Inference
Backend load được model đã phê duyệt.

[ ] 
Inference
Có thể upload ảnh hoàn toàn mới từ web.

[ ] 
Inference
Ảnh web upload không tự động đưa vào Train.

[ ] 
Inference
Có xử lý unsupported, uncertain và invalid image.

[ ] 
Backend
API request và response có schema thống nhất.

[ ] 
Backend
Có authentication và phân quyền.

[ ] 
Backend
Có lưu ảnh và lịch sử chẩn đoán.

[ ] 
Frontend
TypeScript types khớp OpenAPI.

[ ] 
Frontend
Có upload ảnh, kết quả và history hoạt động.

[ ] 
Frontend
Không hardcode danh sách class hoặc prediction.

[ ] 
Integration
Frontend gọi API Backend thật.

[ ] 
Integration
Có kiểm thử upload từ laptop và điện thoại.

[ ] 
Deployment
Có cấu hình cloud storage, PostgreSQL và model artifact.

Reset checklist
Mỗi mục phải có bằng chứng: manifest, log training, file metrics, API test hoặc ảnh chụp chức năng hoạt động.

12. MASTER PROMPT CUỐI CÙNG – YÊU CẦU AI KIỂM TRA VÀ XÂY DỰNG ĐÚNG DỰ ÁN
Đây là phần quan trọng nhất để đưa cho AI lập trình. Prompt này tập trung vào logic dữ liệu và tính đồng nhất của toàn bộ hệ thống, thay vì yêu cầu AI tạo giao diện trước.
MASTER ENGINEERING SPECIFICATION
Bản yêu cầu chính thức

Copy prompt này làm chỉ dẫn gốc cho toàn bộ dự án Smart Plant Care AI.
 Copy Master Engineering Prompt

13. Những điều cần lưu ý với ba repository code tham khảo
Ba repository bạn gửi không được phép quyết định class taxonomy của hệ thống.
- pkparthk: tham khảo kiến trúc React + FastAPI và cách xây dựng ứng dụng upload ảnh. README liệt kê thêm Mango, Citrus, Rice nên cần kiểm tra nguồn dữ liệu của các class mở rộng. 
  
- manthan89-py: tham khảo PyTorch CNN, nhưng README ghi 39 categories trong khi PlantVillage chuẩn có 38 class. Phải audit mapping nếu sử dụng lại code hoặc weights. 
  
  GitHub+1
- zawrabh: tham khảo Streamlit và TensorFlow/Keras inference; không nên dùng nó làm kiến trúc Frontend chính khi hệ thống đã chọn React + FastAPI. 
  

14. THỨ TỰ TRIỂN KHAI CUỐI CÙNG
Tôi chốt thứ tự làm việc như sau:
Project development gates
1. Dataset Audit
   
   Kiểm kê hai dataset, ảnh lỗi, ảnh trùng, tên class và mapping. Chưa train.
2. Dataset Preparation
   
   Tạo registry, manifest, Train, Validation, Internal Test và External Test. Kiểm tra leakage.
3. Model Training
   
   Chạy PlantVillage baseline, tiếp theo là mô hình được bổ sung PlantDoc.
4. Model Evaluation
   
   Đánh giá đủ metrics, phân tích nhầm lẫn và so sánh cross-domain.
5. AI Backend
   
   Load model thật, nhận ảnh mới qua API, xử lý OOD, confidence và lưu kết quả.
6. Application Backend
   
   Hoàn thành PostgreSQL, Authentication, quản lý cây, lịch sử và các API nghiệp vụ.
7. Frontend
   
   React tích hợp API thật, xử lý upload, kết quả, dashboard, lịch sử và Admin.
8. Integration & Deployment
   
   Kiểm thử laptop, mobile, phân quyền người dùng, cloud storage và production.

Kết luận quan trọng: Tôi muốn AI coding agent phải chứng minh được ba điều trước khi xem dự án hoàn thành:
1. Model đã thực sự học từ PlantVillage và có thể bổ sung dữ liệu PlantDoc đã xác minh, với báo cáo Train, Validation, Test và Evaluation đầy đủ.
2. Model đã triển khai có thể nhận một ảnh hoàn toàn mới từ người dùng qua website, trả về kết quả thật và lưu lịch sử.
3. Mọi class ID, tên cây, tên bệnh, dữ liệu Database, API Backend và dữ liệu Frontend khớp nhau; không có dự đoán giả, mapping sai hoặc chức năng chỉ tồn tại trên giao diện.
Đó mới là một hệ thống AI nhận diện bệnh cây trồng hoàn chỉnh, chứ không đơn thuần là một trang web demo mô hình CNN.