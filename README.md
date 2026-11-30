# Smart Plant Care AI

Nền tảng demo end-to-end cho chẩn đoán và theo dõi sức khỏe cây trồng:

- `POST /api/v1/diagnose`: nhận ảnh lá và trả về chẩn đoán.
- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`: tài khoản và token.
- `/api/v1/my-plants`: CRUD cây trồng của người dùng.
- `/api/v1/diagnoses`: lịch sử chẩn đoán, feedback và top predictions.
- `/api/v1/diseases`: thư viện bệnh cây.
- `/api/v1/analytics`: dashboard và phân tích theo cây.
- `/api/v1/care-logs`, `/api/v1/reminders`: nhật ký và lịch chăm sóc.
- `/api/v1/admin/*`: quản trị (yêu cầu role `ADMIN`).
- `POST /api/v1/qa`: hỏi đáp tiếng Anh về chăm sóc cây.
- `GET /docs`: Swagger UI.

Backend dùng Supabase PostgreSQL và Supabase Storage S3-compatible cho dữ liệu người dùng. Không lưu ảnh upload người dùng xuống đĩa local. SQLite chỉ dùng trong automated tests cô lập. Tạo tài khoản quản trị khi khởi động bằng
`ADMIN_EMAIL` và `ADMIN_PASSWORD`. Mô hình TorchScript đã train đặt tại `models/plant_health.pt`, kèm labels và metrics.
Endpoint chẩn đoán chính từ chối request với HTTP 503 nếu checkpoint không được triển khai,
không sinh kết quả giả.

## 1. Chuẩn bị môi trường

Yêu cầu:

- Windows 10/11, Python 3.12/3.13 và Node.js 22+.
- Nếu chạy Docker: Docker Desktop phải đang **Running**.
- Model thật đã có sẵn tại `models\plant_health.pt`.

Mở PowerShell tại thư mục `E:\Verdia`:

```powershell
cd E:\Verdia
```

## 2. Chạy backend local

```powershell
py -3.13 -m venv .venv
.venv\Scripts\Activate.ps1
\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Điền Supabase DATABASE_URL, bucket name và S3 settings theo phần bên dưới.
\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Kiểm tra backend:

```powershell
Invoke-RestMethod http://localhost:8000/health
Start-Process http://localhost:8000/docs
```

Health phải cho thấy `"database": "supabase_postgres"`,
`"storage": "supabase_s3"` và model đã load. Nếu chưa điền Supabase DSN/bucket,
backend sẽ dừng startup và ghi cụ thể lỗi cấu hình vào `data\logs\backend.log`.

## 3. Chạy frontend local

Mở PowerShell thứ hai:

```powershell
cd E:\Verdia\frontend
npm install
npm run dev -- --host 0.0.0.0
```

Mở `http://localhost:5173`. Giao diện hỗ trợ:

- Landing page công khai và thư viện bệnh
- Đăng ký, đăng nhập, hồ sơ và đăng xuất
- Dashboard có dữ liệu thật
- Chẩn đoán AI bằng file/camera/drag-drop
- Quản lý cây, lịch sử, chăm sóc, nhắc nhở và thông báo
- Quản trị, model evaluation và audit log cho tài khoản `ADMIN`

Kết quả được lưu trong lịch sử của cây.

## 4. Kiểm thử

Từ PowerShell tại thư mục gốc:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd frontend
npm test -- --run
npm run build
```

## 5. Tài khoản quản trị

Sửa `.env`:

```env
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=đặt-mật-khẩu-dài-và-mạnh
SECRET_KEY=chuỗi-ngẫu-nhiên-dài
```

Khởi động lại backend, sau đó đăng nhập bằng tài khoản này để gọi các endpoint
`/api/v1/admin/*`.

## 6. Chạy production bằng Docker

Cài và mở Docker Desktop trước, sau đó:

```powershell
cd E:\Verdia
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose up --build -d
docker compose ps
```

Truy cập:

- Frontend: `http://localhost:8080`
- Backend health: `http://localhost:8000/health`
- Swagger: `http://localhost:8000/docs`

Dừng hệ thống:

```powershell
docker compose down
```

Database và ảnh người dùng vẫn nằm trên Supabase khi container được tạo lại. Chỉ
log debug và model/dataset artifacts nằm trên filesystem project.

## 7. Mở trên điện thoại trong cùng Wi-Fi

Lấy IP máy tính:

```powershell
ipconfig
```

Tìm `IPv4 Address`, ví dụ `192.168.1.20`. Trên điện thoại mở:

```text
http://192.168.1.20:8080
```

Cho phép cổng 8080/8000 trong Windows Firewall nếu thiết bị không kết nối được.
Nút chọn ảnh dùng camera mobile qua thuộc tính `capture="environment"`.

## Cấu hình Supabase bắt buộc

Backend tự đọc `.env` ở thư mục gốc. Các giá trị bí mật không được commit lên Git.
Hiện code dùng JWT riêng của ứng dụng; `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL` và `NEXT_PUBLIC_SUPABASE_*` chưa được
code này sử dụng.

1. Trong Supabase Dashboard, vào **Connect** và sao chép PostgreSQL connection
   string. `DATABASE_URL` phải bắt đầu bằng `postgresql://` (hoặc `postgres://`),
   không phải URL HTTPS của project. Nếu mạng máy tính không dùng được IPv6, chọn
   **Session pooler** và sao chép đúng host/username/port Dashboard đưa ra. Đảm bảo
   chuỗi có `sslmode=require`; mã hóa ký tự đặc biệt trong password theo hướng dẫn
   của Supabase.
2. Trong **Storage**, tạo bucket mới và chọn **Private**, ví dụ `plant-care-private`.
   `S3_BUCKET` chính là tên bucket này, không phải endpoint, project URL hay access
   key. Tên bucket là giá trị bạn đặt khi tạo.
3. Trong cài đặt S3 của Storage, bật S3 protocol nếu Dashboard yêu cầu; sao chép
   chính xác endpoint, region, S3 Access Key ID và S3 Secret Access Key vào
   `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. S3 keys khác với
   `SUPABASE_SECRET_KEY` và database password. S3 keys có quyền rộng, chỉ để ở
   backend `.env`; không đưa vào frontend.
4. Đặt `STORAGE_BACKEND=s3`. Khi thiếu PostgreSQL DSN, bucket, quyền truy cập hoặc
   endpoint sai, backend dừng với lỗi cấu hình cụ thể; không tự chuyển sang SQLite
   hay local upload.

`DATABASE_PATH` và `LOCAL_STORAGE_ROOT` không còn được dùng cho dữ liệu ứng dụng.
Ảnh cây/chẩn đoán được lưu trong bucket riêng tư; PostgreSQL chỉ giữ storage key.
Backend kiểm tra quyền sở hữu trước khi cấp signed URL có thời hạn. Log không ghi
password, token, S3 keys hay nội dung ảnh.

Tài liệu: [Supabase database connection strings](https://supabase.com/docs/guides/database/connecting-to-postgres),
[Storage S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication),
[private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals).

## Dataset, model training, evaluation, and web uploads

These are separate data flows:

1. Offline `train`/`validation`/`test` rows are indexed in `data/manifests/`.
2. A signed-in user image is inference input and is stored in the private Supabase bucket. It is never added to the training manifests.
3. A formal real-world test needs new field images with independent expert labels. `data/field_test_locked/` is intentionally empty today.

### Dataset files and split integrity

- `data/manifests/experiment_v1_manifest.csv` is the current PlantVillage-only trainer input. `scripts/train.py` discards every row except `train` and `validation` before creating its class map or opening images.
- `final_train.csv`: 38,940 images; `final_validation.csv`: 4,338; `final_test_internal.csv`: 10,709 official PlantVillage test images.
- `final_test_external.csv`: 236 PlantDoc official-test rows with label mapping status. It must not be used for tuning.
- Per-source manifests: `plantvillage_train.csv`, `plantvillage_test.csv`, `plantdoc_train.csv`, `plantdoc_test.csv`. Checksums: `data/manifests/SHA256SUMS.json`.
- Registry: `data/registry/canonical_classes.csv`, `plant_registry.csv`, `disease_registry.csv`, `label_mapping.csv`.
- Full findings and limitations: `DATASET_AUDIT.md`, `DATASET_PROTOCOL.md`, `LABEL_MAPPING.md`, `PROJECT_PLAN.md`, and `TASKS.md`.

Do not use `data/plantvillage/data_distribution_for_SVM/{train,test}`. It is a legacy numeric split with cross-contamination against the pinned official split. PlantDoc has ambiguous source labels; only `exact` and `verified` mappings enter closed-set training/evaluation. The PlantDoc test has already been inspected under an earlier mapping, so treat its metrics as exploratory. The PlantVillage official test has also already been inspected; do not use either test to tune future models.

### Rebuild dataset artifacts

Run from the repository root after downloading/auditing the pinned data:

```powershell
.\.venv\Scripts\python.exe scripts\audit_datasets.py
.\.venv\Scripts\python.exe scripts\audit_perceptual_hashes.py
.\.venv\Scripts\python.exe scripts\build_dataset_artifacts.py
.\.venv\Scripts\python.exe scripts\build_dataset_manifest.py
.\.venv\Scripts\python.exe scripts\export_project_manifests.py
.\.venv\Scripts\python.exe scripts\validate_training_manifest.py
```

The last command must report `PASS`. It also reports fallback IDs, which are not verified physical-leaf IDs.

### Current checkpoint

The repository's committed EfficientNet-B0 weights were restored because the checkpoint files were missing from this working tree. The weights were not retrained in this pass. Metadata and class maps are generated from the committed weights, training history, and reviewed registry:

```powershell
.\.venv\Scripts\python.exe scripts\register_checkpoint_metadata.py
```

Checkpoint: `models/plant_health.pt` (TorchScript) and `models/plant_health.pth` (state dict). Eight historical epochs; PlantVillage validation Macro-F1 0.9527; loss was unweighted cross-entropy. Previously reported official-test accuracy 0.9600 and Macro-F1 0.9510 are historical, already-inspected aggregate metrics. Detailed per-class test artifacts are missing from this checkout; see `MODEL_EVALUATION.md`.

### Start a separate PlantVillage training run

Use a new output filename so the approved/current checkpoint is preserved. The trainer defaults to square-root inverse-frequency weights, which differs from the historical unweighted run. Do not use `--resume` with that old checkpoint.

```powershell
.\.venv\Scripts\python.exe scripts\train.py `
  --manifest data\manifests\experiment_v1_manifest.csv `
  --output models\plant_health_weighted_v2.pt `
  --epochs 8 `
  --freeze-epochs 2 `
  --batch-size 32 `
  --image-size 224 `
  --architecture efficientnet_b0 `
  --class-weighting sqrt_inverse
```

This can take a long time on CPU. `--max-per-class 10` is only a quick pipeline smoke run and must not be reported as a trained benchmark. Use a genuinely untouched holdout for final evaluation; the existing PlantVillage and PlantDoc test results have already been inspected.

### Optional PlantDoc domain adaptation

This creates a distinct manifest and checkpoint. Only exact/verified PlantDoc training labels are eligible. Checkpoint selection uses the PlantDoc validation subset, never either test set:

```powershell
.\.venv\Scripts\python.exe scripts\prepare_domain_adaptation_data.py
.\.venv\Scripts\python.exe scripts\train.py `
  --manifest data\prepared\domain_adaptation\manifest.csv `
  --output models\plant_health_domain_adaptation.pt `
  --epochs 8 `
  --freeze-epochs 2 `
  --batch-size 32 `
  --image-size 224 `
  --architecture efficientnet_b0 `
  --selection-metric validation_plantdoc_macro_f1
```

Compare validation results by source. Since the official PlantDoc test has already been inspected, it cannot provide a new blind final comparison; collect and lock independent field photos instead.

### Web inference

Start backend and frontend using the earlier setup sections. Log in, open **Ph?n t?ch l? c?y**, upload a new JPG/PNG/WEBP, choose a supported crop or leave crop identification automatic, then submit. `POST /api/v1/diagnoses` validates and preprocesses the image, runs the already-loaded model, stores the original privately in Supabase Storage, and persists the diagnosis and canonical IDs in PostgreSQL. Uploads are never written to a local upload folder or fed into training. A selected crop filters the returned top-k classes to that crop; if the global model disagrees, the API returns `uncertain` and no disease conclusion.

The current OOD mechanism is a validation-calibrated max-softmax baseline, not a guarantee against non-leaf or unknown diseases. Do not present it as certified OOD detection. No real field set or robust OOD benchmark is available yet.

### Verification commands

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd frontend
npm run test
npm run typecheck
npm run build
```

The project has not been deployed or live-verified against Supabase as part of this audit. See `PROJECT_PLAN.md` and `TASKS.md` for remaining acceptance work.
