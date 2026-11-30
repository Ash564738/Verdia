# API contract (current FastAPI routes)

Base URL: `http://localhost:8000`, prefix `/api/v1`. FastAPI OpenAPI is exposed at `/docs` and `/openapi.json`. Authenticated routes use `Authorization: Bearer <access_token>`; ownership is derived from the validated token.

## Authentication and catalog

| Method | Route | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | No | Create account |
| POST | `/auth/login` | No | Obtain access token |
| POST | `/auth/logout` | Yes | Logout acknowledgement |
| GET | `/auth/me` | Yes | Current account |
| GET | `/catalog/plants` | No | Model-supported plants |
| GET | `/catalog/classes` | No | Active canonical model registry and class order |
| GET | `/plants` | No | Backward-compatible alias for catalog plants |

## Diagnosis and user data

| Method | Route | Auth | Purpose |
|---|---|---|---|
| POST | `/diagnoses` | Yes | Upload image, run inference, store image privately, save diagnosis |
| POST | `/diagnoses/predict` | Yes | Backward-compatible alias |
| GET | `/diagnoses` | Yes | Current user's diagnosis history |
| GET | `/diagnoses/{diagnosis_id}` | Yes | Owner-checked diagnosis detail |
| GET | `/diagnoses/{diagnosis_id}/image` | Yes | Owner-checked redirect to a short-lived signed URL |
| GET | `/diagnoses/{diagnosis_id}/explanation` | Yes | Owner-checked explanation generated from private stored image |
| DELETE | `/diagnoses/{diagnosis_id}` | Yes | Delete diagnosis and private image |
| POST | `/diagnoses/{diagnosis_id}/feedback` | Yes | Save feedback |
| GET/POST/PUT/DELETE | `/my-plants...` | Yes | User-owned plants and images |
| GET | `/diseases...` | No | Disease knowledge catalog |
| GET/POST/PUT/DELETE | `/care-logs...`, `/reminders...` | Yes | Owner-scoped care records |
| GET/POST | `/notifications...` | Yes | Owner-scoped notifications |
| GET | `/analytics/dashboard` | Yes | Current user's dashboard |

Diagnosis multipart fields: `file` (JPEG/PNG/WebP, maximum 10 MB), optional `expected_species`, optional `plant_id`, optional `note`. `plant_id` is checked against the authenticated user. If `expected_species` is selected, top-k results are restricted to that crop; a disagreement with the global crop prediction produces `uncertain` without a disease conclusion.

Successful diagnosis responses include `diagnosis_id`, `status`, `canonical_class_id`, taxonomy `plant_id` and `disease_id` when known, `registry_version`, confidence, top-k with canonical IDs, model version, and `created_at`. Unsupported selected crops return `unsupported_crop`; low confidence/crop disagreement return `uncertain`. Image decode/format/size failures return a structured HTTP error. A missing model or storage/database service returns an error; the API does not synthesize a diagnosis.

Uploaded originals are written only to the configured private Supabase Storage bucket. PostgreSQL stores the object key and diagnosis metadata. User-owned queries filter by token-derived `user_id`; clients never submit the owner ID.

## Administration and runtime

| Method | Route | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/models` | Admin | Registered model versions |
| GET | `/admin/evaluations` | Admin | Available evaluation report |
| GET | `/admin/model-evaluations` | Admin | Backward-compatible alias |
| GET | `/admin/diagnostics` | Admin | Runtime/provider/model diagnostics |
| GET | `/admin/users`, `/admin/audit-logs`, `/admin/scans` | Admin | Administrative views |
| GET | `/model/info` | No | Checkpoint/runtime metadata |
| GET | `/health` | No | Backend/database health |

## Implementation notes

The API is implemented using FastAPI and a small psycopg/SQLite-test wrapper. The current repository does not use SQLAlchemy or Alembic; PostgreSQL migrations are SQL files in `migrations/`. The current non-leaf/OOD signal is a conservative confidence baseline, not a validated general-purpose OOD guarantee. See `PROJECT_PLAN.md` for unverified acceptance items.
