from __future__ import annotations

import json
from app.catalog import CATALOG
import os
import logging
import sqlite3
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlsplit

from app.config import APP_ENV

logger = logging.getLogger("smart-plant-care.storage")


DB_PATH = Path(os.getenv("DATABASE_PATH", Path(tempfile.gettempdir()) / f"smart-plant-care-tests-{os.getpid()}.db"))
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()


class PostgresWrapper:
    def __init__(self, connection: Any):
        self.connection = connection

    def execute(self, sql: str, params: Any = ()) -> "PostgresCursor":
        sql = sql.replace("?", "%s")
        sql = sql.replace("datetime('now')", "CURRENT_TIMESTAMP")
        if "INSERT OR IGNORE INTO" in sql:
            sql = sql.replace("INSERT OR IGNORE INTO", "INSERT INTO")
            sql = sql.rstrip().rstrip(";") + " ON CONFLICT DO NOTHING"
        sql = sql.replace("PRAGMA table_info(model_versions)", "SELECT 1")
        cursor = self.connection.cursor()
        cursor.execute(sql, params)
        return PostgresCursor(cursor)

    def executemany(self, sql: str, params: Any) -> "PostgresCursor":
        sql = sql.replace("?", "%s")
        cursor = self.connection.cursor()
        cursor.executemany(sql, params)
        return PostgresCursor(cursor)

    def executescript(self, sql: str) -> None:
        sql = sql.replace("?", "%s").replace("INTEGER NOT NULL DEFAULT", "INTEGER NOT NULL DEFAULT")
        sql = sql.replace("TEXT PRIMARY KEY", "TEXT PRIMARY KEY")
        sql = sql.replace("datetime('now')", "CURRENT_TIMESTAMP")
        with self.connection.cursor() as cursor:
            for statement in sql.split(";"):
                statement = statement.strip()
                if statement:
                    if "INSERT OR IGNORE INTO" in statement:
                        statement = statement.replace("INSERT OR IGNORE INTO", "INSERT INTO")
                        statement += " ON CONFLICT DO NOTHING"
                    cursor.execute(statement)

    def commit(self) -> None:
        self.connection.commit()

    def rollback(self) -> None:
        self.connection.rollback()

    def close(self) -> None:
        self.connection.close()


class PostgresCursor:
    def __init__(self, cursor: Any):
        self.cursor = cursor

    def fetchone(self) -> dict[str, Any] | None:
        if not getattr(self.cursor, "description", None):
            return None
        columns = [column.name for column in self.cursor.description]
        row = self.cursor.fetchone()
        return dict(zip(columns, row)) if row else None

    def fetchall(self) -> list[Any]:
        if not getattr(self.cursor, "description", None):
            return []
        columns = [column.name for column in self.cursor.description]
        return [dict(zip(columns, row)) for row in self.cursor.fetchall()]

    def __iter__(self) -> Iterator[Any]:
        columns = [column.name for column in self.cursor.description]
        for row in self.cursor.fetchall():
            yield dict(zip(columns, row))


@contextmanager
def connection() -> Iterator[Any]:
    started = time.perf_counter()
    if DATABASE_URL:
        if not DATABASE_URL.startswith(("postgresql://", "postgres://")):
            raise RuntimeError("DATABASE_URL must be the PostgreSQL connection string from Supabase Dashboard > Connect")
        db_host = urlsplit(DATABASE_URL).hostname or "unknown"
        logger.info("postgres_connection_started provider=supabase host=%s", db_host)
        try:
            import psycopg
            raw = psycopg.connect(DATABASE_URL, connect_timeout=10, sslmode="require")
            db: Any = PostgresWrapper(raw)
            logger.debug("postgres_connection_opened provider=supabase")
        except Exception as exc:
            message = str(exc).lower()
            if "getaddrinfo failed" in message or "name or service not known" in message or "temporary failure in name resolution" in message:
                logger.exception("postgres_connection_failed provider=supabase cause=dns_resolution host=%s", db_host)
                raise RuntimeError(
                    "Supabase database hostname cannot be resolved from this network. In Supabase Dashboard > Connect, "
                    "copy the Session pooler connection string (or Transaction pooler if that is the available IPv4 option), "
                    "then set DATABASE_URL to that exact URI and restart. Direct db.<project>.supabase.co may be IPv6-only."
                ) from exc
            logger.exception("postgres_connection_failed provider=supabase host=%s", db_host)
            raise RuntimeError("Supabase PostgreSQL connection failed; verify the Dashboard > Connect URI, password, network, and SSL") from exc
    elif APP_ENV == "test":
        import sqlite3

        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(DB_PATH)
        db.row_factory = sqlite3.Row
    else:
        raise RuntimeError("DATABASE_URL is required; local SQLite is disabled for application data")
    try:
        yield db
        db.commit()
        logger.debug("database_transaction_committed backend=%s duration_ms=%.2f", "supabase_postgres" if DATABASE_URL else "test_sqlite", (time.perf_counter() - started) * 1000)
    except Exception:
        try:
            db.rollback()
        except Exception:
            logger.exception("database_rollback_failed backend=%s", "supabase_postgres" if DATABASE_URL else "test_sqlite")
        logger.exception("database_transaction_failed backend=%s duration_ms=%.2f", "supabase_postgres" if DATABASE_URL else "test_sqlite", (time.perf_counter() - started) * 1000)
        raise
    finally:
        db.close()


def init_db() -> None:
    if not DATABASE_URL and APP_ENV != "test":
        raise RuntimeError("DATABASE_URL is required; copy the PostgreSQL connection string from Supabase Dashboard > Connect")
    if DATABASE_URL and not DATABASE_URL.startswith(("postgresql://", "postgres://")):
        raise RuntimeError("DATABASE_URL is an HTTPS API URL; use the PostgreSQL connection string from Supabase Dashboard > Connect")
    logger.info("database_initialization_started backend=%s", "supabase_postgres" if DATABASE_URL else "test_sqlite")
    with connection() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
                name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'USER', is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS plants (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, species TEXT NOT NULL,
                variety TEXT, started_at TEXT, location TEXT, notes TEXT, image_path TEXT,
                status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS diseases (
                id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, plant TEXT NOT NULL, name TEXT NOT NULL,
                name_vi TEXT NOT NULL, pathogen TEXT, symptoms TEXT NOT NULL, conditions TEXT NOT NULL,
                treatment TEXT NOT NULL, prevention TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS diagnoses (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, plant_id TEXT, filename TEXT,
                image_path TEXT, plant TEXT NOT NULL, disease_code TEXT NOT NULL, status TEXT NOT NULL,
                confidence REAL NOT NULL, top_predictions TEXT NOT NULL, recommendation TEXT NOT NULL,
                model_version TEXT NOT NULL, severity TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL,
                canonical_class_id TEXT, plant_taxonomy_id TEXT, disease_id TEXT, registry_version TEXT
            );
            CREATE TABLE IF NOT EXISTS care_logs (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, plant_id TEXT, kind TEXT NOT NULL,
                note TEXT, occurred_at TEXT NOT NULL, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reminders (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, plant_id TEXT, kind TEXT NOT NULL,
                due_at TEXT NOT NULL, note TEXT, completed BOOLEAN NOT NULL DEFAULT FALSE, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS feedback (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, diagnosis_id TEXT NOT NULL,
                rating INTEGER, comment TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS diagnosis_images (
                id TEXT PRIMARY KEY, diagnosis_id TEXT NOT NULL, user_id TEXT NOT NULL,
                storage_key TEXT NOT NULL, filename TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS scan_predictions (
                id TEXT PRIMARY KEY, diagnosis_id TEXT NOT NULL, class_code TEXT NOT NULL,
                class_name TEXT NOT NULL, confidence REAL NOT NULL, rank INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS model_versions (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, version TEXT UNIQUE NOT NULL,
                status TEXT NOT NULL, metrics TEXT NOT NULL, created_at TEXT NOT NULL,
                architecture TEXT, dataset_version TEXT, class_count INTEGER,
                weights_path TEXT, preprocessing_config TEXT, threshold_config TEXT
            );
            CREATE TABLE IF NOT EXISTS model_evaluations (
                id TEXT PRIMARY KEY, model_version_id TEXT NOT NULL,
                dataset TEXT NOT NULL, accuracy REAL, top3_accuracy REAL,
                macro_precision REAL, macro_recall REAL, macro_f1 REAL,
                weighted_f1 REAL, cross_domain_macro_f1 REAL, ood_auroc REAL,
                confusion_matrix TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS roles (
                id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL
            );
            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL,
                message TEXT NOT NULL, kind TEXT NOT NULL, is_read BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL,
                target_type TEXT NOT NULL, target_id TEXT, details TEXT, created_at TEXT NOT NULL
            );
            INSERT OR IGNORE INTO roles (id,name) VALUES ('role-user','USER'),('role-admin','ADMIN');
            """
        )
        if DATABASE_URL:
            db.execute("ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS canonical_class_id TEXT")
            db.execute("ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS plant_taxonomy_id TEXT")
            db.execute("ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS disease_id TEXT")
            db.execute("ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS registry_version TEXT")
        else:
            existing_columns = {row["name"] for row in db.execute("PRAGMA table_info(diagnoses)")}
            for column in ("canonical_class_id", "plant_taxonomy_id", "disease_id", "registry_version"):
                if column not in existing_columns:
                    db.execute(f"ALTER TABLE diagnoses ADD COLUMN {column} TEXT")
        db.execute("CREATE INDEX IF NOT EXISTS idx_diagnoses_user_canonical_class ON diagnoses(user_id, canonical_class_id, created_at)")
        if APP_ENV == "test":
            existing = {row["name"] for row in db.execute("PRAGMA table_info(model_versions)")}
            model_columns = {
                "architecture": "TEXT",
                "dataset_version": "TEXT",
                "class_count": "INTEGER",
                "weights_path": "TEXT",
                "preprocessing_config": "TEXT",
                "threshold_config": "TEXT",
            }
            for column, column_type in model_columns.items():
                if column not in existing:
                    db.execute(f"ALTER TABLE model_versions ADD COLUMN {column} {column_type}")
        for disease in DEFAULT_DISEASES:
            db.execute(
                """INSERT OR IGNORE INTO diseases
                (id,code,plant,name,name_vi,pathogen,symptoms,conditions,treatment,prevention,created_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))""",
                disease,
            )
        model_metadata_path = Path(__file__).parents[1] / "models" / "plant_health.metadata.json"
        model_evaluation_path = Path(__file__).parents[1] / "models" / "plant_health.evaluation.json"
        model_threshold_path = Path(__file__).parents[1] / "models" / "plant_health.threshold.json"
        if model_metadata_path.exists():
            model_metadata = json.loads(model_metadata_path.read_text(encoding="utf-8"))
            evaluation = json.loads(model_evaluation_path.read_text(encoding="utf-8")) if model_evaluation_path.exists() else {}
            threshold = json.loads(model_threshold_path.read_text(encoding="utf-8")) if model_threshold_path.exists() else {}
            version = str(model_metadata.get("version", "unknown"))
            db.execute(
                "UPDATE model_versions SET status='archived' WHERE status='active' AND version<>?",
                (version,),
            )
            db.execute(
                "INSERT INTO model_versions (id,name,version,status,metrics,created_at,architecture,dataset_version,class_count,weights_path,preprocessing_config,threshold_config) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(version) DO UPDATE SET status=excluded.status,metrics=excluded.metrics,architecture=excluded.architecture,dataset_version=excluded.dataset_version,class_count=excluded.class_count,weights_path=excluded.weights_path,preprocessing_config=excluded.preprocessing_config,threshold_config=excluded.threshold_config",
                (
                    f"plant-health-{version}", "Smart Plant Health Classifier", version, "active",
                    json.dumps(evaluation), now_iso(), model_metadata.get("architecture"),
                    model_metadata.get("source_dataset", "PlantVillage Color"), len(model_metadata.get("classes", [])),
                    "models/plant_health.pt", json.dumps(model_metadata.get("normalization", {})),
                    json.dumps(threshold),
                ),
            )
        admin_email = os.getenv("ADMIN_EMAIL")
        admin_password = os.getenv("ADMIN_PASSWORD")
        if admin_email and admin_password:
            from app.security import hash_password

            db.execute(
                """INSERT OR IGNORE INTO users
                (id,email,password_hash,name,role,is_active,created_at)
                VALUES (?,?,?,?,?,?,?)""",
                ("admin", admin_email.lower(), hash_password(admin_password), "Administrator", "ADMIN", True, now_iso()),
            )
    logger.info("database_initialization_succeeded backend=%s", "supabase_postgres" if DATABASE_URL else "test_sqlite")


def now_iso() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat()


DEFAULT_DISEASES = [
    (d["id"], d["code"], d["plant"], d["name"], d["name"], d["pathogen"],
     d["symptoms"], d["conditions"], d["treatment"], d["prevention"])
    for d in CATALOG.values()
]


def row_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row else None


def decode_json(value: str) -> Any:
    return json.loads(value)
