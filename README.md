# Verdia song ngữ

Giao diện mặc định là tiếng Việt. Chọn VI hoặc EN ở màn hình đăng nhập hay đầu trang. Trình duyệt và ứng dụng lưu lựa chọn riêng. Tên tự đặt, ghi chú và danh pháp khoa học được giữ nguyên. Tìm kiếm hỗ trợ từ không dấu như `moc suong`. API hỏi đáp tiếng Anh độc lập với phần dịch giao diện.

## Cập nhật trên Windows

Sao lưu thư mục cũ. Chép phần bên trong thư mục Verdia của bản mới vào E:\Verdia. Giữ lại .env, mobile\.env, frontend\.env nếu có, .venv và bộ models cũ cùng các tệp ánh xạ đi kèm mô hình. Tệp ZIP chỉ chứa mã nguồn, cấu hình mẫu và ánh xạ mặc định. Chức năng chẩn đoán cần models\plant_health.pt tương ứng với bộ nhãn. Không cần huấn luyện lại hoặc xóa dữ liệu để chuyển ngôn ngữ.

Dùng Node 22 từ 22.12 trở lên trong nhánh 22 hoặc Node 24. Nếu đã cài đủ thư viện Python, mở ba cửa sổ PowerShell riêng. Chỉ mở máy chủ trong mạng tin cậy.

**Máy chủ**

```powershell
Set-Location E:\Verdia
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

**Web**

```powershell
Set-Location E:\Verdia\frontend
npm ci
npm run dev
```

**Mobile**

Đặt EXPO_PUBLIC_API_URL trong mobile\.env thành địa chỉ máy chạy backend, ví dụ http://192.168.1.10:8000. Điện thoại và máy tính cần kết nối được với nhau.

```powershell
Set-Location E:\Verdia\mobile
npm ci
npx expo start --clear
```

## Cập nhật bản dịch

Sửa i18n/vi.json và i18n/extra.json cho giao diện, app/catalog.vi.json cho 38 nhãn của 14 loại cây. Giữ mã lớp cố định để đọc được lịch sử. Khi thay bản dịch hoặc i18n/language.ts, chạy `python scripts/sync_languages.py` từ thư mục gốc rồi khởi động lại các ứng dụng. Bản đóng gói đã đồng bộ.

---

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
`ADMIN_EMAIL` và `ADMIN_PASSWORD`. Model mới nhất đã train thành công: `models/plant_health.pt`, version `1.0.0+f2d91fc9e338`, chọn epoch 7 theo PlantDoc validation Macro-F1. Các metric offline bên dưới là exploratory vì test images đã được xem trong những lần chạy trước.
Endpoint chẩn đoán chính từ chối request với HTTP 503 nếu checkpoint không được triển khai,
không sinh kết quả giả.

## 1. Chuẩn bị môi trường

Yêu cầu:

- Windows 10/11, Python 3.12/3.13 và Node.js 22+.
- Nếu chạy Docker: Docker Desktop phải đang **Running**.
- Đặt tệp trọng số đã huấn luyện tại `models\plant_health.pt`.

Mở PowerShell ở bất kỳ thư mục nào. Các lệnh dưới đây tự chuyển về thư mục gốc
`E:\Verdia` trước khi tạo môi trường/cài package:

```powershell
Set-Location E:\Verdia
```

## 2. Chạy backend local

```powershell
Set-Location E:\Verdia
if (!(Test-Path .\.venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r .\requirements.txt
if (!(Test-Path .\.env)) { Copy-Item .\.env.example .\.env }
# Điền Supabase DATABASE_URL, bucket name và S3 settings theo phần bên dưới.
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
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

## 4. Ứng dụng Android và iOS

Thư mục `mobile` là ứng dụng React Native dùng Expo, kết nối cùng backend API.
Ứng dụng hỗ trợ đăng ký/đăng nhập, dashboard, chụp/chọn ảnh chẩn đoán, lịch sử,
quản lý cây, thư viện bệnh, nhật ký chăm sóc, nhắc nhở, thông báo, hỏi đáp, hồ sơ
và màn hình quản trị cơ bản cho tài khoản `ADMIN`. Trang web trong `frontend`
vẫn chạy độc lập và giữ các màn hình quản trị đầy đủ.

### Chạy trên điện thoại thật bằng Expo Go

1. Cài Expo Go trên điện thoại Android hoặc iPhone. Điện thoại và máy tính phải
   cùng mạng Wi-Fi.
2. Tạo `mobile\.env` từ mẫu và thay IP bằng IPv4 của máy tính:

   ```powershell
   cd E:\Verdia\mobile
   if (!(Test-Path .env)) { Copy-Item .env.example .env }
   notepad .env
   ```

   Ví dụ:

   ```env
   EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_IPV4:8000
   ```

   Thay `YOUR_COMPUTER_IPV4` bằng địa chỉ IPv4 hiện trên máy chạy Expo và
   backend. Ví dụ trong lần chạy hiện tại là `192.168.101.40`.

3. Đảm bảo backend đang chạy và truy cập được từ mạng nội bộ. Nếu chạy backend
   trực tiếp trên máy tính, khởi động với host `0.0.0.0`:

   ```powershell
   cd E:\Verdia
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```

   `--reload` giúp backend nạp các thay đổi API khi phát triển. Nếu backend đang
   chạy từ trước khi có thay đổi, hãy dừng bằng `Ctrl+C` rồi khởi động lại.
   Cho phép cổng 8000 qua Windows Firewall khi được hỏi. Dùng IP máy tính trong
   `EXPO_PUBLIC_API_URL`, không dùng `localhost` trên điện thoại.
4. Chạy ứng dụng:

   ```powershell
   cd E:\Verdia\mobile
   npm install
   npm start
   ```

5. Quét QR trong terminal/trang Expo bằng Expo Go. Cấp quyền camera và thư viện
   ảnh để thử chẩn đoán. Đăng ký tài khoản mới hoặc đăng nhập như trên web.
   Nếu Metro/Expo đã chạy trước khi sửa `mobile\.env`, dừng bằng `Ctrl+C` rồi
   khởi động lại với cache mới:

   ```powershell
   npx expo start -c
   ```

Ứng dụng Expo yêu cầu Node.js `22.13+` hoặc `24.3+`; Node.js 25 không nằm trong
các phiên bản runtime được hỗ trợ bởi phiên bản Expo hiện tại.

Android Emulator có thể dùng `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000`.
Để chạy web, tiếp tục dùng frontend hiện tại ở `http://localhost:5173` hoặc
`http://localhost:8080` khi chạy Docker Compose.

### Build ứng dụng cài đặt

Có thể tạo Android build local bằng Android Studio/Android SDK. Build iOS cần
macOS và Xcode nếu build local; trên Windows dùng Expo Application Services
(EAS) để build trên cloud. Expo Go dùng để phát triển/thử nghiệm, không tạo file
phát hành App Store hoặc Google Play.

Build phát hành cần đăng nhập tài khoản Expo và liên kết project:

```powershell
cd E:\Verdia\mobile
npx eas-cli@latest login
npx eas-cli@latest build:configure
```

Đặt `EXPO_PUBLIC_API_URL` thành địa chỉ HTTPS công khai của backend trong cấu
hình môi trường EAS, rồi chạy:

```powershell
npx eas-cli@latest build --platform all --profile production
```

Chế độ production không cho phép HTTP không mã hóa.

## 5. Kiểm thử

Từ PowerShell tại thư mục gốc:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd frontend
npm test -- --run
npm run build
```

## 6. Tài khoản quản trị

Sửa `.env`:

```env
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=đặt-mật-khẩu-dài-và-mạnh
SECRET_KEY=chuỗi-ngẫu-nhiên-dài
```

Khởi động lại backend, sau đó đăng nhập bằng tài khoản này để gọi các endpoint
`/api/v1/admin/*`.

## 7. Chạy production bằng Docker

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

## 8. Mở web trên điện thoại trong cùng Wi-Fi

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

The model is a 38-class classifier, not a PlantVillage-only image filter. It is
trained on all PlantVillage training images plus reviewed PlantDoc training
images. Both image sources use the same canonical PlantVillage class IDs.
PlantDoc folder aliases are mapped through the reviewed crosswalk. Per the
dataset clarification, crop-only folder labels with no disease name map to the
matching healthy class. An uploaded photo is run through the same classifier
regardless of where it came from; photos unlike either training domain can
still be misclassified, so low-confidence predictions are returned as uncertain.

### Which files/folders are used

| Path | Purpose |
|---|---|
| `data/plantvillage/raw/color/` | PlantVillage source photos. |
| `data/plantdoc/train/` | PlantDoc source photos eligible for training only after reviewed mapping and duplicate/group checks. |
| `data/plantdoc/test/` | PlantDoc offline cross-domain evaluation only; never training or checkpoint selection. |
| `data/prepared/plantvillage/manifest.csv` | PlantVillage-only baseline input; its rows identify train, validation, and official test images. |
| `data/prepared/domain_adaptation/manifest.csv` | Generated PlantVillage + mapped PlantDoc training input. The trainer reads only train/validation rows. |
| `data/dataset_audit/` | Audit outputs: image validity, hashes, duplicate candidates, source-label coverage, and split checks. Used to build prepared manifests; not passed as model input. |
| `data/manifests/` | Optional full-export inventory and split-specific CSV views/checksums; not read by the training command below. |
| `data/processed/experiment_v1/` | Optional convenience copies from the full export; not read by the trainer. |
| `data/registry/` | Canonical crop/disease IDs and stable class indices shared by training, API, and UI. |
| `data/field_test_locked/` | Optional empty template from the full export; reserved for independently labelled real-world photos, never training. |
| Web uploads | Stored in private Supabase Storage, with diagnosis metadata in PostgreSQL. Uploads are inference only and never auto-enter training. |

`data/plantvillage/data_distribution_for_SVM/{train,test}` is a legacy dataset
split; do not train from it. Manifests contain paths and labels, not the image
bytes themselves. `label_mapping.yaml` is the reviewed mapping source;
`ml/configs/plantdoc_label_mapping.json` and the registry exports are generated
views, not separate mapping authorities.

PlantDoc has 29 source labels including one unclassified root label. The
user-confirmed crosswalk maps all 28 named class folders to canonical classes;
the root `unclassified` label remains unmapped because it has no trustworthy
class name. The current YAML contains no `ambiguous` or `uncertain` statuses.
Rebuild manifests after any mapping change; training uses mapped PlantDoc train
images, validation is used for checkpoint selection, and `data/plantdoc/test/`
stays held out. Previous test results are exploratory because those test images
have already been inspected. Checkpoint `1.0.0+f2d91fc9e338` reached
PlantDoc validation Macro-F1 `0.6405` at epoch 7; epoch 8 fell to `0.6064`.
On PlantVillage official test it scored `0.9948` accuracy and `0.9926` macro-F1.
On the PlantDoc test it scored `0.6800` accuracy and `0.6647` macro-F1 across
225 images and 27 represented classes after excluding 11 exact duplicates.
The PlantDoc confidence threshold is `0.8517` from PlantVillage validation;
it rejected `61.3%` of mapped PlantDoc test images as uncertain. Treat these
test scores as exploratory, not fresh blind evidence.

### Required audit and prepare

Run this sequence after the clean reset or whenever source images change. It
builds the files required by `train.py` without generating optional
`data/manifests/`, `data/processed/`, or `data/field_test_locked/` copies:

```powershell
.\.venv\Scripts\python.exe scripts\audit_datasets.py
.\.venv\Scripts\python.exe scripts\audit_perceptual_hashes.py
.\.venv\Scripts\python.exe scripts\prepare_training_data.py
.\.venv\Scripts\python.exe scripts\build_dataset_manifest.py
.\.venv\Scripts\python.exe scripts\export_project_manifests.py --registry-only
.\.venv\Scripts\python.exe scripts\prepare_domain_adaptation_data.py
.\.venv\Scripts\python.exe scripts\validate_training_manifest.py --manifest data\prepared\domain_adaptation\manifest.csv
```

Only when `label_mapping.yaml` changes, run the mapping-view generator to check
source-folder coverage and refresh the derived JSON/report; it is not a direct
training input:

```powershell
.\.venv\Scripts\python.exe scripts\build_dataset_artifacts.py
```

The final required command must report `PASS`, no group/path overlap, and
`official_test_used_for_training_or_validation: false`. Mapping decisions are
in [LABEL_MAPPING.md](LABEL_MAPPING.md). Preserve the reviewed aliases and
healthy-class mappings in `label_mapping.yaml`; do not edit generated mapping
views independently. The PlantDoc test folder must not enter training or
checkpoint selection.

### Train and evaluate

After rebuilding the manifests, train a new checkpoint using the
domain-adaptation manifest and PlantDoc validation for checkpoint selection:

```powershell
if (-not (Test-Path data\prepared\domain_adaptation\manifest.csv)) { throw "Run the required audit and prepare commands first." }
if (-not (Test-Path data\registry\canonical_classes.csv)) { throw "The canonical registry is missing; rerun the registry export." }
.\.venv\Scripts\python.exe scripts\train.py `
  --manifest data\prepared\domain_adaptation\manifest.csv `
  --output models\plant_health.pt `
  --epochs 8 --freeze-epochs 2 --batch-size 32 --image-size 224 `
  --architecture efficientnet_b0 --class-weighting sqrt_inverse `
  --selection-metric validation_plantdoc_macro_f1
```

Do not pass `--max-per-class`; that option is for smoke checks only. The trainer
saves the best validation-selected epoch and writes sidecars used for inference,
reproducibility, thresholding, and evaluation. Then refresh both offline
evaluations (these test sets have already been inspected, so treat results as
exploratory rather than blind evidence):

```powershell
.\.venv\Scripts\python.exe scripts\evaluate.py --manifest data\prepared\plantvillage\manifest.csv --split test --checkpoint models\plant_health.pt
.\.venv\Scripts\python.exe scripts\evaluate_plantdoc.py --checkpoint models\plant_health.pt
```

PlantVillage offline test is 10,709 official held-out images. PlantDoc offline
test is a separate cross-domain dataset split; neither one is a photo newly
uploaded through the website. Do not select/tune a model on these previously
observed tests. For real-world accuracy, collect a new expert-labelled field
set in `data/field_test_locked/`, evaluate it once, and do not use it to train.

### Test a new photo through the app

Run the backend/frontend, sign in, open **AI Disease Detection**, and upload a
new JPG/PNG/WEBP. The `/api/v1/diagnoses` endpoint performs inference and stores
the image in private Supabase Storage. It does not add the photo to any dataset.
This tests that the app/API/model path works, not accuracy; accuracy requires
ground-truth labels. PlantDoc photos are not outside the model's prediction
scope; the only current unmapped PlantDoc label is the root `unclassified`
group, which is excluded from known-class supervision and evaluation.
The confidence threshold is calibrated from PlantVillage validation to avoid
accepting uncertain/out-of-domain images too aggressively. This conservative
threshold can return `uncertain` on many PlantDoc-style photos.

### Model artifacts created by training

`plant_health.pt` is the scripted inference/export checkpoint and
`plant_health.pth` is the PyTorch state dict loaded by the backend (and used for
integrity verification). `plant_health.labels.txt` fixes output label order;
`plant_health.metadata.json` stores architecture, class map, hashes and
preprocessing; `plant_health.threshold.json` stores the validation-calibrated
confidence threshold; `plant_health.training.json` records training provenance
and epoch metrics; evaluation JSON files record validation and offline test
metrics. `class_to_idx.json` and `idx_to_class.json` are small generated class
index files. Registry-only export creates them before training; training adds
the checkpoint and its sidecars. Keep one active checkpoint set under the
`plant_health.*` names.

### Verification commands

Run these after rebuilding the generated registry and manifests above; API tests
load the generated registry during module initialization.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd frontend
npm run test
npm run typecheck
npm run build
```
