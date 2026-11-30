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
Tôi sẽ thiết kế lại theo nguyên tắc này.

Một điểm cần phân biệt: ảnh người dùng upload trên website là dữ liệu inference (dữ liệu suy luận thực tế). Nếu chưa có nhãn bệnh được chuyên gia xác nhận thì không thể dùng ảnh đó để tính Accuracy, Precision, Recall hay F1-score. Muốn đánh giá chất lượng trên ảnh người dùng, cần có một tập ảnh thực địa độc lập đã được gán nhãn chuẩn để đối chiếu.

1. Chốt lại kiến trúc và cách hiểu của dự án
Tên dự án: Smart Plant Care AI – Hệ thống nhận diện bệnh và phân tích tình trạng cây trồng bằng AI.

Dự án có 4 thành phần lớn:
Thành phần	Trách nhiệm
Dataset Engineering	Thu thập, chuẩn hóa, ghép nhãn, chia dữ liệu
ML Backend	Train, Validation, Test, Evaluation, lưu model
Application Backend	FastAPI, Database, Authentication, AI Inference, xử lý nghiệp vụ
Frontend	React, giao diện đăng nhập, upload ảnh, kết quả, quản lý cây và quản trị

Luồng tổng thể:
#chatgpt-mermaid-_r_27v_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-_r_27v_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-_r_27v_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-_r_27v_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-_r_27v_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-_r_27v_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-_r_27v_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-_r_27v_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-_r_27v_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-_r_27v_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_27v_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_27v_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-_r_27v_ p{margin:0;}#chatgpt-mermaid-_r_27v_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ .cluster-label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ .cluster-label span{color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-_r_27v_ .label text,#chatgpt-mermaid-_r_27v_ span{fill:rgb(237, 237, 237);color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ .node rect,#chatgpt-mermaid-_r_27v_ .node circle,#chatgpt-mermaid-_r_27v_ .node ellipse,#chatgpt-mermaid-_r_27v_ .node polygon,#chatgpt-mermaid-_r_27v_ .node path{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .rough-node .label text,#chatgpt-mermaid-_r_27v_ .node .label text,#chatgpt-mermaid-_r_27v_ .image-shape .label,#chatgpt-mermaid-_r_27v_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-_r_27v_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .rough-node .label,#chatgpt-mermaid-_r_27v_ .node .label,#chatgpt-mermaid-_r_27v_ .image-shape .label,#chatgpt-mermaid-_r_27v_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-_r_27v_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-_r_27v_ .root .anchor path{fill:rgb(175, 175, 175)!important;stroke-width:0;stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_27v_ .arrowheadPath{fill:rgb(175, 175, 175);}#chatgpt-mermaid-_r_27v_ .edgePath .path{stroke:rgb(175, 175, 175);stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .flowchart-link{stroke:rgb(175, 175, 175);fill:none;}#chatgpt-mermaid-_r_27v_ .edgeLabel{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-_r_27v_ .edgeLabel p{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-_r_27v_ .edgeLabel rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-_r_27v_ .labelBkg{background-color:rgba(0, 0, 0, 0.5);}#chatgpt-mermaid-_r_27v_ .cluster rect{fill:rgb(48, 48, 48);stroke:rgba(255, 255, 255, 0.15);stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .cluster text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ .cluster span{color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(48, 48, 48);border:1px solid rgba(255, 255, 255, 0.15);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-_r_27v_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(237, 237, 237);}#chatgpt-mermaid-_r_27v_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-_r_27v_ .icon-shape,#chatgpt-mermaid-_r_27v_ .image-shape{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-_r_27v_ .icon-shape p,#chatgpt-mermaid-_r_27v_ .image-shape p{background-color:rgb(0, 0, 0);padding:2px;}#chatgpt-mermaid-_r_27v_ .icon-shape .label rect,#chatgpt-mermaid-_r_27v_ .image-shape .label rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-_r_27v_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-_r_27v_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-_r_27v_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-_r_27v_ [data-look="neo"].node rect,#chatgpt-mermaid-_r_27v_ [data-look="neo"].cluster rect,#chatgpt-mermaid-_r_27v_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-_r_27v_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_27v_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-_r_27v_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-_r_27v_-gradient);stroke-width:1px;}#chatgpt-mermaid-_r_27v_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_27v_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-_r_27v_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-_r_27v_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_27v_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-_r_27v_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-_r_27v_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_27v_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-_r_27v_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_27v_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(153, 206, 255);}#chatgpt-mermaid-_r_27v_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(153, 206, 255);}#chatgpt-mermaid-_r_27v_ .node tspan[font-weight="normal"],#chatgpt-mermaid-_r_27v_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-_r_27v_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .node rect,#chatgpt-mermaid-_r_27v_ .node circle,#chatgpt-mermaid-_r_27v_ .node ellipse,#chatgpt-mermaid-_r_27v_ .node polygon,#chatgpt-mermaid-_r_27v_ .node path{fill:rgb(0, 40, 77);stroke:rgba(255, 255, 255, 0.1);stroke-width:1px;}#chatgpt-mermaid-_r_27v_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-_r_27v_ .mermaid-decision .label-container{fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-dasharray:2,2;}#chatgpt-mermaid-_r_27v_ .edgePaths .flowchart-link{stroke:rgb(175, 175, 175);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-_r_27v_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_27v_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}Application khi triển khaiApproved Model ArtifactReact FrontendFastAPI BackendAI Inference ServicePostgreSQLPrivate Image StoragePlantVillage DatasetPlantDoc DatasetDataset Audit & Label MappingUnified Dataset ManifestModel TrainingValidationOffline Evaluation





Có 3 khái niệm phải tách biệt tuyệt đối:

A. Training/Evaluation Data: Dataset được quản lý để huấn luyện và đánh giá mô hình.

B. Web Inference Data: Ảnh mới mà người dùng đăng nhập website rồi upload để AI phân tích. Ảnh này không được tự động đưa vào quá trình train.

C. Field Gold Test Data: Một tập ảnh thực tế chưa từng được sử dụng để train, có nhãn bệnh đã được người có chuyên môn xác nhận. Tập này dùng để đo hiệu quả mô hình trong môi trường thực tế.

Như vậy, hệ thống có thể vừa train bằng PlantVillage và PlantDoc, vừa cho người dùng upload những ảnh hoàn toàn mới để kiểm tra, mà không làm lẫn dữ liệu giữa các quy trình.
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

GitHub+1

Nếu sau này cần hỗ trợ Cassava, Rice hoặc cây khác chưa có trong hai bộ này thì phải bổ sung dataset khác.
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

Datasets at Hugging Face+1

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

Đây là các cặp ứng viên để đưa vào bước xác minh. Không được tự động xác nhận chỉ bằng cách so sánh chuỗi tên.

Một số trường hợp bắt buộc phải kiểm tra:
- Apple rust leaf có thể tương ứng với Cedar Apple Rust.
- Corn leaf blight chưa đủ cụ thể để kết luận là Northern Leaf Blight.
- Bell_pepper leaf spot chưa đủ cơ sở để tự động gộp với Bacterial Spot.
- Apple leaf, Tomato leaf, Grape leaf cần xác minh nhãn thực sự là Healthy trước khi đưa vào class khỏe mạnh.
Hệ thống phải có bảng label_mapping.csv, ghi rõ nhãn nguồn, nhãn chuẩn, trạng thái xác minh và người duyệt.

Quy tắc: Không bao giờ gộp hai bệnh khác nhau chỉ vì tên gần giống nhau.

3. CẤU TRÚC FOLDER DATASET CHÍNH THỨC
Đây là phần bạn cần yêu cầu AI coding agent tạo đúng ngay từ đầu.

smart-plant-care/
│
├── data/
│   │
│   ├── raw/
│   │   ├── plantvillage/
│   │   │   └── color/
│   │   │       ├── Apple___Apple_scab/
│   │   │       ├── Apple___Black_rot/
│   │   │       ├── Apple___Cedar_apple_rust/
│   │   │       ├── Apple___healthy/
│   │   │       ├── Tomato___Early_blight/
│   │   │       └── ...
│   │   │
│   │   └── plantdoc/
│   │       ├── train/
│   │       │   ├── Apple Scab Leaf/
│   │       │   ├── Corn rust leaf/
│   │       │   ├── Tomato Early blight leaf/
│   │       │   └── ...
│   │       │
│   │       └── test/
│   │           ├── Apple Scab Leaf/
│   │           ├── Corn rust leaf/
│   │           ├── Tomato Early blight leaf/
│   │           └── ...
│   │
│   ├── registry/
│   │   ├── plant_registry.csv
│   │   ├── disease_registry.csv
│   │   ├── canonical_classes.csv
│   │   └── label_mapping.csv
│   │
│   ├── manifests/
│   │   ├── plantvillage_train.csv
│   │   ├── plantvillage_test.csv
│   │   ├── plantdoc_train.csv
│   │   ├── plantdoc_test.csv
│   │   ├── final_train.csv
│   │   ├── final_validation.csv
│   │   ├── final_test_internal.csv
│   │   └── final_test_external.csv
│   │
│   ├── processed/
│   │   └── experiment_v1/
│   │       ├── train/
│   │       │   ├── apple__apple_scab/
│   │       │   ├── tomato__early_blight/
│   │       │   └── ...
│   │       │
│   │       ├── validation/
│   │       │   ├── apple__apple_scab/
│   │       │   ├── tomato__early_blight/
│   │       │   └── ...
│   │       │
│   │       ├── test_internal_plantvillage/
│   │       │   ├── apple__apple_scab/
│   │       │   └── ...
│   │       │
│   │       └── test_external_plantdoc/
│   │           ├── apple__apple_scab/
│   │           └── ...
│   │
│   ├── field_test_locked/
│   │   ├── images/
│   │   └── labels.csv
│   │
│   └── reports/
│       ├── dataset_inventory.csv
│       ├── class_distribution.csv
│       ├── duplicate_audit.csv
│       └── label_mapping_report.csv
│
├── ml/
│   ├── configs/
│   ├── src/
│   │   ├── data/
│   │   ├── models/
│   │   ├── training/
│   │   ├── validation/
│   │   ├── evaluation/
│   │   └── inference/
│   ├── notebooks/
│   ├── checkpoints/
│   ├── experiments/
│   └── reports/
│
├── backend/
│   └── app/
│       ├── api/
│       ├── core/
│       ├── models/
│       ├── schemas/
│       ├── database/
│       ├── repositories/
│       ├── services/
│       ├── ml/
│       └── storage/
│
├── frontend/
│   └── src/
│       ├── app/
│       ├── components/
│       ├── features/
│       ├── services/
│       ├── hooks/
│       ├── types/
│       └── lib/
│
├── storage/
│   └── development_only/
│       └── web_uploads/
│
├── artifacts/
│   ├── approved_models/
│   └── evaluation_reports/
│
├── docs/
│   ├── DATASET_PROTOCOL.md
│   ├── LABEL_MAPPING.md
│   ├── TRAINING_PROTOCOL.md
│   ├── EVALUATION_PROTOCOL.md
│   ├── API_CONTRACT.md
│   ├── DATABASE_SCHEMA.md
│   └── ARCHITECTURE.md
│
├── docker-compose.yml
├── README.md
└── .gitignore



3.1. Giải thích chính xác folder nào dùng để làm gì
Folder	Nhiệm vụ	Có được Train?
data/raw/plantvillage/color	Ảnh gốc PlantVillage	Qua manifest sau khi chia
data/raw/plantdoc/train	Ảnh nguồn PlantDoc train	Có thể
data/raw/plantdoc/test	Ảnh PlantDoc test gốc	Không
data/processed/.../train	Tập đầu vào cuối cùng của mô hình	Có
data/processed/.../validation	Kiểm định trong quá trình huấn luyện	Không cập nhật trọng số
data/processed/.../test_internal_plantvillage	Đánh giá nội bộ	Không
data/processed/.../test_external_plantdoc	Đánh giá ảnh thực tế từ nguồn độc lập	Không
data/field_test_locked	Bộ ảnh thực tế đã gán nhãn, giữ kín	Không
storage/.../web_uploads	Ảnh người dùng upload qua website	Không tự động
artifacts/approved_models	Model đã đánh giá và phê duyệt	Dùng để inference

Hai folder quan trọng nhất:

data/processed/experiment_v1/train/ là đầu vào thực tế cho chương trình huấn luyện.

storage/development_only/web_uploads/ là nơi lưu ảnh mới được upload qua web khi phát triển local. Khi deploy, thay bằng private cloud storage.

Không được dùng ảnh trong storage/web_uploads để tự động train. Không được ghi ảnh người dùng vào data/processed/train chỉ vì mô hình dự đoán không chính xác.
3.2. Dữ liệu đi vào Train được tạo như thế nào?
AI phải tạo final_train.csv sau khi đã:
1. Kiểm kê PlantVillage.
2. Kiểm kê PlantDoc.
3. Chuẩn hóa nhãn.
4. Xác minh mapping.
5. Phát hiện ảnh trùng.
6. Chia Train và Validation.
7. Loại bỏ các nhãn không đáng tin cậy.
Chiến lược thực nghiệm:
Experiment	Train	Validation
Model A – Baseline	PlantVillage Train	PlantVillage Validation
Model B – Improved	PlantVillage Train + PlantDoc Train đã mapping	Validation từ hai nguồn
Model C – Extended Classes	PV + PD + class mới đã xác minh và đủ dữ liệu	Validation độc lập theo từng nguồn

Phải huấn luyện Model A trước để có baseline. Sau đó mới đánh giá Model B có thực sự cải thiện không.

Model B là lựa chọn để cân nhắc triển khai production, không mặc định nó tốt hơn chỉ vì có thêm dữ liệu.

4. TRAIN – VALIDATION – TEST – WEB UPLOAD PHẢI ĐƯỢC TÁCH RIÊNG
Đây là logic mà AI phải triển khai, không được nhầm lẫn.
4.1. Quy trình huấn luyện và đánh giá mô hình
#chatgpt-mermaid-_r_292_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-_r_292_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-_r_292_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-_r_292_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-_r_292_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-_r_292_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-_r_292_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-_r_292_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-_r_292_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-_r_292_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-_r_292_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_292_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_292_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-_r_292_ p{margin:0;}#chatgpt-mermaid-_r_292_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ .cluster-label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ .cluster-label span{color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-_r_292_ .label text,#chatgpt-mermaid-_r_292_ span{fill:rgb(237, 237, 237);color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ .node rect,#chatgpt-mermaid-_r_292_ .node circle,#chatgpt-mermaid-_r_292_ .node ellipse,#chatgpt-mermaid-_r_292_ .node polygon,#chatgpt-mermaid-_r_292_ .node path{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-_r_292_ .rough-node .label text,#chatgpt-mermaid-_r_292_ .node .label text,#chatgpt-mermaid-_r_292_ .image-shape .label,#chatgpt-mermaid-_r_292_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-_r_292_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-_r_292_ .rough-node .label,#chatgpt-mermaid-_r_292_ .node .label,#chatgpt-mermaid-_r_292_ .image-shape .label,#chatgpt-mermaid-_r_292_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-_r_292_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-_r_292_ .root .anchor path{fill:rgb(175, 175, 175)!important;stroke-width:0;stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_292_ .arrowheadPath{fill:rgb(175, 175, 175);}#chatgpt-mermaid-_r_292_ .edgePath .path{stroke:rgb(175, 175, 175);stroke-width:1px;}#chatgpt-mermaid-_r_292_ .flowchart-link{stroke:rgb(175, 175, 175);fill:none;}#chatgpt-mermaid-_r_292_ .edgeLabel{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-_r_292_ .edgeLabel p{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-_r_292_ .edgeLabel rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-_r_292_ .labelBkg{background-color:rgba(0, 0, 0, 0.5);}#chatgpt-mermaid-_r_292_ .cluster rect{fill:rgb(48, 48, 48);stroke:rgba(255, 255, 255, 0.15);stroke-width:1px;}#chatgpt-mermaid-_r_292_ .cluster text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ .cluster span{color:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(48, 48, 48);border:1px solid rgba(255, 255, 255, 0.15);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-_r_292_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(237, 237, 237);}#chatgpt-mermaid-_r_292_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-_r_292_ .icon-shape,#chatgpt-mermaid-_r_292_ .image-shape{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-_r_292_ .icon-shape p,#chatgpt-mermaid-_r_292_ .image-shape p{background-color:rgb(0, 0, 0);padding:2px;}#chatgpt-mermaid-_r_292_ .icon-shape .label rect,#chatgpt-mermaid-_r_292_ .image-shape .label rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-_r_292_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-_r_292_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-_r_292_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-_r_292_ [data-look="neo"].node rect,#chatgpt-mermaid-_r_292_ [data-look="neo"].cluster rect,#chatgpt-mermaid-_r_292_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-_r_292_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_292_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-_r_292_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-_r_292_-gradient);stroke-width:1px;}#chatgpt-mermaid-_r_292_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_292_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-_r_292_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-_r_292_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_292_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-_r_292_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-_r_292_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_292_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-_r_292_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-_r_292_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(153, 206, 255);}#chatgpt-mermaid-_r_292_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(153, 206, 255);}#chatgpt-mermaid-_r_292_ .node tspan[font-weight="normal"],#chatgpt-mermaid-_r_292_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-_r_292_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-width:1px;}#chatgpt-mermaid-_r_292_ .node rect,#chatgpt-mermaid-_r_292_ .node circle,#chatgpt-mermaid-_r_292_ .node ellipse,#chatgpt-mermaid-_r_292_ .node polygon,#chatgpt-mermaid-_r_292_ .node path{fill:rgb(0, 40, 77);stroke:rgba(255, 255, 255, 0.1);stroke-width:1px;}#chatgpt-mermaid-_r_292_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-_r_292_ .mermaid-decision .label-container{fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-dasharray:2,2;}#chatgpt-mermaid-_r_292_ .edgePaths .flowchart-link{stroke:rgb(175, 175, 175);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-_r_292_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-_r_292_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}PlantVillage ColorPlantDoc TrainCanonical Label MappingDuplicate & Quality AuditExperiment A: PV onlyExperiment B: PV + approvedPDTrainValidation - PVValidation - PD, nếu cóModel SelectionFreeze model, threshold andclass registryInternal Test - PVExternal Test - PDField Gold TestEvaluation ReportApprove model





Train
Model lấy ảnh trong final_train.csv.

Ví dụ:
final_train.csv

image_path,label_id,dataset
plantvillage/color/Tomato___Early_blight/001.jpg,tomato__early_blight,plantvillage
plantvillage/color/Tomato___Early_blight/002.jpg,tomato__early_blight,plantvillage
plantdoc/train/Tomato Early blight leaf/001.jpg,tomato__early_blight,plantdoc


Model học các đặc trưng hình ảnh từ cả hai nguồn đã được xác minh.
Validation
Validation phải được tách riêng từ nguồn dữ liệu huấn luyện, theo nhóm ảnh gốc và tránh trùng lặp.

Nếu sử dụng cả PlantVillage và PlantDoc trong Train thì nên tạo:
- validation_plantvillage.csv
- validation_plantdoc.csv
Đánh giá riêng trên hai nguồn để biết model có đang overfit vào một loại bối cảnh ảnh hay không.

Validation dùng để:
- Chọn checkpoint.
- Chọn hyperparameters.
- Chọn model tốt nhất.
- Calibration confidence.
- Chọn ngưỡng nhận diện và từ chối.
Không sử dụng ảnh validation để cập nhật trọng số trực tiếp.
Offline Test
Có hai tập chính:
Tập	Mục đích
PlantVillage official test	Đánh giá hiệu năng trên cùng domain
PlantDoc official test	Đánh giá khả năng tổng quát hóa sang nguồn ảnh khác

Nếu PlantDoc được đưa vào Train thì chỉ lấy PlantDoc/train, không lấy PlantDoc/test.

PlantVillage official test cũng phải luôn được giữ riêng.
Web Upload Test
Đây chính là phần bạn đang nhấn mạnh.

Người dùng đăng nhập vào website, upload ảnh mới từ điện thoại hoặc laptop.

Ví dụ:
User A
   |
   v
Đăng nhập Smart Plant Care AI
   |
   v
Mở AI Disease Detection
   |
   v
Upload ảnh lá cây chụp bằng điện thoại
   |
   v
POST /api/v1/diagnoses
   |
   v
Backend gọi model đã được phê duyệt
   |
   v
AI trả kết quả
   |
   v
Frontend hiển thị kết quả


Ảnh này không cần có trong PlantVillage hay PlantDoc.

Nó không cần nằm trong folder Train, Validation hoặc Offline Test.

Backend chỉ lưu ảnh trong private storage, ghi lịch sử vào Database và thực hiện inference.

Đây là kiểm thử mô hình qua ứng dụng thực tế (web inference testing), không phải cách tạo ra một tập test có nhãn để tính Accuracy.

Để kiểm tra Accuracy trên ảnh thực địa, cần đưa ảnh vào field_test_locked, gán nhãn chuẩn độc lập rồi so sánh dự đoán của model với nhãn thật.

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

GitHub+1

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

6. BACKEND – NHỮNG CHỨC NĂNG BẮT BUỘC
Backend cần chia thành hai phần riêng biệt.
6.1. ML Backend – Dataset, Train, Validation, Evaluation
Đây là module nghiên cứu và huấn luyện mô hình, không chạy training trong API request của người dùng.
ml/
├── data/
├── configs/
├── src/
│   ├── dataset/
│   │   ├── download.py
│   │   ├── inventory.py
│   │   ├── validate_images.py
│   │   ├── deduplicate.py
│   │   ├── label_mapping.py
│   │   ├── split_dataset.py
│   │   └── dataloader.py
│   │
│   ├── models/
│   │   ├── cnn.py
│   │   ├── resnet.py
│   │   └── efficientnet.py
│   │
│   ├── training/
│   │   ├── trainer.py
│   │   ├── loss.py
│   │   ├── optimizer.py
│   │   ├── scheduler.py
│   │   └── checkpoint.py
│   │
│   ├── validation/
│   │   ├── validate.py
│   │   └── model_selection.py
│   │
│   ├── evaluation/
│   │   ├── metrics.py
│   │   ├── confusion_matrix.py
│   │   ├── classification_report.py
│   │   ├── calibration.py
│   │   ├── cross_domain.py
│   │   ├── ood_evaluation.py
│   │   └── compare_models.py
│   │
│   └── inference/
│       ├── predictor.py
│       ├── preprocessing.py
│       └── gradcam.py
│
├── experiments/
├── checkpoints/
└── reports/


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
6.2. Application Backend – FastAPI
backend/app/
├── api/
│   └── v1/
│       ├── auth.py
│       ├── users.py
│       ├── plants.py
│       ├── diagnoses.py
│       ├── diseases.py
│       ├── analytics.py
│       ├── care_logs.py
│       ├── reminders.py
│       └── admin.py
│
├── core/
│   ├── config.py
│   ├── security.py
│   ├── permissions.py
│   └── dependencies.py
│
├── database/
│   ├── connection.py
│   └── base.py
│
├── models/
├── schemas/
├── repositories/
│
├── services/
│   ├── auth_service.py
│   ├── plant_service.py
│   ├── diagnosis_service.py
│   ├── disease_service.py
│   ├── analytics_service.py
│   └── storage_service.py
│
├── ml/
│   ├── model_loader.py
│   ├── model_registry.py
│   ├── predictor.py
│   ├── image_validator.py
│   ├── ood_detector.py
│   ├── calibrator.py
│   └── gradcam.py
│
└── main.py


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
7.1. Cấu trúc Frontend
frontend/src/
│
├── app/
│   ├── App.tsx
│   ├── router.tsx
│   └── providers.tsx
│
├── components/
│   ├── ui/
│   ├── layout/
│   ├── upload/
│   ├── charts/
│   └── common/
│
├── features/
│   ├── auth/
│   ├── dashboard/
│   ├── ai-detection/
│   ├── diagnosis-result/
│   ├── plants/
│   ├── history/
│   ├── analytics/
│   ├── diseases/
│   ├── care/
│   └── admin/
│
├── services/
│   ├── api-client.ts
│   ├── auth.service.ts
│   ├── diagnosis.service.ts
│   ├── plant.service.ts
│   ├── disease.service.ts
│   └── analytics.service.ts
│
├── types/
│   ├── api.generated.ts
│   ├── diagnosis.ts
│   ├── plant.ts
│   └── user.ts
│
├── hooks/
├── lib/
├── utils/
└── main.tsx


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
  
  GitHub
- manthan89-py: tham khảo PyTorch CNN, nhưng README ghi 39 categories trong khi PlantVillage chuẩn có 38 class. Phải audit mapping nếu sử dụng lại code hoặc weights. 
  
  GitHub+1
- zawrabh: tham khảo Streamlit và TensorFlow/Keras inference; không nên dùng nó làm kiến trúc Frontend chính khi hệ thống đã chọn React + FastAPI. 
  
  GitHub+1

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