from io import BytesIO
import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image

import app.main as main_module
from app.main import app
from app.services.diagnosis import DiagnosisService
from app.storage import connection, init_db


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_taxonomy_parser_handles_dataset_crop_aliases() -> None:
    assert DiagnosisService._split_label("Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot") == (
        "Corn", "Cercospora leaf spot Gray leaf spot"
    )
    assert DiagnosisService._split_label("Pepper,_bell___Bacterial_spot") == (
        "Bell pepper", "Bacterial spot"
    )


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_rejects_an_unavailable_model(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main_module.diagnosis_service, "_model", None)
    response = client.get("/health")
    assert response.status_code == 503


def test_model_requires_restart_after_checkpoint_changes(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main_module.diagnosis_service, "_checkpoint_signature", (-1, -1))
    with pytest.raises(RuntimeError, match="restart the backend"):
        main_module.diagnosis_service.require_model()


def test_registration_writes_an_audit_record(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "audit-test@example.com", "password": "password123", "name": "Audit Test"},
    )
    assert response.status_code == 201
    user_id = response.json()["user"]["id"]
    with connection() as db:
        record = db.execute(
            "SELECT action,target_type,target_id FROM audit_logs WHERE actor_id=?",
            (user_id,),
        ).fetchone()
    assert record is not None
    assert record["action"] == "user.registered"
    assert record["target_type"] == "user"
    assert record["target_id"] == user_id


def test_private_images_can_be_served_inline_for_web(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    email = f"image-test-{uuid.uuid4()}@example.com"
    auth = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password123", "name": "Image Test"},
    )
    assert auth.status_code == 201
    user_id = auth.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    plant_id = str(uuid.uuid4())
    diagnosis_id = str(uuid.uuid4())
    plant_key = f"users/{user_id}/plants/{plant_id}/leaf.png"
    diagnosis_key = f"users/{user_id}/diagnoses/leaf.jpg"
    monkeypatch.setattr(main_module, "read_private_image", lambda key: key.encode())

    with connection() as db:
        db.execute(
            "INSERT INTO plants (id,user_id,name,species,image_path,status,created_at) VALUES (?,?,?,?,?,?,?)",
            (plant_id, user_id, "Image Plant", "apple", plant_key, "active", "2026-12-16T00:00:00+00:00"),
        )
        db.execute(
            "INSERT INTO diagnoses (id,user_id,plant, disease_code,status,confidence,top_predictions,recommendation,model_version,severity,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (diagnosis_id, user_id, "Apple", "Apple___healthy", "healthy", 0.9, "[]", "Monitor the plant.", "test", "low", "2026-12-16T00:00:00+00:00"),
        )
        db.execute(
            "INSERT INTO diagnosis_images (id,diagnosis_id,user_id,storage_key,filename,created_at) VALUES (?,?,?,?,?,?)",
            (str(uuid.uuid4()), diagnosis_id, user_id, diagnosis_key, "leaf.jpg", "2026-12-16T00:00:00+00:00"),
        )

    plant_response = client.get(
        f"/api/v1/my-plants/{plant_id}/image?inline=true",
        headers=headers,
    )
    diagnosis_response = client.get(
        f"/api/v1/diagnoses/{diagnosis_id}/image?inline=true",
        headers=headers,
    )

    assert plant_response.status_code == 200
    assert plant_response.headers["content-type"] == "image/png"
    assert plant_response.content == plant_key.encode()
    assert diagnosis_response.status_code == 200
    assert diagnosis_response.headers["content-type"] == "image/jpeg"
    assert diagnosis_response.content == diagnosis_key.encode()
    assert diagnosis_response.headers["cache-control"] == "private, no-store"


def test_disease_sample_serves_known_images_and_rejects_unknown_classes(client: TestClient) -> None:
    sample = client.get("/api/v1/diseases/apple__apple_scab/sample")
    unknown = client.get("/api/v1/diseases/not_a_real_class/sample")

    assert sample.status_code == 200
    assert sample.headers["content-type"] == "image/webp"
    assert sample.content.startswith(b"RIFF")
    assert unknown.status_code == 404


def test_create_care_log_persists_all_fields(client: TestClient) -> None:
    email = "care-log-test@example.com"
    auth = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password123", "name": "Care Log Test"},
    )
    if auth.status_code == 409:
        auth = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    assert auth.status_code in {200, 201}
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    response = client.post(
        "/api/v1/care-logs",
        json={"kind": "watering", "note": "Morning watering", "occurred_at": "2026-12-16T08:00:00+00:00"},
        headers=headers,
    )

    assert response.status_code == 201
    care_log = response.json()
    listed = client.get("/api/v1/care-logs", headers=headers)
    assert listed.status_code == 200
    persisted = next(item for item in listed.json() if item["id"] == care_log["id"])
    assert persisted["user_id"] == auth.json()["user"]["id"]
    assert persisted["kind"] == "watering"
    assert persisted["note"] == "Morning watering"
    assert persisted["occurred_at"] == "2026-12-16T08:00:00+00:00"
    assert persisted["created_at"]


def test_current_detailed_evaluation_is_reported_for_active_checkpoint(client: TestClient) -> None:
    model_info = client.get("/api/v1/model/info")
    assert model_info.status_code == 200
    assert model_info.json()["plantvillage_test_accuracy"] == pytest.approx(0.9963582033803343)
    assert model_info.json()["plantvillage_test_macro_f1"] == pytest.approx(0.9941896837954118)
    assert model_info.json()["plantdoc_test_accuracy"] == pytest.approx(0.5644444444444444)
    assert model_info.json()["plantdoc_test_macro_f1"] == pytest.approx(0.5598540934024251)
    assert model_info.json()["plantdoc_test_known_rejection_rate"] == pytest.approx(0.6133333333333333)
    evaluation = main_module.admin_evaluations({})
    assert evaluation["evaluation"]["checkpoint_sha256"] == "e93b4ed2b4c2baf330ede9efee431837f8c91ea12cf7e6b1bf83722c68251b17"
    assert evaluation["evaluation"]["samples"] == 10709
    assert "macro_precision" in evaluation["metrics"]


def test_model_registry_archives_obsolete_active_versions(client: TestClient) -> None:
    with connection() as db:
        db.execute(
            "INSERT INTO model_versions (id,name,version,status,metrics,created_at) VALUES (?,?,?,?,?,?)",
            ("test-obsolete-model", "Obsolete test model", "test-obsolete-version", "active", "{}", "2026-01-01T00:00:00+00:00"),
        )

    try:
        init_db()
        with connection() as db:
            obsolete = db.execute(
                "SELECT status FROM model_versions WHERE version=?",
                ("test-obsolete-version",),
            ).fetchone()
            active = db.execute(
                "SELECT version FROM model_versions WHERE status='active'",
            ).fetchall()
        assert obsolete["status"] == "archived"
        assert len(active) == 1
        assert active[0]["version"] == "1.0.0+e93b4ed2b4c2"
    finally:
        with connection() as db:
            db.execute("DELETE FROM model_versions WHERE version=?", ("test-obsolete-version",))


def test_diagnose_image(client: TestClient) -> None:
    email = "diagnose-test@example.com"
    auth = client.post("/api/v1/auth/register", json={"email": email, "password": "password123", "name": "Diagnosis Test"})
    if auth.status_code == 409:
        auth = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    image = Image.new("RGB", (64, 64), "green")
    pixels = image.load()
    for y in range(64):
        for x in range(64):
            pixels[x, y] = (35 + (x % 40), 120 + (y % 60), 45)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    response = client.post(
        "/api/v1/diagnose",
        files={"file": ("leaf.png", buffer.getvalue(), "image/png")},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["model"]["version"] == "1.0.0+e93b4ed2b4c2"
    assert response.json()["status"] in {"diagnosed", "healthy", "uncertain", "unsupported_crop", "unknown_disease"}


def test_qa(client: TestClient) -> None:
    response = client.post("/api/v1/qa", json={"question": "How often should I water?"})
    assert response.status_code == 200
    assert "Water" in response.json()["answer"]


def test_diagnose_root(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["docs"] == "/docs"


def test_dashboard_after_login(client: TestClient) -> None:
    email = "dashboard-test@example.com"
    register = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password123", "name": "Dashboard Test"},
    )
    if register.status_code == 409:
        login = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    else:
        login = register
    token = login.json()["access_token"]
    response = client.get(
        "/api/v1/analytics/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 200
    assert "total_plants" in response.json()


def test_plant_catalog_contains_only_supported_species(client: TestClient) -> None:
    response = client.get("/api/v1/plants")
    assert response.status_code == 200
    assert len(response.json()) == 14
    assert {item["id"] for item in response.json()} == {
        "Apple", "Bell pepper", "Blueberry", "Cherry", "Corn", "Grape", "Orange",
        "Peach", "Potato", "Raspberry", "Soybean", "Squash",
        "Strawberry", "Tomato",
    }


def test_canonical_class_catalog_matches_model_registry(client: TestClient) -> None:
    response = client.get("/api/v1/catalog/classes")
    assert response.status_code == 200
    payload = response.json()
    assert payload["registry_version"] == "plant-disease-v1"
    assert len(payload["classes"]) == len(set(row["canonical_class_id"] for row in payload["classes"]))
    assert all("__" in row["canonical_class_id"] for row in payload["classes"])
    assert [row["class_index"] for row in payload["classes"]] == list(range(len(payload["classes"])))


def test_authenticated_diagnosis_returns_registry_ids_and_history_shape(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    email = "registry-diagnosis-test@example.com"
    auth = client.post("/api/v1/auth/register", json={"email": email, "password": "password123", "name": "Registry Test"})
    if auth.status_code == 409:
        auth = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    token = auth.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    monkeypatch.setattr(main_module, "save_private_image", lambda payload, filename, user_id, category, request_id: f"users/{user_id}/{category}/test.png")

    image = Image.new("RGB", (96, 96), "green")
    pixels = image.load()
    for y in range(96):
        for x in range(96):
            pixels[x, y] = (35 + x % 40, 100 + y % 80, 40)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    response = client.post(
        "/api/v1/diagnoses",
        data={"expected_species": "Tomato"},
        files={"file": ("leaf.png", buffer.getvalue(), "image/png")},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["diagnosis_id"] == payload["id"]
    assert payload["registry_version"] == "plant-disease-v1"
    assert all("canonical_class_id" in row for row in payload["prediction"]["top_predictions"])
    history = client.get("/api/v1/diagnoses", headers=headers)
    assert history.status_code == 200
    assert history.json()[0]["diagnosis_id"] == payload["diagnosis_id"]
    assert isinstance(history.json()[0]["plant"], dict)


def test_disease_library_has_all_model_classes(client: TestClient) -> None:
    response = client.get("/api/v1/diseases")
    assert response.status_code == 200
    assert len(response.json()) >= 38
    apple_scab = next(row for row in response.json() if row["code"] == "apple_scab")
    assert apple_scab["canonical_class_id"] == "apple__apple_scab"


def test_private_user_data_is_not_visible_cross_user(client: TestClient) -> None:
    first = client.post(
        "/api/v1/auth/register",
        json={"email": "owner-test@example.com", "password": "password123", "name": "Owner"},
    )
    if first.status_code == 409:
        first = client.post(
            "/api/v1/auth/login",
            json={"email": "owner-test@example.com", "password": "password123"},
        )
    owner_token = first.json()["access_token"]

    second = client.post(
        "/api/v1/auth/register",
        json={"email": "other-test@example.com", "password": "password123", "name": "Other"},
    )
    if second.status_code == 409:
        second = client.post(
            "/api/v1/auth/login",
            json={"email": "other-test@example.com", "password": "password123"},
        )
    other_token = second.json()["access_token"]

    created = client.post(
        "/api/v1/my-plants",
        json={"name": "Private Plant", "species": "Tomato"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert created.status_code == 201
    plant_id = created.json()["id"]

    denied = client.get(
        f"/api/v1/my-plants/{plant_id}",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert denied.status_code == 404


def test_catalog_english_and_images(client):
    from app.catalog import CATALOG
    from app.taxonomy import annotate_disease_record, taxonomy
    rows = client.get("/api/v1/diseases").json()
    assert len(rows) == len(CATALOG) == 38
    assert {r["canonical_class_id"] for r in rows} == set(taxonomy()["class_by_id"])
    assert len({r["plant"] for r in rows}) == 14
    for row in rows:
        legacy = {**row, "conditions": "Ẩm ướt", "treatment": "Theo dõi", "name_vi": "Bệnh"}
        display = annotate_disease_record(legacy)
        assert display["name_vi"] == display["vi"]["name"] != display["name"]
        for field in ("name", "plant", "pathogen", "symptoms", "conditions", "treatment", "prevention"):
            assert display[field] and display[field].isascii()
        assert client.get(f"/api/v1/diseases/{row['canonical_class_id']}/sample").status_code == 200


def test_legacy_photo_and_thumbnail(client, monkeypatch):
    def account():
        response = client.post("/api/v1/auth/register", json={
            "name": "Photo", "email": f"{uuid.uuid4()}@example.com", "password": "password123"
        }).json()
        return response["user"]["id"], {"Authorization": "Bearer " + response["access_token"]}
    uid, headers = account()
    _, other = account()
    did = str(uuid.uuid4())
    photo = BytesIO()
    Image.new("RGB", (640, 320), "green").save(photo, "PNG")
    monkeypatch.setattr(main_module, "read_private_image", lambda key: photo.getvalue())
    with connection() as db:
        db.execute("INSERT INTO diagnoses (id,user_id,image_path,plant,disease_code,status,confidence,top_predictions,recommendation,model_version,severity,created_at,note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   (did, uid, f"users/{uid}/diagnoses/old.png", "Apple", "apple_scab", "diagnosed", .8, "[]", "Theo dõi", "test", "low", "2026-01-01", "Cây nhà"))
    url = f"/api/v1/diagnoses/{did}"
    detail = client.get(url, headers=headers).json()
    assert detail["recommendation"].isascii() and detail["note"] == "Cây nhà"
    assert client.get(url + "/image?inline=true", headers=headers).content == photo.getvalue()
    thumb = client.get(url + "/image?thumbnail=true", headers=headers)
    assert Image.open(BytesIO(thumb.content)).size == (160, 80)
    assert thumb.headers["cache-control"] == "private, no-store"
    assert client.get(url + "/image?thumbnail=true", headers=other).status_code in {403, 404}
    assert client.post("/api/v1/my-plants", headers=other, json={
        "name":"Apple", "species":"Apple", "image_path":f"users/{uid}/diagnoses/old.png"}).status_code == 422


def test_no_specific_treatment_for_uncertain_history():
    from app.catalog import history_guidance, RETAKE
    assert history_guidance({"status":"uncertain","canonical_class_id":"apple__apple_scab"}) == {"recommendation": RETAKE}


def test_bilingual_catalog_and_search(client):
    from app.catalog import CATALOG_VI
    plants = client.get("/api/v1/catalog/plants").json()
    assert len({p["name_vi"] for p in plants}) == 14
    assert all(p["id"] == p["name_en"] != p["name_vi"] for p in plants)
    rows = client.get("/api/v1/diseases").json()
    for row in rows:
        vi = CATALOG_VI[row["canonical_class_id"]]
        assert row["vi"] == vi and row["name_vi"] == vi["name"]
        for field in ("plant","symptoms","conditions","treatment","prevention"):
            assert vi[field] and vi[field] != row[field]
    assert len(client.get("/api/v1/diseases", params={"search":"moc suong"}).json()) == 2
    result = client.get("/api/v1/diseases", params={"search":"mốc sương", "plant":"ca chua"}).json()
    assert [row["canonical_class_id"] for row in result] == ["tomato__late_blight"]


def test_translation_files_match_registry():
    from scripts.sync_languages import ROOT, build
    import json
    content = build()
    for client in ("mobile", "frontend"):
        folder = ROOT / client / "src"
        assert json.loads((folder / "languages.json").read_text(encoding="utf-8")) == content
        assert (folder / "language.ts").read_bytes() == (ROOT / "i18n/language.ts").read_bytes()
