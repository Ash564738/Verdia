from __future__ import annotations

import io
import hashlib
import mimetypes
import os
import logging
import secrets
import time
import uuid
import unicodedata
from pathlib import Path
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from typing import Any

from app.config import APP_ENV, LOG_LEVEL, PROJECT_ROOT
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import ImageOps, Image, ImageStat, UnidentifiedImageError
from pydantic import BaseModel, Field

from app.security import create_token, decode_token, hash_password, verify_password
from app.services.diagnosis import DiagnosisService
from app.services.qa import EnglishPlantQA
from app.services.storage import (
    STORAGE_BACKEND,
    check_storage_ready,
    delete_private_image,
    local_image_path,
    presigned_image_url,
    read_private_image,
    save_private_image,
    storage_configuration_errors,
)
from app.catalog import disease_vi, search_text, plant_vi as translated_plant, history_guidance, CATALOG, BY_CODE
from app.taxonomy import annotate_disease_record, supported_plants, taxonomy
from app.storage import DATABASE_URL, connection, decode_json, init_db, row_dict


# File này nối các phần của ứng dụng: nhận request HTTP, kiểm tra dữ liệu,
# gọi service AI, rồi lưu kết quả vào database và ảnh vào storage.
logging.basicConfig(
    level=LOG_LEVEL,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
# boto3/botocore DEBUG logs include signed Authorization headers and signatures.
# Keep third-party transport logs quiet even when application LOG_LEVEL=DEBUG.
for noisy_logger in ("botocore", "boto3", "urllib3"):
    logging.getLogger(noisy_logger).setLevel(logging.WARNING)
logger = logging.getLogger("smart-plant-care")
log_dir = PROJECT_ROOT / "data" / "logs"
log_dir.mkdir(parents=True, exist_ok=True)
log_format = logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s")
root_logger = logging.getLogger()
if not any(getattr(handler, "baseFilename", "").endswith("backend.log") for handler in root_logger.handlers):
    file_handler = RotatingFileHandler(log_dir / "backend.log", maxBytes=10 * 1024 * 1024, backupCount=5, encoding="utf-8")
    file_handler.setFormatter(log_format)
    root_logger.addHandler(file_handler)
diagnosis_logger = logging.getLogger("smart-plant-care.diagnosis")
if not any(getattr(handler, "baseFilename", "").endswith("diagnosis.log") for handler in diagnosis_logger.handlers):
    diagnosis_file_handler = RotatingFileHandler(log_dir / "diagnosis.log", maxBytes=10 * 1024 * 1024, backupCount=5, encoding="utf-8")
    diagnosis_file_handler.setFormatter(log_format)
    diagnosis_logger.addHandler(diagnosis_file_handler)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


class RegisterRequest(BaseModel):
    email: str
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class PasswordResetRequest(BaseModel):
    email: str


class PasswordResetConfirmRequest(BaseModel):
    email: str
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class PlantRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    species: str = Field(min_length=1, max_length=120)
    variety: str | None = None
    started_at: str | None = None
    location: str | None = None
    notes: str | None = None
    image_path: str | None = None


SUPPORTED_PLANT_SPECIES = supported_plants()


class CareRequest(BaseModel):
    plant_id: str | None = None
    kind: str = Field(min_length=1, max_length=80)
    note: str | None = None
    occurred_at: str | None = None


class ReminderRequest(BaseModel):
    plant_id: str | None = None
    kind: str = Field(min_length=1, max_length=80)
    due_at: str
    note: str | None = None


class ReminderCompleteRequest(BaseModel):
    completed: bool = True


class FeedbackRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


class QuestionRequest(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


class DiseaseRequest(BaseModel):
    code: str
    plant: str
    name: str
    name_vi: str
    pathogen: str = ""
    symptoms: str
    conditions: str
    treatment: str
    prevention: str
    image_url: str | None = None


class ModelRequest(BaseModel):
    name: str
    version: str
    architecture: str = "mobilenet_v3_small"
    dataset_version: str = "plantdoc+plantvillage"
    class_count: int = 0
    weights_path: str = "models/plant_health.pt"
    preprocessing_config: dict[str, Any] = {}
    threshold_config: dict[str, Any] = {}
    status: str = "registered"
    metrics: dict[str, Any] = {}


bearer = HTTPBearer(auto_error=False)
diagnosis_service = DiagnosisService()
qa_service = EnglishPlantQA()
password_reset_tokens: dict[str, tuple[str, float]] = {}


@asynccontextmanager
async def lifespan(application: FastAPI):
    # Chạy một lần khi backend khởi động: kiểm tra cấu hình, mở database,
    # kiểm tra nơi lưu ảnh và nạp model trước khi nhận request.
    logger.info("startup_started app_env=%s", APP_ENV)
    configuration_errors = []
    if APP_ENV != "test" and os.getenv("SECRET_KEY", "").strip() in {"", "change-me-in-production"}:
        configuration_errors.append("Set a private SECRET_KEY in the backend environment.")
    if APP_ENV != "test" and not DATABASE_URL:
        configuration_errors.append("DATABASE_URL is missing; configure the PostgreSQL connection string from Supabase Dashboard > Connect")
    elif APP_ENV != "test" and not DATABASE_URL.startswith(("postgresql://", "postgres://")):
        configuration_errors.append("DATABASE_URL must be PostgreSQL; the Supabase HTTPS project/API URL is not a database DSN")
    configuration_errors.extend(storage_configuration_errors())
    if configuration_errors:
        logger.error("startup_configuration_invalid errors=%s", configuration_errors)
        raise RuntimeError("Invalid backend configuration: " + " | ".join(configuration_errors))
    check_storage_ready()
    logger.info("startup_step_started step=database")
    init_db()
    database_provider = "test_sqlite" if APP_ENV == "test" else "supabase_postgres"
    logger.info("startup_step_succeeded step=database backend=%s", database_provider)
    logger.info("startup_step_started step=model")
    diagnosis_service.load()
    application.state.storage_ready = True
    storage_provider = "disabled_test" if APP_ENV == "test" else "supabase_s3"
    logger.info("startup_succeeded database=%s storage=%s model=%s", database_provider, storage_provider, diagnosis_service.model_status)
    yield
    logger.info("shutdown_started")


app = FastAPI(title="Smart Plant Care AI API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", "-")
    logger.exception("unhandled_exception request_id=%s method=%s path=%s exception_type=%s", request_id, request.method, request.url.path, type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "request_id": request_id},
    )


@app.middleware("http")
async def request_logging(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", "").strip()[:100] or getattr(request.state, "request_id", "") or str(uuid.uuid4())
    request.state.request_id = request_id
    started = time.perf_counter()
    logger.info("http_request_started request_id=%s method=%s path=%s", request_id, request.method, request.url.path)
    try:
        response = await call_next(request)
    except Exception:
        logger.exception("http_request_failed request_id=%s method=%s path=%s", request_id, request.method, request.url.path)
        raise
    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    response.headers["X-Request-ID"] = request_id
    logger.info("http_request_completed request_id=%s method=%s path=%s status=%s duration_ms=%s", request_id, request.method, request.url.path, response.status_code, elapsed_ms)
    return response

rate_limits: dict[str, list[float]] = {}


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", "").strip()[:100] or getattr(request.state, "request_id", "") or str(uuid.uuid4())
    request.state.request_id = request_id
    path = request.url.path
    is_diagnosis_upload = request.method == "POST" and path in {
        "/api/v1/diagnose", "/api/v1/diagnoses", "/api/v1/diagnoses/predict",
    }
    protected = (
        path in {"/api/v1/auth/login", "/api/v1/auth/register"}
        or is_diagnosis_upload
    )
    if protected:
        client = request.client.host if request.client else "unknown"
        key = f"{client}:{path}"
        now_time = time.time()
        entries = [timestamp for timestamp in rate_limits.get(key, []) if now_time - timestamp < 60]
        limit = 10 if "/auth/" in path else 30
        if len(entries) >= limit:
            logger.warning("http_request_rejected request_id=%s reason=rate_limit path=%s", request_id, path)
            raise HTTPException(429, "Too many requests. Please wait before retrying.", headers={"X-Request-ID": request_id})
        entries.append(now_time)
        rate_limits[key] = entries
    return await call_next(request)


@app.get("/", include_in_schema=False)
def root() -> dict[str, str]:
    return {"message": "Smart Plant Care AI API", "docs": "/docs", "health": "/health"}


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict[str, Any]:
    if not credentials:
        raise HTTPException(401, "Authentication required")
    try:
        claims = decode_token(credentials.credentials)
    except (ValueError, KeyError, TypeError, UnicodeDecodeError) as exc:
        raise HTTPException(401, "Invalid or expired token") from exc
    with connection() as db:
        user = row_dict(db.execute("SELECT id,email,name,role,is_active,created_at FROM users WHERE id=?", (claims["sub"],)).fetchone())
    if not user or not user["is_active"]:
        raise HTTPException(401, "Account is inactive")
    return user


def admin_user(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    if user["role"] != "ADMIN":
        raise HTTPException(403, "Administrator access required")
    return user


def owned(db: Any, table: str, item_id: str, user_id: str) -> dict[str, Any]:
    row = row_dict(db.execute(f"SELECT * FROM {table} WHERE id=? AND user_id=?", (item_id, user_id)).fetchone())
    if not row:
        raise HTTPException(404, "Resource not found")
    return row


def audit(db: Any, actor_id: str, action: str, target_type: str, target_id: str | None = None, details: dict[str, Any] | None = None) -> None:
    db.execute(
        "INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,details,created_at) VALUES (?,?,?,?,?,?,?)",
        (str(uuid.uuid4()), actor_id, action, target_type, target_id, __import__("json").dumps(details or {}), now()),
    )


def diagnosis_history_payload(row: dict[str, Any]) -> dict[str, Any]:
    classes = taxonomy()
    key = row.get("canonical_class_id")
    if not key and row["status"] in {"healthy", "diagnosed", "disease_detected"}:
        key = BY_CODE.get(row.get("disease_code"))
        if not key:
            candidate = classes["class_by_label"].get(row.get("disease_code"))
            if candidate:
                key = candidate["canonical_class_id"]
        if key:
            row = {**row, "canonical_class_id": key}
    class_item = classes["class_by_id"].get(key)
    top_predictions = row.get("top_predictions", [])
    if isinstance(top_predictions, str):
        top_predictions = decode_json(top_predictions)
    if class_item:
        model_label = class_item["model_label"]
        crop_name, disease_name = DiagnosisService._split_label(model_label)
        disease_name = CATALOG.get(key, {}).get("name", disease_name)
        plant_vi = next((item["name"] for item in SUPPORTED_PLANT_SPECIES if item["plant_id"] == class_item["plant_id"]), crop_name)
    else:
        crop_name, disease_name = row.get("plant", "Unknown"), row.get("disease_code", "Uncertain")
        plant_vi = crop_name
    if row.get("status") in {"uncertain", "unknown_disease", "unsupported_crop"}:
        disease_name = "Unsupported crop" if row["status"] == "unsupported_crop" else "Uncertain"
    return {
        "id": row["id"], "diagnosis_id": row["id"], "status": row["status"],
        "canonical_class_id": row.get("canonical_class_id"),
        "plant_id": row.get("plant_taxonomy_id") or (class_item or {}).get("plant_id"),
        "disease_id": row.get("disease_id") or (class_item or {}).get("disease_id"),
        "registry_version": row.get("registry_version") or taxonomy()["registry_version"],
        "confidence": row["confidence"],
        "model": {"name": "plant-health-classifier", "version": row["model_version"]},
        "plant": {"name": crop_name, "name_vi": translated_plant(crop_name), "plant_id": row.get("plant_taxonomy_id") or (class_item or {}).get("plant_id")},
        "tracked_plant_id": row.get("plant_id"),
        "disease": {
            "code": row["disease_code"], "name": disease_name, "name_vi": disease_vi(key, disease_name, row["status"]),
            "canonical_class_id": row.get("canonical_class_id"),
            "plant_id": row.get("plant_taxonomy_id") or (class_item or {}).get("plant_id"),
            "disease_id": row.get("disease_id") or (class_item or {}).get("disease_id"),
        },
        "prediction": {"status": row["status"], "confidence": row["confidence"], "top_predictions": top_predictions},
        **history_guidance(row), "note": row.get("note"), "severity": row["severity"],
        "created_at": row["created_at"],
    }


@app.get("/health")
def health() -> dict[str, str]:
    # Health chỉ trả OK nếu database trả lời được và model đang sẵn sàng.
    database_backend = "test_sqlite" if APP_ENV == "test" else "supabase_postgres"
    storage_status = "disabled_test" if APP_ENV == "test" else "supabase_s3"
    logger.info("health_check model=%s database=%s storage=%s", diagnosis_service.model_status, database_backend, storage_status)
    with connection() as db:
        db.execute("SELECT 1")
    try:
        diagnosis_service.require_model()
    except RuntimeError as exc:
        logger.error("health_check_unready reason=%s", exc)
        raise HTTPException(503, str(exc)) from exc
    return {"status": "ok", "model": diagnosis_service.model_status, "database": database_backend, "storage": storage_status}


@app.get("/api/v1/model/info")
def model_info() -> dict[str, Any]:
    return diagnosis_service.info()


@app.get("/api/v1/admin/diagnostics")
def runtime_diagnostics(_: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
    with connection() as db:
        db.execute("SELECT 1")
    storage_errors = storage_configuration_errors()
    report = {
        "app_env": APP_ENV,
        "database": {"provider": "test_sqlite" if APP_ENV == "test" else "supabase_postgres", "configured": bool(DATABASE_URL), "connected": True},
        "storage": {"provider": "disabled_test" if APP_ENV == "test" else STORAGE_BACKEND, "configured": not storage_errors, "errors": storage_errors},
        "model": diagnosis_service.info(),
    }
    logger.info("admin_runtime_diagnostics_created database_connected=true storage_configured=%s model_loaded=%s", not storage_errors, diagnosis_service._model is not None)
    return report


@app.post("/api/v1/auth/register", status_code=201)
def register(payload: RegisterRequest) -> dict[str, Any]:
    with connection() as db:
        if db.execute("SELECT 1 FROM users WHERE email=?", (payload.email.lower(),)).fetchone():
            raise HTTPException(409, "Email is already registered")
        user_id = str(uuid.uuid4())
        db.execute("INSERT INTO users VALUES (?,?,?,?,?,?,?)", (user_id, payload.email.lower(), hash_password(payload.password), payload.name, "USER", True, now()))
        audit(db, user_id, "user.registered", "user", user_id)
    logger.info("user_registered user_id=%s email=%s", user_id, payload.email.lower())
    return {"user": {"id": user_id, "email": payload.email.lower(), "name": payload.name, "role": "USER"}, "access_token": create_token(user_id, "USER"), "token_type": "bearer"}


@app.post("/api/v1/auth/login")
def login(payload: LoginRequest) -> dict[str, Any]:
    with connection() as db:
        user = row_dict(db.execute("SELECT * FROM users WHERE email=?", (payload.email.lower(),)).fetchone())
    if not user or not user["is_active"] or not verify_password(payload.password, user["password_hash"]):
        logger.warning("login_failed email=%s", payload.email)
        raise HTTPException(401, "Invalid email or password")
    with connection() as db:
        audit(db, user["id"], "user.logged_in", "user", user["id"])
    logger.info("login_success user_id=%s", user["id"])
    return {"access_token": create_token(user["id"], user["role"]), "refresh_token": create_token(user["id"], user["role"], 604800), "token_type": "bearer"}


@app.post("/api/v1/auth/logout")
def logout(_: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    return {"message": "Logged out"}


@app.post("/api/v1/auth/refresh")
def refresh(user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    return {"access_token": create_token(user["id"], user["role"]), "token_type": "bearer"}


@app.get("/api/v1/auth/me")
def me(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return user


@app.put("/api/v1/auth/me")
def update_me(payload: ProfileUpdate, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        db.execute("UPDATE users SET name=? WHERE id=?", (payload.name, user["id"]))
        audit(db, user["id"], "user.profile_updated", "user", user["id"])
    return {**user, "name": payload.name}


@app.put("/api/v1/auth/password")
def change_password(payload: PasswordChangeRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    with connection() as db:
        account = row_dict(db.execute("SELECT password_hash FROM users WHERE id=?", (user["id"],)).fetchone())
        if not account or not verify_password(payload.current_password, account["password_hash"]):
            raise HTTPException(400, "Current password is incorrect")
        db.execute("UPDATE users SET password_hash=? WHERE id=?", (hash_password(payload.new_password), user["id"]))
        audit(db, user["id"], "user.password_changed", "user", user["id"])
    return {"message": "Password changed"}


@app.post("/api/v1/auth/forgot-password")
def forgot_password(payload: PasswordResetRequest) -> dict[str, str]:
    token = secrets.token_urlsafe(32)
    with connection() as db:
        user = db.execute("SELECT id FROM users WHERE email=?", (payload.email.lower(),)).fetchone()
    if user:
        password_reset_tokens[payload.email.lower()] = (token, time.time() + 900)
        return {"message": "Password reset token created", "reset_token": token}
    return {"message": "If the account exists, password reset instructions will be sent"}


@app.post("/api/v1/auth/reset-password")
def reset_password(payload: PasswordResetConfirmRequest) -> dict[str, str]:
    reset = password_reset_tokens.pop(payload.email.lower(), None)
    if not reset or reset[1] < time.time() or not secrets.compare_digest(reset[0], payload.token):
        raise HTTPException(400, "Reset token is invalid or expired")
    with connection() as db:
        user = row_dict(db.execute("SELECT id FROM users WHERE email=?", (payload.email.lower(),)).fetchone())
        if not user:
            raise HTTPException(404, "Account not found")
        db.execute("UPDATE users SET password_hash=? WHERE id=?", (hash_password(payload.new_password), user["id"]))
        audit(db, user["id"], "user.password_reset", "user", user["id"])
    return {"message": "Password reset"}


@app.get("/api/v1/catalog/plants")
@app.get("/api/v1/plants")
def plants_catalog() -> list[dict[str, Any]]:
    return SUPPORTED_PLANT_SPECIES


@app.get("/api/v1/catalog/classes")
def classes_catalog() -> dict[str, Any]:
    active = taxonomy()
    return {
        "registry_version": active["registry_version"],
        "classes": [
            {**row, "class_index": int(row["class_index"])}
            for row in active["classes"]
        ],
    }


@app.get("/api/v1/plants/{plant_id}")
def plant_catalog_detail(plant_id: str) -> dict[str, Any]:
    item = next((p for p in plants_catalog() if p["id"].lower() == plant_id.lower() or p["name"].lower() == plant_id.lower()), None)
    if not item:
        raise HTTPException(404, "Plant type not found")
    return item


@app.post("/api/v1/my-plants", status_code=201)
def create_plant(payload: PlantRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    allowed = {item["id"].lower() for item in SUPPORTED_PLANT_SPECIES}
    if payload.species.lower() not in allowed:
        raise HTTPException(422, "Select a supported plant species.")
    if payload.image_path:
        raise HTTPException(422, "Use the plant photo upload endpoint.")
    item_id = str(uuid.uuid4())
    with connection() as db:
        db.execute("INSERT INTO plants VALUES (?,?,?,?,?,?,?,?,?,?,?)", (item_id, user["id"], payload.name, payload.species, payload.variety, payload.started_at, payload.location, payload.notes, payload.image_path, "active", now()))
        audit(db, user["id"], "plant.created", "plant", item_id)
    return {"id": item_id, "user_id": user["id"], **payload.model_dump(), "status": "active"}


@app.get("/api/v1/my-plants")
def list_plants(user: dict[str, Any] = Depends(current_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(row) for row in db.execute("SELECT * FROM plants WHERE user_id=? ORDER BY created_at DESC", (user["id"],))]


@app.get("/api/v1/my-plants/{plant_id}")
def get_plant(plant_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        return owned(db, "plants", plant_id, user["id"])


@app.put("/api/v1/my-plants/{plant_id}")
def update_plant(plant_id: str, payload: PlantRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    allowed = {item["id"].lower() for item in SUPPORTED_PLANT_SPECIES}
    if payload.species.lower() not in allowed:
        raise HTTPException(422, "Select a supported plant species.")
    with connection() as db:
        plant = owned(db, "plants", plant_id, user["id"])
        if payload.image_path and payload.image_path != plant["image_path"]:
            raise HTTPException(422, "Use the plant photo upload endpoint.")
        db.execute("UPDATE plants SET name=?,species=?,variety=?,started_at=?,location=?,notes=? WHERE id=?",
                   (payload.name, payload.species, payload.variety, payload.started_at, payload.location, payload.notes, plant_id))
        audit(db, user["id"], "plant.updated", "plant", plant_id)
        return owned(db, "plants", plant_id, user["id"])


@app.delete("/api/v1/my-plants/{plant_id}")
def delete_plant(plant_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    with connection() as db:
        owned(db, "plants", plant_id, user["id"])
        db.execute("DELETE FROM plants WHERE id=?", (plant_id,))
        audit(db, user["id"], "plant.deleted", "plant", plant_id)
    return {"message": "Plant deleted"}


@app.post("/api/v1/my-plants/{plant_id}/image")
async def upload_plant_image(request: Request, plant_id: str, file: UploadFile = File(...), user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    request_id = request.state.request_id
    logger.info("plant_image_upload_received request_id=%s user_id=%s content_type=%s", request_id, user["id"], file.content_type)
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        logger.warning("plant_image_upload_rejected request_id=%s reason=unsupported_content_type content_type=%s", request_id, file.content_type)
        raise HTTPException(415, "Only JPEG, PNG, and WebP images are supported")
    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        logger.warning("plant_image_upload_rejected request_id=%s reason=file_too_large bytes=%s", request_id, len(payload))
        raise HTTPException(413, "Image must be smaller than 10 MB")
    validate_image(payload, request_id)
    with connection() as db:
        owned(db, "plants", plant_id, user["id"])
    key = save_private_image(payload, file.filename, user["id"], f"plants/{plant_id}", request_id)
    try:
        with connection() as db:
            db.execute("UPDATE plants SET image_path=? WHERE id=?", (key, plant_id))
            audit(db, user["id"], "plant.image_uploaded", "plant", plant_id)
    except Exception:
        logger.exception("plant_image_database_save_failed request_id=%s user_id=%s plant_id=%s", request_id, user["id"], plant_id)
        delete_private_image(key, request_id=request_id)
        raise
    logger.info("plant_image_upload_completed request_id=%s user_id=%s plant_id=%s sha256=%s bytes=%s", request_id, user["id"], plant_id, hashlib.sha256(payload).hexdigest(), len(payload))
    return {"storage_key": key}


@app.get("/api/v1/my-plants/{plant_id}/image")
def plant_image(plant_id: str, inline: bool = Query(False), user: dict[str, Any] = Depends(current_user)) -> Response:
    with connection() as db:
        plant = owned(db, "plants", plant_id, user["id"])
    key = plant.get("image_path")
    if not key or not key.startswith(f"users/{user['id']}/plants/{plant_id}/"):
        raise HTTPException(404, "Plant image not found")
    if inline:
        return Response(
            content=read_private_image(key),
            media_type=mimetypes.guess_type(key)[0] or "application/octet-stream",
            headers={"Cache-Control": "private, no-store"},
        )
    local_path = local_image_path(key)
    if local_path:
        return FileResponse(local_path)
    signed = presigned_image_url(key)
    if signed:
        return RedirectResponse(signed)
    raise HTTPException(404, "Private image storage is unavailable")


def validate_image(payload: bytes, request_id: str = "-") -> Image.Image:
    """Đọc và kiểm tra ảnh upload trước khi chuyển cho model.

    Hàm này chặn file hỏng, ảnh quá nhỏ, quá tối hoặc gần như một màu.
    Tỷ lệ màu xanh chỉ dùng ghi log kiểm tra; nó không quyết định bệnh.
    """
    logger.info("image_validation_started request_id=%s bytes=%s sha256=%s", request_id, len(payload), hashlib.sha256(payload).hexdigest())
    try:
        # verify() kiểm tra file ảnh có đọc được không; sau đó mở lại để chuyển RGB.
        image = Image.open(io.BytesIO(payload))
        source_mode = image.mode
        image.verify()
        image = Image.open(io.BytesIO(payload)).convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        logger.exception("image_validation_failed request_id=%s reason=decode_error", request_id)
        raise HTTPException(400, "The uploaded file is not a valid image") from exc
    if image.width < 32 or image.height < 32:
        logger.warning("image_validation_failed request_id=%s reason=dimensions width=%s height=%s", request_id, image.width, image.height)
        raise HTTPException(400, "Image dimensions must be at least 32x32 pixels")
    stats = ImageStat.Stat(image)
    # Ảnh quá tối hoặc quá phẳng thường không đủ thông tin để nhận dạng tốt.
    if max(stats.mean) < 15:
        logger.warning("image_validation_failed request_id=%s reason=too_dark channel_means=%s", request_id, [round(value, 2) for value in stats.mean])
        raise HTTPException(422, "Image is too dark; please take another photo")
    if max(stats.var) < 80:
        logger.warning("image_validation_failed request_id=%s reason=low_variance channel_variances=%s", request_id, [round(value, 2) for value in stats.var])
        raise HTTPException(422, "Image appears too blurry or uniform; please take another photo")
    pixels = image.resize((64, 64)).getdata()
    # Chỉ ghi nhận tỷ lệ pixel xanh phục vụ chẩn đoán log, không dùng làm nhãn.
    green_pixels = sum(1 for r, g, b in pixels if g > r * 1.05 and g > b * 1.05)
    green_ratio = green_pixels / 4096
    logger.info("image_validation_succeeded request_id=%s width=%s height=%s source_mode=%s normalized_mode=RGB mean=%s variance=%s green_ratio_diagnostic_only=%.4f", request_id, image.width, image.height, source_mode, [round(value, 2) for value in stats.mean], [round(value, 2) for value in stats.var], green_ratio)
    return image




@app.post("/api/v1/diagnose")
async def diagnose(request: Request, file: UploadFile = File(...), user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    # Endpoint chỉ dự đoán và trả kết quả; không lưu ảnh/kết quả vào lịch sử.
    request_id = request.state.request_id
    logger.info("diagnosis_request_received request_id=%s user_id=%s mode=stateless content_type=%s", request_id, user["id"], file.content_type)
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Only JPEG, PNG, and WebP images are supported")
    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(413, "Image must be smaller than 10 MB")
    image = validate_image(payload, request_id)
    try:
        # Không cho phép giả lập kết quả nếu model chưa nạp hoặc checkpoint lỗi.
        diagnosis_service.require_model()
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    result = diagnosis_service.predict(image, request_id=request_id)
    return {"filename": file.filename, **result}


@app.post("/api/v1/diagnoses")
@app.post("/api/v1/diagnoses/predict")
async def predict(request: Request, file: UploadFile = File(...), plant_id: str | None = None, expected_species: str | None = Form(None), note: str | None = Form(None), user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    # Endpoint này vừa dự đoán, vừa lưu ảnh riêng tư và kết quả vào lịch sử.
    request_id = request.state.request_id
    logger.info("diagnosis_request_received request_id=%s user_id=%s plant_id=%s content_type=%s", request_id, user["id"], plant_id or "none", file.content_type)
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        logger.warning("diagnosis_request_rejected request_id=%s reason=unsupported_content_type content_type=%s", request_id, file.content_type)
        raise HTTPException(415, "Only JPEG, PNG, and WebP images are supported")
    payload = await file.read()
    if len(payload) > 10 * 1024 * 1024:
        logger.warning("diagnosis_request_rejected request_id=%s reason=file_too_large bytes=%s", request_id, len(payload))
        raise HTTPException(413, "Image must be smaller than 10 MB")
    image = validate_image(payload, request_id)
    if plant_id:
        # Nếu chẩn đoán gắn với một cây đã lưu, chỉ chủ sở hữu mới được dùng cây đó.
        # Loài cây đã lưu sẽ làm ngữ cảnh cho bước xếp hạng dự đoán.
        with connection() as db:
            plant_record = owned(db, "plants", plant_id, user["id"])
        if expected_species and expected_species.lower() != plant_record["species"].lower():
            raise HTTPException(422, "Selected crop conflicts with the species of the linked plant")
        expected_species = plant_record["species"]
    try:
        diagnosis_service.require_model()
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    logger.info("diagnosis_inference_started request_id=%s user_id=%s sha256=%s bytes=%s", request_id, user["id"], hashlib.sha256(payload).hexdigest(), len(payload))
    logger.info("diagnosis_crop_context request_id=%s selected_species=%s linked_plant_id=%s", request_id, expected_species or "automatic", plant_id or "none")
    # Gọi model trước khi lưu: kết quả trả về chứa lớp, confidence và trạng thái.
    result = diagnosis_service.predict(image, request_id=request_id, expected_species=expected_species)
    logger.info("diagnosis_inference_finished request_id=%s model=%s status=%s confidence=%.6f diagnosis=%s top_k=%s", request_id, result.get("model", {}).get("name"), result.get("status"), result.get("confidence", 0.0), result.get("diagnosis"), result.get("prediction", {}).get("top_predictions", []))
    saved_image = save_private_image(payload, file.filename, user["id"], "diagnoses", request_id)
    diagnosis_id = str(uuid.uuid4())
    try:
        # Lưu kết quả và các lựa chọn top predictions vào PostgreSQL.
        with connection() as db:
            if plant_id:
                owned(db, "plants", plant_id, user["id"])
            prediction = result.get("prediction") or {}
            top_predictions = prediction.get("top_predictions", [])
            db.execute(
                "INSERT INTO diagnoses (id,user_id,plant_id,filename,image_path,plant,disease_code,status,confidence,top_predictions,recommendation,model_version,severity,note,created_at,canonical_class_id,plant_taxonomy_id,disease_id,registry_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    diagnosis_id, user["id"], plant_id, file.filename, saved_image,
                    result["plant"]["name"], result["disease"]["code"], result["status"],
                    float(prediction.get("confidence", result["confidence"])),
                    __import__("json").dumps(top_predictions), result["recommendation"],
                    result["model"]["version"], result["severity"], note, now(),
                    result.get("canonical_class_id"), result.get("plant_id"), result.get("disease_id"), result.get("registry_version"),
                ),
            )
            db.execute(
                "INSERT INTO diagnosis_images (id,diagnosis_id,user_id,storage_key,filename,created_at) VALUES (?,?,?,?,?,?)",
                (str(uuid.uuid4()), diagnosis_id, user["id"], saved_image, file.filename, now()),
            )
            for rank, item in enumerate(top_predictions, start=1):
                db.execute(
                    "INSERT INTO scan_predictions (id,diagnosis_id,class_code,class_name,confidence,rank,created_at) VALUES (?,?,?,?,?,?,?)",
                    (str(uuid.uuid4()), diagnosis_id, item["class"], item["class"], float(item["confidence"]), rank, now()),
                )
            audit(db, user["id"], "diagnosis.created", "diagnosis", diagnosis_id, {
                "status": result["status"],
                "model_version": result["model"]["version"],
            })
    except Exception:
        # Nếu lưu database thất bại sau khi ảnh đã upload, xóa ảnh để tránh
        # tạo file mồ côi không còn bản ghi chẩn đoán tham chiếu tới.
        logger.exception("diagnosis_database_save_failed request_id=%s diagnosis_id=%s user_id=%s", request_id, diagnosis_id, user["id"])
        delete_private_image(saved_image, request_id=request_id)
        raise
    logger.info("diagnosis_request_completed request_id=%s diagnosis_id=%s user_id=%s storage=supabase_s3 database=supabase_postgres", request_id, diagnosis_id, user["id"])
    return {"id": diagnosis_id, "diagnosis_id": diagnosis_id, **result, "created_at": now()}


@app.get("/api/v1/diagnoses")
def list_diagnoses(status: str | None = None, plant_id: str | None = None, user: dict[str, Any] = Depends(current_user)) -> list[dict[str, Any]]:
    query, params = "SELECT * FROM diagnoses WHERE user_id=?", [user["id"]]
    if status:
        query += " AND status=?"; params.append(status)
    if plant_id:
        query += " AND plant_id=?"; params.append(plant_id)
    query += " ORDER BY created_at DESC"
    with connection() as db:
        rows = [dict(row) for row in db.execute(query, params)]
    return [diagnosis_history_payload(row) for row in rows]


@app.get("/api/v1/diagnoses/{diagnosis_id}")
def diagnosis_detail(diagnosis_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        row = owned(db, "diagnoses", diagnosis_id, user["id"])
    return diagnosis_history_payload(row)


@app.get("/api/v1/diagnoses/{diagnosis_id}/image")
def diagnosis_image(diagnosis_id: str, thumbnail: bool = Query(False), inline: bool = Query(False), user: dict[str, Any] = Depends(current_user)) -> Response:
    with connection() as db:
        diagnosis = owned(db, "diagnoses", diagnosis_id, user["id"])
        image = row_dict(db.execute(
            "SELECT storage_key,filename FROM diagnosis_images WHERE diagnosis_id=? AND user_id=?",
            (diagnosis_id, user["id"]),
        ).fetchone())
    if not image and diagnosis.get("image_path"):
        image = {"storage_key": diagnosis["image_path"], "filename": diagnosis.get("filename")}
    if not image or not image["storage_key"].startswith(f"users/{user['id']}/diagnoses/"):
        raise HTTPException(404, "Diagnosis image not found")
    key = image["storage_key"]
    if inline or thumbnail:
        try:
            payload = read_private_image(key)
        except RuntimeError as exc:
            raise HTTPException(503, "Could not retrieve the saved photo.") from exc
        media = mimetypes.guess_type(image.get("filename") or key)[0]
        if thumbnail:
            try:
                with Image.open(io.BytesIO(payload)) as source:
                    source.thumbnail((160, 160))
                    output = io.BytesIO()
                    ImageOps.exif_transpose(source).convert("RGB").save(output, "JPEG", quality=82)
                    payload, media = output.getvalue(), "image/jpeg"
            except (ValueError, OSError) as exc:
                raise HTTPException(422, "Photo preview unavailable.") from exc
        elif payload.startswith(b"\xff\xd8"):
            media = "image/jpeg"
        elif payload.startswith(b"\x89PNG"):
            media = "image/png"
        elif payload[8:12] == b"WEBP":
            media = "image/webp"
        return Response(content=payload, media_type=media if media in {"image/png", "image/webp", "image/jpeg"} else "application/octet-stream",
                        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
    local_path = local_image_path(key)
    if local_path:
        return FileResponse(local_path)
    signed = presigned_image_url(key)
    if signed:
        return RedirectResponse(signed)
    raise HTTPException(404, "Private image storage is unavailable")


@app.delete("/api/v1/diagnoses/{diagnosis_id}")
def delete_diagnosis(diagnosis_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    with connection() as db:
        owned(db, "diagnoses", diagnosis_id, user["id"])
        image_rows = [dict(row) for row in db.execute("SELECT storage_key FROM diagnosis_images WHERE diagnosis_id=? AND user_id=?", (diagnosis_id, user["id"]))]
        db.execute("DELETE FROM scan_predictions WHERE diagnosis_id=?", (diagnosis_id,))
        db.execute("DELETE FROM diagnosis_images WHERE diagnosis_id=? AND user_id=?", (diagnosis_id, user["id"]))
        db.execute("DELETE FROM diagnoses WHERE id=?", (diagnosis_id,))
        audit(db, user["id"], "diagnosis.deleted", "diagnosis", diagnosis_id)
    for row in image_rows:
        delete_private_image(row["storage_key"])
    return {"message": "Diagnosis deleted"}


@app.post("/api/v1/diagnoses/{diagnosis_id}/feedback", status_code=201)
def add_feedback(diagnosis_id: str, payload: FeedbackRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        owned(db, "diagnoses", diagnosis_id, user["id"])
        item_id = str(uuid.uuid4())
        db.execute("INSERT INTO feedback VALUES (?,?,?,?,?,?)", (item_id, user["id"], diagnosis_id, payload.rating, payload.comment, now()))
        audit(db, user["id"], "diagnosis.feedback_submitted", "diagnosis", diagnosis_id, {"rating": payload.rating})
    return {"id": item_id, **payload.model_dump()}


@app.get("/api/v1/diagnoses/{diagnosis_id}/explanation")
def diagnosis_explanation(diagnosis_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        row = owned(db, "diagnoses", diagnosis_id, user["id"])
        image_row = row_dict(db.execute(
            "SELECT storage_key FROM diagnosis_images WHERE diagnosis_id=? AND user_id=?",
            (diagnosis_id, user["id"]),
        ).fetchone())
    class_item = taxonomy()["class_by_id"].get(row.get("canonical_class_id") or "")
    if row["status"] in {"unsupported_crop", "uncertain", "unknown_disease"} or not class_item:
        return {
            "available": False,
            "method": "not_available",
            "message": "A heatmap requires a confident prediction.",
        }
    if not image_row:
        raise HTTPException(404, "Private diagnosis image not found")
    try:
        payload = read_private_image(image_row["storage_key"])
        with Image.open(io.BytesIO(payload)) as image:
            heatmap = diagnosis_service.explain(image.convert("RGB"), int(class_item["class_index"]))
        return heatmap
    except Exception as exc:
        logger.exception("diagnosis_explanation_failed diagnosis_id=%s user_id=%s", diagnosis_id, user["id"])
        raise HTTPException(503, "Could not generate explanation for this diagnosis") from exc


@app.get("/api/v1/diseases")
def diseases(search: str | None = None, plant: str | None = None, _: dict[str, Any] | None = Depends(lambda: None)) -> list[dict[str, Any]]:
    with connection() as db:
        rows = [dict(r) for r in db.execute("SELECT * FROM diseases ORDER BY name")]
    if any(r["code"] == "orange_citrus_greening" for r in rows):
        rows = [r for r in rows if r["code"] != "orange_hlb"]
    rows = [annotate_disease_record(row) for row in rows]
    if search:
        rows = [r for r in rows if search_text(search) in search_text(
            " ".join((r["name"], r["code"], r["plant"], r["pathogen"] or "",
                      r["name_vi"], translated_plant(r["plant"]))))]
    if plant:
        aliases = {
            "pepper": {"pepper", "pepper, bell", "bell pepper"},
            "corn": {"corn", "corn (maize)"},
            "orange": {"orange"},
        }
        wanted = aliases.get(plant.lower(), {plant.lower()})
        rows = [
            r for r in rows
            if r["plant"].lower() in wanted
            or plant.lower() in r["plant"].lower()
            or search_text(plant) == search_text(translated_plant(r["plant"]))
        ]
    return rows


@app.get("/api/v1/diseases/search")
def disease_search(q: str = Query(min_length=1)) -> list[dict[str, Any]]:
    return diseases(search=q)


@app.get("/api/v1/diseases/by-plant/{plant_id}")
def diseases_by_plant(plant_id: str) -> list[dict[str, Any]]:
    return diseases(plant=plant_id)


@app.get("/api/v1/diseases/{canonical_class_id}/sample")
def disease_sample(canonical_class_id: str) -> Response:
    if canonical_class_id not in taxonomy()["class_by_id"]:
        raise HTTPException(404, "Disease sample not found")
    image_path = PROJECT_ROOT / "frontend" / "public" / "disease-samples" / f"{canonical_class_id}.webp"
    if not image_path.is_file():
        raise HTTPException(404, "Disease sample not found")
    return FileResponse(
        image_path,
        media_type="image/webp",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/api/v1/diseases/{disease_id}")
def disease_detail(disease_id: str) -> dict[str, Any]:
    with connection() as db:
        row = row_dict(db.execute("SELECT * FROM diseases WHERE id=? OR code=?", (disease_id, disease_id)).fetchone())
    if not row:
        raise HTTPException(404, "Disease not found")
    return annotate_disease_record(row)


def analytics_for(user_id: str) -> dict[str, Any]:
    with connection() as db:
        count_row = db.execute("SELECT COUNT(*) AS count FROM plants WHERE user_id=?", (user_id,)).fetchone()
        total_plants = count_row["count"]
        rows = [dict(r) for r in db.execute("SELECT * FROM diagnoses WHERE user_id=? ORDER BY created_at DESC", (user_id,))]
    healthy = sum(r["status"] == "healthy" for r in rows)
    return {"total_plants": total_plants, "total_predictions": len(rows), "healthy_plants": healthy, "diseased_plants": sum(r["status"] in {"diagnosed", "disease_detected"} for r in rows), "recent_diagnoses": [diagnosis_history_payload(row) for row in rows[:10]], "class_distribution": {k: sum(x["canonical_class_id"] == k for x in rows) for k in sorted({x["canonical_class_id"] for x in rows if x.get("canonical_class_id")})}}


@app.get("/api/v1/analytics")
def analytics_legacy() -> dict[str, Any]:
    return diagnosis_service.analytics()


@app.get("/api/v1/analytics/dashboard")
def dashboard(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return analytics_for(user["id"])


@app.get("/api/v1/analytics/plant/{plant_id}")
def plant_analytics(plant_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        owned(db, "plants", plant_id, user["id"])
    rows = [r for r in list_diagnoses(user=user) if r["plant_id"] == plant_id]
    return {"plant_id": plant_id, "scans": rows, "trend": [{"date": r["created_at"], "confidence": r["confidence"], "severity": r["severity"]} for r in rows]}


@app.get("/api/v1/analytics/history/{plant_id}")
def history(plant_id: str, user: dict[str, Any] = Depends(current_user)) -> list[dict[str, Any]]:
    return plant_analytics(plant_id, user)["trend"]


@app.get("/api/v1/analytics/disease-distribution")
def disease_distribution(user: dict[str, Any] = Depends(current_user)) -> dict[str, int]:
    return analytics_for(user["id"])["class_distribution"]


@app.post("/api/v1/care-logs", status_code=201)
def create_care(payload: CareRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    item_id = str(uuid.uuid4())
    with connection() as db:
        if payload.plant_id: owned(db, "plants", payload.plant_id, user["id"])
        db.execute(
            "INSERT INTO care_logs (id,user_id,plant_id,kind,note,occurred_at,created_at) VALUES (?,?,?,?,?,?,?)",
            (item_id, user["id"], payload.plant_id, payload.kind, payload.note, payload.occurred_at or now(), now()),
        )
        audit(db, user["id"], "care_log.created", "care_log", item_id)
    return {"id": item_id, **payload.model_dump(), "occurred_at": payload.occurred_at or now()}


@app.get("/api/v1/care-logs")
def list_care(user: dict[str, Any] = Depends(current_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM care_logs WHERE user_id=? ORDER BY occurred_at DESC", (user["id"],))]


@app.put("/api/v1/care-logs/{care_id}")
def update_care(care_id: str, payload: CareRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        row = row_dict(db.execute("SELECT id FROM care_logs WHERE id=? AND user_id=?", (care_id, user["id"])).fetchone())
        if not row:
            raise HTTPException(404, "Care log not found")
        if payload.plant_id:
            owned(db, "plants", payload.plant_id, user["id"])
        db.execute(
            "UPDATE care_logs SET plant_id=?,kind=?,note=?,occurred_at=? WHERE id=?",
            (payload.plant_id, payload.kind, payload.note, payload.occurred_at or now(), care_id),
        )
        audit(db, user["id"], "care_log.updated", "care_log", care_id)
        return row_dict(db.execute("SELECT * FROM care_logs WHERE id=?", (care_id,)).fetchone())


@app.delete("/api/v1/care-logs/{care_id}")
def delete_care(care_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    with connection() as db:
        row = row_dict(db.execute("SELECT id FROM care_logs WHERE id=? AND user_id=?", (care_id, user["id"])).fetchone())
        if not row:
            raise HTTPException(404, "Care log not found")
        db.execute("DELETE FROM care_logs WHERE id=?", (care_id,))
        audit(db, user["id"], "care_log.deleted", "care_log", care_id)
    return {"message": "Care log deleted"}


@app.post("/api/v1/reminders", status_code=201)
def create_reminder(payload: ReminderRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    item_id = str(uuid.uuid4())
    with connection() as db:
        if payload.plant_id: owned(db, "plants", payload.plant_id, user["id"])
        db.execute("INSERT INTO reminders VALUES (?,?,?,?,?,?,?,?)", (item_id, user["id"], payload.plant_id, payload.kind, payload.due_at, payload.note, False, now()))
        audit(db, user["id"], "reminder.created", "reminder", item_id)
    return {"id": item_id, **payload.model_dump(), "completed": False}


@app.get("/api/v1/reminders")
def list_reminders(user: dict[str, Any] = Depends(current_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM reminders WHERE user_id=? ORDER BY due_at", (user["id"],))]


@app.put("/api/v1/reminders/{reminder_id}")
def update_reminder(reminder_id: str, payload: ReminderRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        owned(db, "reminders", reminder_id, user["id"])
        if payload.plant_id:
            owned(db, "plants", payload.plant_id, user["id"])
        db.execute(
            "UPDATE reminders SET plant_id=?,kind=?,due_at=?,note=? WHERE id=?",
            (payload.plant_id, payload.kind, payload.due_at, payload.note, reminder_id),
        )
        audit(db, user["id"], "reminder.updated", "reminder", reminder_id)
        return row_dict(db.execute("SELECT * FROM reminders WHERE id=?", (reminder_id,)).fetchone())


@app.post("/api/v1/reminders/{reminder_id}/complete")
def complete_reminder(reminder_id: str, payload: ReminderCompleteRequest, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    with connection() as db:
        owned(db, "reminders", reminder_id, user["id"])
        db.execute("UPDATE reminders SET completed=? WHERE id=?", (payload.completed, reminder_id))
        audit(db, user["id"], "reminder.completion_updated", "reminder", reminder_id, {"completed": payload.completed})
        return row_dict(db.execute("SELECT * FROM reminders WHERE id=?", (reminder_id,)).fetchone())


@app.delete("/api/v1/reminders/{reminder_id}")
def delete_reminder(reminder_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    with connection() as db:
        row = owned(db, "reminders", reminder_id, user["id"])
        db.execute("DELETE FROM reminders WHERE id=?", (row["id"],))
        audit(db, user["id"], "reminder.deleted", "reminder", reminder_id)
    return {"message": "Reminder deleted"}


@app.get("/api/v1/notifications")
def list_notifications(user: dict[str, Any] = Depends(current_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC", (user["id"],))]


@app.post("/api/v1/notifications/{notification_id}/read")
def read_notification(notification_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, str]:
    with connection() as db:
        row = row_dict(db.execute("SELECT id FROM notifications WHERE id=? AND user_id=?", (notification_id, user["id"])).fetchone())
        if not row:
            raise HTTPException(404, "Notification not found")
        db.execute("UPDATE notifications SET is_read=? WHERE id=?", (True, notification_id))
        audit(db, user["id"], "notification.read", "notification", notification_id)
    return {"message": "Notification marked as read"}


@app.get("/api/v1/reports/plant/{plant_id}.pdf")
def plant_report(plant_id: str, user: dict[str, Any] = Depends(current_user)) -> Response:
    plant = get_plant(plant_id, user)
    rows = plant_analytics(plant_id, user)["scans"]
    with connection() as db:
        care_rows = [dict(row) for row in db.execute(
            "SELECT kind,note,occurred_at FROM care_logs WHERE user_id=? AND plant_id=? ORDER BY occurred_at DESC",
            (user["id"], plant_id),
        )]
    lines = [
        "SMART PLANT CARE AI - PLANT HEALTH REPORT",
        f"Plant: {plant['name']} ({plant['species']})",
        f"Location: {plant.get('location') or 'Not provided'}",
        f"Monitoring since: {plant.get('started_at') or 'Not provided'}",
        f"Generated: {now()}",
        "",
        f"Total AI checks: {len(rows)}",
        f"Healthy checks: {sum(row['status'] == 'healthy' for row in rows)}",
        f"Checks needing review: {sum(row['status'] in {'uncertain', 'unsupported_crop'} for row in rows)}",
        f"Care activities recorded: {len(care_rows)}",
        "",
        "DIAGNOSIS HISTORY",
    ]
    for row in rows:
        lines.append(f"{row.get('created_at', '')} | {row.get('disease_code', '')} | {row.get('status', '')} | confidence {float(row.get('confidence') or 0):.1%}")
    lines.extend(["", "CARE JOURNAL"])
    for row in care_rows:
        lines.append(f"{row.get('occurred_at', '')} | {row.get('kind', '')} | {row.get('note') or ''}")
    lines.extend(["", "Note: Image classification does not measure whole-plant health or clinical disease severity."])
    content = make_pdf(lines)
    return Response(content, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="plant-report-{plant_id}.pdf"'})


def make_pdf(lines: list[str]) -> bytes:
    """Build a small, standards-compliant multi-page PDF using built-in Helvetica."""
    normalized = [unicodedata.normalize("NFKD", line).encode("ascii", "ignore").decode("ascii") for line in lines]
    wrapped: list[str] = []
    for line in normalized:
        while len(line) > 92:
            wrapped.append(line[:92])
            line = "  " + line[92:]
        wrapped.append(line)
    page_lines = [wrapped[index:index + 45] for index in range(0, max(1, len(wrapped)), 45)]
    objects: list[bytes] = [b""]
    page_ids = [3 + index * 2 for index in range(len(page_lines))]
    font_id = 3 + len(page_lines) * 2
    objects.append(f"<< /Type /Catalog /Pages 2 0 R >>".encode())
    objects.append(f"<< /Type /Pages /Kids [{' '.join(f'{page_id} 0 R' for page_id in page_ids)}] /Count {len(page_ids)} >>".encode())
    for page_id, content_id, text_lines in zip(page_ids, (page_id + 1 for page_id in page_ids), page_lines):
        commands = ["BT", "/F1 10 Tf", "48 790 Td", "14 TL"]
        for index, line in enumerate(text_lines):
            escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            commands.append(f"({escaped}) Tj")
            if index < len(text_lines) - 1:
                commands.append("T*")
        commands.append("ET")
        stream = "\n".join(commands).encode("latin-1")
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {content_id} 0 R >>".encode())
        objects.append(b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for object_id, body in enumerate(objects[1:], start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{object_id} 0 obj\n".encode() + body + b"\nendobj\n")
    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(objects)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(f"trailer\n<< /Size {len(objects)} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode())
    return bytes(pdf)


@app.get("/api/v1/admin/users")
def admin_users(_: dict[str, Any] = Depends(admin_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT id,email,name,role,is_active,created_at FROM users ORDER BY created_at DESC")]


@app.post("/api/v1/admin/users/{user_id}/lock")
def admin_lock_user(user_id: str, admin: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
    with connection() as db:
        row = row_dict(db.execute("SELECT id,email,name,role,is_active,created_at FROM users WHERE id=?", (user_id,)).fetchone())
        if not row:
            raise HTTPException(404, "User not found")
        db.execute("UPDATE users SET is_active=? WHERE id=?", (not bool(row["is_active"]), user_id))
        audit(db, admin["id"], "user.lock_toggled", "user", user_id, {"is_active": not bool(row["is_active"])})
        row["is_active"] = not bool(row["is_active"])
    return row


@app.get("/api/v1/admin/audit-logs")
def admin_audit_logs(_: dict[str, Any] = Depends(admin_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM audit_logs ORDER BY created_at DESC")]


@app.get("/api/v1/admin/scans")
def admin_scans(_: dict[str, Any] = Depends(admin_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM diagnoses ORDER BY created_at DESC")]


@app.post("/api/v1/admin/diseases", status_code=201)
def admin_create_disease(payload: DiseaseRequest, admin: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
    item_id = str(uuid.uuid4())
    with connection() as db:
        db.execute("INSERT INTO diseases VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (item_id, payload.code, payload.plant, payload.name, payload.name_vi, payload.pathogen, payload.symptoms, payload.conditions, payload.treatment, payload.prevention, payload.image_url, now()))
        audit(db, admin["id"], "disease.created", "disease", item_id)
    return {"id": item_id, **payload.model_dump()}


@app.put("/api/v1/admin/diseases/{disease_id}")
def admin_update_disease(disease_id: str, payload: DiseaseRequest, admin: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
    with connection() as db:
        if not db.execute("SELECT 1 FROM diseases WHERE id=?", (disease_id,)).fetchone(): raise HTTPException(404, "Disease not found")
        db.execute("UPDATE diseases SET code=?,plant=?,name=?,name_vi=?,pathogen=?,symptoms=?,conditions=?,treatment=?,prevention=?,image_url=? WHERE id=?", (*payload.model_dump().values(), disease_id))
        audit(db, admin["id"], "disease.updated", "disease", disease_id)
    return disease_detail(disease_id)


@app.delete("/api/v1/admin/diseases/{disease_id}")
def admin_delete_disease(disease_id: str, admin: dict[str, Any] = Depends(admin_user)) -> dict[str, str]:
    with connection() as db:
        if not db.execute("SELECT 1 FROM diseases WHERE id=?", (disease_id,)).fetchone():
            raise HTTPException(404, "Disease not found")
        db.execute("DELETE FROM diseases WHERE id=?", (disease_id,))
        audit(db, admin["id"], "disease.deleted", "disease", disease_id)
    return {"message": "Disease deleted"}


@app.get("/api/v1/admin/plants")
def admin_plants(_: dict[str, Any] = Depends(admin_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM plants ORDER BY created_at DESC")]


@app.get("/api/v1/admin/models")
def admin_models(_: dict[str, Any] = Depends(admin_user)) -> list[dict[str, Any]]:
    with connection() as db:
        return [dict(r) for r in db.execute("SELECT * FROM model_versions ORDER BY created_at DESC")]


@app.post("/api/v1/admin/models", status_code=201)
def admin_create_model(payload: ModelRequest, admin: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
    item_id = str(uuid.uuid4())
    with connection() as db:
        if payload.status == "active":
            db.execute("UPDATE model_versions SET status='archived' WHERE status='active'")
        db.execute(
            "INSERT INTO model_versions "
            "(id,name,version,status,metrics,created_at,architecture,dataset_version,class_count,weights_path,preprocessing_config,threshold_config) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                item_id, payload.name, payload.version, payload.status,
                __import__("json").dumps(payload.metrics), now(), payload.architecture,
                payload.dataset_version, payload.class_count, payload.weights_path,
                __import__("json").dumps(payload.preprocessing_config),
                __import__("json").dumps(payload.threshold_config),
            ),
        )
        audit(db, admin["id"], "model.registered", "model", item_id, {"version": payload.version})
    return {"id": item_id, **payload.model_dump()}


@app.get("/api/v1/admin/evaluations")
@app.get("/api/v1/admin/model-evaluations")
def admin_evaluations(_: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
    report_path = __import__("pathlib").Path(__file__).parents[1] / "models" / "plant_health.evaluation.json"
    if not report_path.exists():
        raise HTTPException(503, "Model evaluation report is not available; run scripts/evaluate.py first")
    evaluation = __import__("json").loads(report_path.read_text())
    model_info = diagnosis_service.info()
    if (
        evaluation.get("checkpoint_sha256") != model_info.get("checkpoint_sha256")
        or model_info.get("checkpoint_current") is not True
        or evaluation.get("dataset") != "PlantVillage official test"
        or not evaluation.get("confusion_matrix")
        or not evaluation.get("per_class")
    ):
        raise HTTPException(503, "A fresh, detailed PlantVillage test evaluation for the active checkpoint is not available")
    return {
        "metrics": ["accuracy", "top3_accuracy", "macro_precision", "macro_recall", "macro_f1", "weighted_f1"],
        "evaluation": evaluation,
    }


@app.post("/api/v1/qa")
def ask_question(request: QuestionRequest) -> dict[str, Any]:
    return qa_service.answer(request.question)
