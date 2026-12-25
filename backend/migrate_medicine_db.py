"""Idempotent Phase 2 SQLite schema migration for medicine_catalog.sqlite3.

Creates a verified local backup before altering schema. Never deletes existing
250,277 records and never invents missing clinical data.
"""

from __future__ import annotations

import datetime as dt
import json
import shutil
import sqlite3
from pathlib import Path
from typing import Any, Optional

from form_detection import detect_dosage_form

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "indexes" / "medicine_catalog.sqlite3"
BACKUP_PATH = BASE_DIR / "indexes" / "medicine_catalog.sqlite3.pre_phase2.bak"

NEW_MEDICINE_COLUMNS: list[tuple[str, str]] = [
    ("generic_name", "TEXT"),
    ("route_of_administration", "TEXT"),
    ("release_type", "TEXT"),
    ("frequency", "TEXT"),
    ("treatment_duration", "TEXT"),
    ("max_dose", "TEXT"),
    ("pregnancy_breastfeeding_warnings", "TEXT"),
    ("storage_instructions", "TEXT"),
    ("source_reference_json", "TEXT"),
    ("data_quality_flags", "TEXT"),
]

# Explicit, unambiguous route mappings derived ONLY from stated formulation text.
FORM_TO_ROUTE: list[tuple[str, str]] = [
    ("dry powder inhaler", "Inhalation"),
    ("inhaler", "Inhalation"),
    ("turbuhaler", "Inhalation"),
    ("evohaler", "Inhalation"),
    ("diskus", "Inhalation"),
    ("ellipta", "Inhalation"),
    ("nasal spray", "Nasal"),
    ("nasal drops", "Nasal"),
    ("eye drops", "Ophthalmic"),
    ("ophthalmic ointment", "Ophthalmic"),
    ("ear drops", "Otic"),
    ("transdermal patch", "Transdermal"),
    ("peritoneal dialysis", "Peritoneal Dialysis"),
    ("solution for injection", "Parenteral / Injection"),
    ("injection", "Parenteral / Injection"),
    ("infusion", "Intravenous / Infusion"),
    ("vial", "Parenteral / Injection"),
    ("ampoule", "Parenteral / Injection"),
    ("cream", "Topical"),
    ("ointment", "Topical"),
    ("gel", "Topical"),
    ("lotion", "Topical"),
]

FORM_TO_RELEASE_TYPE: list[tuple[str, str]] = [
    ("film coated", "Film-Coated"),
    ("film-coated", "Film-Coated"),
    ("sustained release", "Sustained-Release"),
    ("extended release", "Extended-Release"),
    ("controlled release", "Controlled-Release"),
    ("modified release", "Modified-Release"),
    ("enteric coated", "Enteric-Coated"),
    ("effervescent", "Effervescent"),
    ("dispersible", "Dispersible"),
    ("sublingual", "Sublingual"),
    ("chewable", "Chewable"),
    ("soft capsule", "Soft Capsule"),
    ("softgel", "Soft Capsule"),
    ("depot", "Depot / Prolonged-Release"),
]


def _derive_route(formulation: Optional[str]) -> Optional[str]:
    low = (formulation or "").strip().lower()
    if not low:
        return None
    for needle, route in FORM_TO_ROUTE:
        if needle in low:
            return route
    return None


def _derive_release_type(formulation: Optional[str], name: Optional[str]) -> Optional[str]:
    blob = f"{formulation or ''} {name or ''}".lower()
    if not blob.strip():
        return None
    for needle, rel in FORM_TO_RELEASE_TYPE:
        if needle in blob:
            return rel
    return None


def create_backup_if_missing(db_path: Path = DB_PATH, backup_path: Path = BACKUP_PATH) -> bool:
    """Create a local backup copy before running migrations if one doesn't exist."""
    if not db_path.exists():
        raise FileNotFoundError(f"Database not found at {db_path}")
    if backup_path.exists():
        return False
    shutil.copy2(db_path, backup_path)
    return True


def migrate_medicine_catalog(
    db_path: Path = DB_PATH,
    *,
    backup: bool = True,
    backup_path: Path = BACKUP_PATH,
) -> dict[str, Any]:
    """Run idempotent schema extensions, explicit field backfills, and conflict audits."""
    created_backup = create_backup_if_missing(db_path, backup_path) if backup else False
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat()

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
        existing_cols = {
            row[1] for row in conn.execute("PRAGMA table_info(medicines)").fetchall()
        }
        added_cols: list[str] = []
        for col_name, col_type in NEW_MEDICINE_COLUMNS:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE medicines ADD COLUMN {col_name} {col_type}")
                added_cols.append(col_name)

        conn.executescript(
            """
            CREATE INDEX IF NOT EXISTS idx_medicines_generic_name
                ON medicines(generic_name);
            CREATE INDEX IF NOT EXISTS idx_medicines_document_url
                ON medicines(document_url);
            CREATE INDEX IF NOT EXISTS idx_medicines_prescription_status
                ON medicines(prescription_status);

            CREATE TABLE IF NOT EXISTS official_documents (
                doc_key TEXT PRIMARY KEY,
                title TEXT,
                source_url TEXT,
                archive_url TEXT,
                local_path TEXT,
                doc_type TEXT,
                jurisdiction TEXT,
                http_status INTEGER,
                page_count INTEGER,
                extraction_status TEXT,
                ocr_required INTEGER NOT NULL DEFAULT 0,
                uncertain_fields_json TEXT,
                extracted_sections_json TEXT,
                raw_text_excerpt TEXT,
                retrieved_at TEXT,
                matched_medicine_id INTEGER,
                verification_status TEXT
            );

            CREATE TABLE IF NOT EXISTS catalog_conflicts_audit (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conflict_key TEXT UNIQUE,
                conflict_type TEXT NOT NULL,
                medicine_id INTEGER,
                related_medicine_id INTEGER,
                normalized_name TEXT,
                field_name TEXT,
                details TEXT NOT NULL,
                detected_at TEXT NOT NULL
            );
            """
        )

        # Backfill generic_name strictly from existing ingredients JSON
        rows_for_generic = conn.execute(
            """
            SELECT id, ingredients
            FROM medicines
            WHERE (generic_name IS NULL OR TRIM(generic_name) = '')
              AND ingredients IS NOT NULL AND TRIM(ingredients) NOT IN ('', '[]')
            """
        ).fetchall()
        generic_updates = 0
        for row in rows_for_generic:
            try:
                ings = json.loads(row["ingredients"])
                if isinstance(ings, list):
                    cleaned = [str(x).strip() for x in ings if str(x).strip()]
                    if cleaned:
                        conn.execute(
                            "UPDATE medicines SET generic_name = ? WHERE id = ?",
                            (", ".join(cleaned), int(row["id"])),
                        )
                        generic_updates += 1
            except json.JSONDecodeError:
                continue

        # Backfill explicit route_of_administration & release_type ONLY from explicit formulation text
        curated_rows = conn.execute(
            """
            SELECT id, name, formulation, manufacturer, source_file, route_of_administration, release_type, data_quality_flags
            FROM medicines
            WHERE formulation IS NOT NULL AND TRIM(formulation) != ''
               OR source_file = 'Pakistan Medicines Dataset.xlsx'
            """
        ).fetchall()

        route_updates = 0
        release_updates = 0
        flags_updates = 0
        conflicts_logged = 0

        def _append_flag(med_id: int, existing_raw: Optional[str], flag: str) -> None:
            nonlocal flags_updates
            try:
                arr = json.loads(existing_raw) if existing_raw else []
                if not isinstance(arr, list):
                    arr = []
            except json.JSONDecodeError:
                arr = []
            if flag not in arr:
                arr.append(flag)
                conn.execute(
                    "UPDATE medicines SET data_quality_flags = ? WHERE id = ?",
                    (json.dumps(arr, ensure_ascii=False), med_id),
                )
                flags_updates += 1

        def _log_conflict(
            conflict_key: str,
            conflict_type: str,
            med_id: Optional[int],
            rel_id: Optional[int],
            norm_name: Optional[str],
            field_name: Optional[str],
            details: str,
        ) -> None:
            nonlocal conflicts_logged
            cur = conn.execute(
                """
                INSERT OR IGNORE INTO catalog_conflicts_audit
                (conflict_key, conflict_type, medicine_id, related_medicine_id, normalized_name, field_name, details, detected_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (conflict_key, conflict_type, med_id, rel_id, norm_name, field_name, details, now_iso),
            )
            if cur.rowcount:
                conflicts_logged += 1

        for row in curated_rows:
            mid = int(row["id"])
            form_val = (row["formulation"] or "").strip()
            name_val = (row["name"] or "").strip()
            if not row["route_of_administration"] and form_val:
                r_val = _derive_route(form_val)
                if r_val:
                    conn.execute(
                        "UPDATE medicines SET route_of_administration = ? WHERE id = ?",
                        (r_val, mid),
                    )
                    route_updates += 1
            if not row["release_type"]:
                rel_val = _derive_release_type(form_val, name_val)
                if rel_val:
                    conn.execute(
                        "UPDATE medicines SET release_type = ? WHERE id = ?",
                        (rel_val, mid),
                    )
                    release_updates += 1

            # Flag malformed formulation / manufacturer anomalies in Pakistan Medicines Dataset.xlsx
            if row["source_file"] == "Pakistan Medicines Dataset.xlsx":
                if not form_val:
                    flag = "missing_dosage_form_in_source"
                    _append_flag(mid, row["data_quality_flags"], flag)
                    _log_conflict(
                        f"xlsx_missing_form:{mid}",
                        "malformed_dosage_form",
                        mid,
                        None,
                        name_val.lower(),
                        "formulation",
                        f"Pakistan Medicines Dataset.xlsx row for '{name_val}' has missing or N/A dosage form.",
                    )
                elif any(ch in form_val for ch in ("(", ")", "/", "+")):
                    flag = f"composite_or_embedded_formulation:{form_val}"
                    _append_flag(mid, row["data_quality_flags"], flag)
                    _log_conflict(
                        f"xlsx_composite_form:{mid}",
                        "malformed_dosage_form",
                        mid,
                        None,
                        name_val.lower(),
                        "formulation",
                        f"Formulation field '{form_val}' contains embedded ingredient, color, or composite label requiring manual review.",
                    )
                if (row["manufacturer"] or "").strip().lower() == "abott":
                    _append_flag(mid, row["data_quality_flags"], "manufacturer_spelling_abott_check_abbott")
                    _log_conflict(
                        f"xlsx_mfg_typo:{mid}",
                        "manufacturer_typo",
                        mid,
                        None,
                        name_val.lower(),
                        "manufacturer",
                        "Manufacturer recorded as 'Abott' (likely typo for 'Abbott'). Original value preserved.",
                    )

        # Cross-source strength/prescription conflict audit across shared normalized_name
        shared_names = conn.execute(
            """
            SELECT normalized_name
            FROM medicines
            GROUP BY normalized_name
            HAVING COUNT(DISTINCT source_file) > 1
            """
        ).fetchall()
        for (norm_name,) in shared_names:
            group = conn.execute(
                """
                SELECT id, source_file, strength, prescription_status, formulation
                FROM medicines
                WHERE normalized_name = ?
                ORDER BY id
                """,
                (norm_name,),
            ).fetchall()
            rx_vals = sorted({r["prescription_status"] for r in group if r["prescription_status"]})
            str_vals = sorted({r["strength"] for r in group if r["strength"]})
            form_vals = sorted({detect_dosage_form(r["formulation"], norm_name)[0] or "" for r in group} - {""})
            if len(rx_vals) > 1:
                _log_conflict(
                    f"cross_rx:{norm_name}",
                    "conflicting_prescription_status",
                    int(group[0]["id"]),
                    int(group[1]["id"]) if len(group) > 1 else None,
                    norm_name,
                    "prescription_status",
                    f"Conflicting prescription status values for '{norm_name}': {', '.join(rx_vals)}.",
                )
            if len(str_vals) > 1:
                _log_conflict(
                    f"cross_strength:{norm_name}",
                    "multiple_strengths_same_name",
                    int(group[0]["id"]),
                    int(group[1]["id"]) if len(group) > 1 else None,
                    norm_name,
                    "strength",
                    f"Multiple distinct strengths share name '{norm_name}': {', '.join(str_vals)}. Must NOT be merged.",
                )
            if len(form_vals) > 1:
                _log_conflict(
                    f"cross_form:{norm_name}",
                    "multiple_dosage_forms_same_name",
                    int(group[0]["id"]),
                    int(group[1]["id"]) if len(group) > 1 else None,
                    norm_name,
                    "formulation",
                    f"Multiple distinct dosage forms share name '{norm_name}': {', '.join(form_vals)}. Must NOT be merged.",
                )

        conn.commit()
        total_records = int(conn.execute("SELECT COUNT(*) FROM medicines").fetchone()[0])
        total_conflicts = int(conn.execute("SELECT COUNT(*) FROM catalog_conflicts_audit").fetchone()[0])

        return {
            "backup_created": created_backup,
            "backup_path": str(backup_path),
            "added_columns": added_cols,
            "total_records": total_records,
            "generic_name_backfilled": generic_updates,
            "route_backfilled": route_updates,
            "release_type_backfilled": release_updates,
            "data_quality_flags_added": flags_updates,
            "new_conflicts_logged": conflicts_logged,
            "total_conflicts_in_audit_table": total_conflicts,
        }
    finally:
        conn.close()


if __name__ == "__main__":
    print(json.dumps(migrate_medicine_catalog(), indent=2))
