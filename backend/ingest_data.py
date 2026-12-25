"""Streaming ingestion for CareBridge combined local medicine catalog (SQLite FTS5)."""

from __future__ import annotations

import csv
import html
import json
import re
import sqlite3
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Iterable, Optional

import openpyxl

BASE_DIR = Path(__file__).resolve().parent
PRIVATE_DATA_DIR = BASE_DIR / "private-data"
CSV_PATH = PRIVATE_DATA_DIR / "medicine_dataset.csv"
XLSX_PATH = PRIVATE_DATA_DIR / "Pakistan Medicines Dataset.xlsx"
DRAP_FORMULARY_PATH = PRIVATE_DATA_DIR / "drap_formulary.csv"
DRAP_SMPC_CSV_PATH = PRIVATE_DATA_DIR / "24-Summary-of-Product-Characteristics-SmPC-2025-06-13.csv"
HF_DOCX_PATH = PRIVATE_DATA_DIR / "Untitled document.docx"
DRAP_DOCS_DIR = PRIVATE_DATA_DIR / "drap_documents"
DB_PATH = BASE_DIR / "indexes" / "medicine_catalog.sqlite3"

BATCH_SIZE = 5000
SUBSTITUTE_DISCLAIMER = (
    "Dataset-listed substitute names are unverified references only, "
    "not clinically approved replacements."
)

MISSING_TOKENS = {"", "na", "n/a", "nan", "null", "none"}
HTML_TAG_RE = re.compile(r"<[^>]+>")
HREF_RE = re.compile(r'href=["\']([^"\']+)["\']', re.IGNORECASE)
EM_TAG_RE = re.compile(r"<em>(.*?)</em>", re.IGNORECASE | re.DOTALL)


def normalize_whitespace(value: Any) -> str:
    """Collapse repeated whitespace and strip surrounding spaces."""
    return " ".join(str(value).split())


def clean_optional_text(
    value: Any, *, allow_none_literal: bool = False
) -> Optional[str]:
    """Return cleaned text or None for empty/missing markers."""
    if value is None:
        return None
    text = normalize_whitespace(value)
    lowered = text.lower()
    if lowered in MISSING_TOKENS:
        if allow_none_literal and lowered == "none":
            return "None"
        return None
    return text


def clean_optional_float(value: Any) -> Optional[float]:
    """Parse a numeric field into float, returning None if missing/invalid."""
    text = clean_optional_text(value)
    if text is None:
        return None
    try:
        num = float(text)
        if num != num:
            return None
        return num
    except ValueError:
        return None


def strip_html(value: Any) -> Optional[str]:
    """Strip HTML tags and unescape HTML entities."""
    if value is None:
        return None
    unescaped = html.unescape(str(value))
    plain = HTML_TAG_RE.sub(" ", unescaped)
    return clean_optional_text(plain)


def normalize_prescription_status(value: Any) -> Optional[str]:
    """Map Yes/No values to explicit prescription status labels."""
    text = clean_optional_text(value)
    if text is None:
        return None
    lowered = text.lower()
    if lowered in {"yes", "true", "rx"}:
        return "Prescription Required"
    if lowered in {"no", "false", "otc"}:
        return "No Prescription Required"
    return text


def dedupe_preserve_order(items: Iterable[str]) -> list[str]:
    """Return unique non-empty strings while preserving original order."""
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        key = item.lower()
        if key not in seen:
            seen.add(key)
            result.append(item)
    return result


def split_delimited_text(value: Any) -> list[str]:
    """Split comma/semicolon-separated text into cleaned unique items."""
    text = clean_optional_text(value)
    if text is None:
        return []
    parts: list[str] = []
    for raw_part in text.replace(";", ",").split(","):
        cleaned = clean_optional_text(raw_part)
        if cleaned and cleaned.lower() != "etc":
            parts.append(cleaned)
    return dedupe_preserve_order(parts)


def init_schema(conn: sqlite3.Connection) -> None:
    """Create or upgrade the medicines table and FTS5 index."""
    existing_cols = {
        row[1]
        for row in conn.execute("PRAGMA table_info(medicines)").fetchall()
    }
    if existing_cols and "authority_type" not in existing_cols:
        conn.executescript(
            """
            DROP TABLE IF EXISTS medicines_fts;
            DROP TABLE IF EXISTS medicines;
            """
        )

    conn.executescript(
        """
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA temp_store = MEMORY;

        CREATE TABLE IF NOT EXISTS medicines (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_file TEXT NOT NULL,
            source_record_id TEXT,
            source_row_number INTEGER NOT NULL,
            variant_index INTEGER NOT NULL DEFAULT 0,
            authority_type TEXT NOT NULL,
            verification_status TEXT NOT NULL,
            jurisdiction TEXT NOT NULL,
            name TEXT NOT NULL,
            normalized_name TEXT NOT NULL,
            ingredients TEXT,
            strength TEXT,
            formulation TEXT,
            manufacturer TEXT,
            dosage_administration TEXT,
            reported_uses TEXT,
            side_effects TEXT,
            contraindications TEXT,
            interactions TEXT,
            warnings TEXT,
            prescription_status TEXT,
            age_restriction TEXT,
            available_in TEXT,
            price REAL,
            therapeutic_class TEXT,
            chemical_class TEXT,
            action_class TEXT,
            habit_forming TEXT,
            unverified_substitutes TEXT,
            substitutes_disclaimer TEXT,
            document_url TEXT,
            UNIQUE(source_file, source_row_number, variant_index)
        );

        CREATE INDEX IF NOT EXISTS idx_medicines_normalized_name
            ON medicines(normalized_name);

        CREATE INDEX IF NOT EXISTS idx_medicines_source_file
            ON medicines(source_file);

        CREATE INDEX IF NOT EXISTS idx_medicines_authority_type
            ON medicines(authority_type);

        CREATE INDEX IF NOT EXISTS idx_medicines_therapeutic_class
            ON medicines(therapeutic_class);

        CREATE VIRTUAL TABLE IF NOT EXISTS medicines_fts USING fts5(
            name,
            normalized_name,
            ingredients,
            strength,
            formulation,
            manufacturer,
            dosage_administration,
            reported_uses,
            side_effects,
            contraindications,
            interactions,
            warnings,
            therapeutic_class,
            chemical_class,
            action_class,
            unverified_substitutes,
            content='medicines',
            content_rowid='id',
            tokenize='unicode61 remove_diacritics 2'
        );
        """
    )


UPSERT_SQL = """
INSERT INTO medicines (
    source_file,
    source_record_id,
    source_row_number,
    variant_index,
    authority_type,
    verification_status,
    jurisdiction,
    name,
    normalized_name,
    ingredients,
    strength,
    formulation,
    manufacturer,
    dosage_administration,
    reported_uses,
    side_effects,
    contraindications,
    interactions,
    warnings,
    prescription_status,
    age_restriction,
    available_in,
    price,
    therapeutic_class,
    chemical_class,
    action_class,
    habit_forming,
    unverified_substitutes,
    substitutes_disclaimer,
    document_url
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(source_file, source_row_number, variant_index) DO UPDATE SET
    source_record_id = excluded.source_record_id,
    authority_type = excluded.authority_type,
    verification_status = excluded.verification_status,
    jurisdiction = excluded.jurisdiction,
    name = excluded.name,
    normalized_name = excluded.normalized_name,
    ingredients = excluded.ingredients,
    strength = excluded.strength,
    formulation = excluded.formulation,
    manufacturer = excluded.manufacturer,
    dosage_administration = excluded.dosage_administration,
    reported_uses = excluded.reported_uses,
    side_effects = excluded.side_effects,
    contraindications = excluded.contraindications,
    interactions = excluded.interactions,
    warnings = excluded.warnings,
    prescription_status = excluded.prescription_status,
    age_restriction = excluded.age_restriction,
    available_in = excluded.available_in,
    price = excluded.price,
    therapeutic_class = excluded.therapeutic_class,
    chemical_class = excluded.chemical_class,
    action_class = excluded.action_class,
    habit_forming = excluded.habit_forming,
    unverified_substitutes = excluded.unverified_substitutes,
    substitutes_disclaimer = excluded.substitutes_disclaimer,
    document_url = excluded.document_url;
"""


def ingest_csv(conn: sqlite3.Connection, csv_path: Path) -> int:
    """Stream medicine_dataset.csv into SQLite in memory-bounded batches."""
    source_file = csv_path.name
    processed = 0
    batch: list[tuple[Any, ...]] = []

    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.reader(handle)
        headers = next(reader)
        col_index = {col: idx for idx, col in enumerate(headers)}

        id_idx = col_index["id"]
        name_idx = col_index["name"]
        sub_indices = [col_index[f"substitute{i}"] for i in range(5) if f"substitute{i}" in col_index]
        se_indices = [col_index[f"sideEffect{i}"] for i in range(42) if f"sideEffect{i}" in col_index]
        use_indices = [col_index[f"use{i}"] for i in range(5) if f"use{i}" in col_index]
        chem_idx = col_index.get("Chemical Class")
        habit_idx = col_index.get("Habit Forming")
        ther_idx = col_index.get("Therapeutic Class")
        action_idx = col_index.get("Action Class")

        for row_num, row in enumerate(reader, start=2):
            name = clean_optional_text(row[name_idx] if name_idx < len(row) else None)
            if not name:
                continue

            record_id = clean_optional_text(row[id_idx] if id_idx < len(row) else None)

            uses = dedupe_preserve_order(
                val
                for idx in use_indices
                if idx < len(row)
                for val in [clean_optional_text(row[idx])]
                if val
            )
            side_effects = dedupe_preserve_order(
                val
                for idx in se_indices
                if idx < len(row)
                for val in [clean_optional_text(row[idx])]
                if val
            )
            substitutes = dedupe_preserve_order(
                val
                for idx in sub_indices
                if idx < len(row)
                for val in [clean_optional_text(row[idx])]
                if val
            )

            therapeutic_class = (
                clean_optional_text(row[ther_idx])
                if ther_idx is not None and ther_idx < len(row)
                else None
            )
            chemical_class = (
                clean_optional_text(row[chem_idx])
                if chem_idx is not None and chem_idx < len(row)
                else None
            )
            action_class = (
                clean_optional_text(row[action_idx])
                if action_idx is not None and action_idx < len(row)
                else None
            )
            habit_forming = (
                clean_optional_text(row[habit_idx])
                if habit_idx is not None and habit_idx < len(row)
                else None
            )

            batch.append(
                (
                    source_file,
                    record_id,
                    row_num,
                    0,
                    "third_party",
                    "unverified_third_party",
                    "Unspecified (Third-Party)",
                    name,
                    name.lower(),
                    None,
                    None,
                    None,
                    None,
                    None,
                    json.dumps(uses, ensure_ascii=False) if uses else None,
                    json.dumps(side_effects, ensure_ascii=False) if side_effects else None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    therapeutic_class,
                    chemical_class,
                    action_class,
                    habit_forming,
                    json.dumps(substitutes, ensure_ascii=False) if substitutes else None,
                    SUBSTITUTE_DISCLAIMER if substitutes else None,
                    None,
                )
            )
            processed += 1

            if len(batch) >= BATCH_SIZE:
                conn.executemany(UPSERT_SQL, batch)
                conn.commit()
                batch.clear()

    if batch:
        conn.executemany(UPSERT_SQL, batch)
        conn.commit()
        batch.clear()

    return processed


def ingest_excel(conn: sqlite3.Connection, xlsx_path: Path) -> int:
    """Read Pakistan Medicines Dataset.xlsx with OpenPyXL read_only mode."""
    source_file = xlsx_path.name
    workbook = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    sheet = workbook.active

    try:
        rows_iter = sheet.iter_rows(values_only=True)
        raw_headers = next(rows_iter)
        headers = [normalize_whitespace(h) if h is not None else "" for h in raw_headers]
        col_index = {col: idx for idx, col in enumerate(headers)}

        name_idx = col_index["Drug Name"]
        mfg_idx = col_index.get("Manufacturer")
        strength_idx = col_index.get("Strength")
        form_idx = col_index.get("Form")
        ind_idx = col_index.get("Indication")
        se_idx = col_index.get("Side Effects")
        avail_idx = col_index.get("Available In")
        age_idx = col_index.get("Age Restriction")
        rx_idx = col_index.get("Prescription Required")
        price_idx = col_index.get("Price")

        batch: list[tuple[Any, ...]] = []
        processed = 0

        for row_num, row in enumerate(rows_iter, start=2):
            name = clean_optional_text(row[name_idx] if name_idx < len(row) else None)
            if not name:
                continue

            manufacturer = (
                clean_optional_text(row[mfg_idx])
                if mfg_idx is not None and mfg_idx < len(row)
                else None
            )
            strength = (
                clean_optional_text(row[strength_idx])
                if strength_idx is not None and strength_idx < len(row)
                else None
            )
            formulation = (
                clean_optional_text(row[form_idx])
                if form_idx is not None and form_idx < len(row)
                else None
            )
            indications = (
                split_delimited_text(row[ind_idx])
                if ind_idx is not None and ind_idx < len(row)
                else []
            )
            side_effects = (
                split_delimited_text(row[se_idx])
                if se_idx is not None and se_idx < len(row)
                else []
            )
            available_in = (
                clean_optional_text(row[avail_idx])
                if avail_idx is not None and avail_idx < len(row)
                else None
            )
            age_restriction = (
                clean_optional_text(row[age_idx], allow_none_literal=True)
                if age_idx is not None and age_idx < len(row)
                else None
            )
            prescription_status = (
                normalize_prescription_status(row[rx_idx])
                if rx_idx is not None and rx_idx < len(row)
                else None
            )
            price = (
                clean_optional_float(row[price_idx])
                if price_idx is not None and price_idx < len(row)
                else None
            )

            batch.append(
                (
                    source_file,
                    None,
                    row_num,
                    0,
                    "third_party",
                    "unverified_third_party",
                    "Pakistan",
                    name,
                    name.lower(),
                    None,
                    strength,
                    formulation,
                    manufacturer,
                    None,
                    json.dumps(indications, ensure_ascii=False) if indications else None,
                    json.dumps(side_effects, ensure_ascii=False) if side_effects else None,
                    None,
                    None,
                    None,
                    prescription_status,
                    age_restriction,
                    available_in,
                    price,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                )
            )
            processed += 1

        if batch:
            conn.executemany(UPSERT_SQL, batch)
            conn.commit()

        return processed
    finally:
        workbook.close()


def ingest_drap_formulary(
    conn: sqlite3.Connection, csv_path: Path
) -> tuple[int, set[tuple[str, ...]]]:
    """Ingest drap_formulary.csv, splitting pipe-separated strengths into separate records."""
    source_file = csv_path.name
    processed = 0
    batch: list[tuple[Any, ...]] = []
    seen_canonical_rows: set[tuple[str, ...]] = set()

    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.DictReader(handle)
        for row_num, row in enumerate(reader, start=2):
            canonical = tuple(
                normalize_whitespace(row.get(col) or "")
                .replace("\ufffd", "-")
                .replace("\u2013", "-")
                for col in ("brand", "generic", "strengths", "form", "source", "verified")
            )
            seen_canonical_rows.add(canonical)

            brand = clean_optional_text(row.get("brand"))
            generic = clean_optional_text(row.get("generic"))
            if not brand and not generic:
                continue

            name = brand or generic or ""
            ingredients = [generic] if generic else []
            formulation = clean_optional_text(row.get("form"))
            raw_strengths = clean_optional_text(row.get("strengths"))
            strength_list = (
                [s.strip() for s in raw_strengths.split("|") if s.strip()]
                if raw_strengths
                else [None]
            )

            for variant_idx, strength in enumerate(strength_list):
                batch.append(
                    (
                        source_file,
                        None,
                        row_num,
                        variant_idx,
                        "drap_formulary_reference",
                        "formulary_reference_not_clinically_verified",
                        "Pakistan",
                        name,
                        name.lower(),
                        json.dumps(ingredients, ensure_ascii=False) if ingredients else None,
                        strength,
                        formulation,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                        None,
                    )
                )
                processed += 1

    if batch:
        conn.executemany(UPSERT_SQL, batch)
        conn.commit()

    return processed, seen_canonical_rows


def ingest_hf_docx_unique(
    conn: sqlite3.Connection,
    docx_path: Path,
    existing_formulary_rows: set[tuple[str, ...]],
) -> tuple[int, int]:
    """Inspect Untitled document.docx and import only non-duplicate records."""
    if not docx_path.exists():
        return 0, 0

    with zipfile.ZipFile(docx_path) as zf:
        root = ET.fromstring(zf.read("word/document.xml"))

    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    paras: list[str] = []
    for p in root.findall(".//w:p", ns):
        txt = "".join(t.text or "" for t in p.findall(".//w:t", ns)).strip()
        if txt:
            paras.append(txt)

    if len(paras) <= 1:
        return 0, 0

    reader = csv.DictReader(paras)
    skipped_duplicates = 0
    imported = 0
    batch: list[tuple[Any, ...]] = []

    for row_num, row in enumerate(reader, start=2):
        canonical = tuple(
            normalize_whitespace(row.get(col) or "")
            .replace("\ufffd", "-")
            .replace("\u2013", "-")
            for col in ("brand", "generic", "strengths", "form", "source", "verified")
        )
        if canonical in existing_formulary_rows:
            skipped_duplicates += 1
            continue

        brand = clean_optional_text(row.get("brand"))
        generic = clean_optional_text(row.get("generic"))
        if not brand and not generic:
            continue

        name = brand or generic or ""
        ingredients = [generic] if generic else []
        formulation = clean_optional_text(row.get("form"))
        raw_strengths = clean_optional_text(row.get("strengths"))
        strength_list = (
            [s.strip() for s in raw_strengths.split("|") if s.strip()]
            if raw_strengths
            else [None]
        )

        for variant_idx, strength in enumerate(strength_list):
            batch.append(
                (
                    docx_path.name,
                    None,
                    row_num,
                    variant_idx,
                    "huggingface_third_party",
                    "unverified_huggingface_dataset",
                    "Pakistan",
                    name,
                    name.lower(),
                    json.dumps(ingredients, ensure_ascii=False) if ingredients else None,
                    strength,
                    formulation,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                )
            )
            imported += 1

    if batch:
        conn.executemany(UPSERT_SQL, batch)
        conn.commit()

    return imported, skipped_duplicates


def ingest_drap_smpc_csv(conn: sqlite3.Connection, csv_path: Path) -> int:
    """Ingest official DRAP SmPC registry CSV (links only, no invented dosage info)."""
    source_file = csv_path.name
    processed = 0
    batch: list[tuple[Any, ...]] = []

    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.DictReader(handle)
        for row_num, row in enumerate(reader, start=2):
            raw_product = row.get("Product Name") or ""
            em_match = EM_TAG_RE.search(raw_product)
            formulation = strip_html(em_match.group(1)) if em_match else None
            name = strip_html(raw_product)
            if not name:
                continue

            reg_no = clean_optional_text(row.get("Registration No."))
            holder = strip_html(row.get("Holder"))
            raw_docs = row.get("Documents") or ""
            href_match = HREF_RE.search(raw_docs)
            document_url = clean_optional_text(href_match.group(1)) if href_match else None

            batch.append(
                (
                    source_file,
                    reg_no,
                    row_num,
                    0,
                    "official_drap",
                    "official_drap_registry_link",
                    "Pakistan",
                    name,
                    name.lower(),
                    None,  # ingredients not parsed from external PDF
                    None,  # strength not separated in registry CSV
                    formulation,
                    holder,
                    None,  # do not treat document link as dosage information
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                    document_url,
                )
            )
            processed += 1

    if batch:
        conn.executemany(UPSERT_SQL, batch)
        conn.commit()

    return processed


def count_drap_documents(docs_dir: Path) -> int:
    """Count any downloaded DRAP product-information files in drap_documents/."""
    if not docs_dir.exists():
        return 0
    return sum(1 for p in docs_dir.rglob("*") if p.is_file())


def rebuild_fts_index(conn: sqlite3.Connection) -> None:
    """Rebuild FTS5 index from the medicines content table."""
    conn.execute("INSERT INTO medicines_fts(medicines_fts) VALUES('rebuild');")
    conn.commit()


def run_ingestion(db_path: Path = DB_PATH) -> dict[str, Any]:
    """Ingest all datasets idempotently and rebuild the FTS5 index."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    try:
        init_schema(conn)
        csv_processed = ingest_csv(conn, CSV_PATH)
        xlsx_processed = ingest_excel(conn, XLSX_PATH)
        formulary_processed, formulary_rows = ingest_drap_formulary(
            conn, DRAP_FORMULARY_PATH
        )
        hf_imported, hf_skipped_duplicates = ingest_hf_docx_unique(
            conn, HF_DOCX_PATH, formulary_rows
        )
        smpc_processed = ingest_drap_smpc_csv(conn, DRAP_SMPC_CSV_PATH)
        drap_docs_files = count_drap_documents(DRAP_DOCS_DIR)

        rebuild_fts_index(conn)

        counts_by_source = dict(
            conn.execute(
                "SELECT source_file, COUNT(*) FROM medicines GROUP BY source_file"
            ).fetchall()
        )
        total_records = conn.execute("SELECT COUNT(*) FROM medicines").fetchone()[0]

        return {
            "processed": {
                CSV_PATH.name: csv_processed,
                XLSX_PATH.name: xlsx_processed,
                DRAP_FORMULARY_PATH.name: formulary_processed,
                HF_DOCX_PATH.name: hf_imported,
                "hf_docx_skipped_duplicates": hf_skipped_duplicates,
                DRAP_SMPC_CSV_PATH.name: smpc_processed,
                "drap_documents_files": drap_docs_files,
            },
            "stored_by_source": counts_by_source,
            "total_stored": total_records,
        }
    finally:
        conn.close()


if __name__ == "__main__":
    summary = run_ingestion()
    print("Ingestion complete:")
    print(json.dumps(summary, indent=2))
