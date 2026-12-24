"""English content for the trained classes. Preserve legacy database identifiers."""
import json
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
BY_CODE = {entry["code"]: key for key, entry in CATALOG.items()}
BY_CODE["orange_hlb"] = BY_CODE["orange_citrus_greening"]
FALLBACK = {
    "symptoms": "Symptoms are not available for this class.",
    "conditions": "Growing conditions are unknown.",
    "treatment": "Check the plant again and consult a specialist if symptoms persist.",
    "prevention": "Monitor new leaves for changes.",
}
RETAKE = "Retake a sharp, well-lit photo and check the selected plant species."
UNSUPPORTED = "Choose a plant species supported by the model."


def history_guidance(row):
    status = row["status"]
    if status in {"uncertain", "unknown_disease", "unsupported_crop"}:
        return {"recommendation": UNSUPPORTED if status == "unsupported_crop" else RETAKE}
    key = row.get("canonical_class_id") or BY_CODE.get(row["disease_code"])
    info = CATALOG.get(key, FALLBACK)
    saved = row.get("recommendation")
    return {
        "recommendation": saved if saved and saved.isascii() else info["treatment"],
        "symptoms": info["symptoms"], "cause": info["conditions"], "prevention": info["prevention"],
    }


CATALOG_VI = json.loads(Path(__file__).with_name("catalog.vi.json").read_text(encoding="utf-8"))
PLANTS_VI = {row["plant"].casefold(): CATALOG_VI[key]["plant"] for key, row in CATALOG.items()}


def plant_vi(name):
    return PLANTS_VI.get((name or "").casefold(), name)


def disease_vi(key, name, status=""):
    if status == "unsupported_crop":
        return "Loài chưa được hỗ trợ"
    if status in {"unknown_disease", "uncertain"}:
        return "Chưa xác định bệnh" if status == "unknown_disease" else "Chưa chắc chắn"
    return CATALOG_VI.get(key, {}).get("name", name)


def search_text(value):
    import unicodedata
    value = unicodedata.normalize("NFD", value.casefold().replace("đ", "d"))
    return " ".join("".join(c for c in value if not unicodedata.combining(c)).split())
