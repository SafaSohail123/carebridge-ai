"""Read-only audit of all CareBridge local medicine datasets and SQLite coverage.

Writes a detailed JSON report to backend/private-data/official_data_audit.json
(gitignored) and prints a concise summary to stdout.
Does NOT modify the SQLite catalog or invent missing clinical data.
"""

from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sqlite3
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import openpyxl

BASE_DIR = Path(__file__).resolve().parent
PRIVATE_DATA_DIR = BASE_DIR / "private-data"
DB_PATH = BASE_DIR / "indexes" / "medicine_catalog.sqlite3"
OUT_PATH = PRIVATE_DATA_DIR / "official_data_audit.json"

REQUIRED_CLINICAL_FIELDS = [
    "brand_name",
    "generic_name",
    "active_ingredients",
    "strength",
    "dosage_form",
    "therapeutic_indications",
    "approved_dosage_instructions",
    "administration_frequency",
    "route_of_administration",
    "treatment_duration",
    "maximum_dosage_limits",
    "age_restrictions",
    "contraindications",
    "side_effects",
    "drug_interactions",
    "pregnancy_breastfeeding_warnings",
    "prescription_requirements",
    "storage_instructions",
]


def _audit_medicine_dataset_csv(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"exists": False}
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.reader(f)
        headers = next(reader, [])
        row_count = sum(1 for _ in reader)
    return {
        "exists": True,
        "authority_classification": "third_party_unverified",
        "size_bytes": path.stat().st_size,
        "row_count": row_count,
        "header_count": len(headers),
        "sample_headers": headers[:12] + headers[-6:],
        "fields_present": [
            "brand_name",
            "side_effects",
            "therapeutic_indications",
        ],
        "fields_missing": [
            "generic_name",
            "active_ingredients",
            "strength",
            "dosage_form",
            "approved_dosage_instructions",
            "administration_frequency",
            "route_of_administration",
            "treatment_duration",
            "maximum_dosage_limits",
            "age_restrictions",
            "contraindications",
            "drug_interactions",
            "pregnancy_breastfeeding_warnings",
            "prescription_requirements",
            "storage_instructions",
        ],
        "notes": "Contains unverified_substitutes, Chemical/Therapeutic/Action Class, Habit Forming. Strength/form embedded inconsistently inside product names.",
    }


def _audit_pakistan_xlsx(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"exists": False}
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    headers = [str(h).strip() if h is not None else "" for h in next(rows_iter)]
    rows = list(rows_iter)
    wb.close()

    col = {h: i for i, h in enumerate(headers)}
    malformed_forms: list[dict[str, Any]] = []
    manufacturer_typos: list[dict[str, Any]] = []
    blank_forms = 0
    rx_counts: dict[str, int] = {}

    for row_num, row in enumerate(rows, start=2):
        name = str(row[col["Drug Name"]] or "").strip() if "Drug Name" in col else ""
        form = str(row[col["Form"]] or "").strip() if "Form" in col else ""
        mfg = str(row[col["Manufacturer"]] or "").strip() if "Manufacturer" in col else ""
        rx = str(row[col["Prescription Required"]] or "").strip() if "Prescription Required" in col else ""
        rx_counts[rx or "(blank)"] = rx_counts.get(rx or "(blank)", 0) + 1

        if not form or form.lower() in {"n/a", "na", "none", "nan"}:
            blank_forms += 1
            malformed_forms.append({"row": row_num, "name": name, "form": form or "(empty)", "issue": "missing_or_na_form"})
        elif any(ch in form for ch in ("(", ")", "/", "+")):
            malformed_forms.append({"row": row_num, "name": name, "form": form, "issue": "embedded_ingredient_or_composite_form"})

        if mfg.lower() == "abott":
            manufacturer_typos.append({"row": row_num, "name": name, "manufacturer": mfg, "suggested_check": "Abbott"})

    return {
        "exists": True,
        "authority_classification": "third_party_pakistan_unverified",
        "size_bytes": path.stat().st_size,
        "row_count": len(rows),
        "headers": headers,
        "prescription_value_counts": rx_counts,
        "missing_or_na_form_count": blank_forms,
        "malformed_form_anomalies": malformed_forms,
        "manufacturer_typos": manufacturer_typos,
        "fields_present": [
            "brand_name",
            "strength",
            "dosage_form",
            "therapeutic_indications",
            "side_effects",
            "age_restrictions",
            "prescription_requirements",
        ],
        "fields_missing": [
            "generic_name",
            "active_ingredients",
            "approved_dosage_instructions",
            "administration_frequency",
            "route_of_administration",
            "treatment_duration",
            "maximum_dosage_limits",
            "contraindications",
            "drug_interactions",
            "pregnancy_breastfeeding_warnings",
            "storage_instructions",
        ],
    }


def _audit_drap_formulary(path: Path, docx_path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"exists": False}
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        rows = list(csv.DictReader(f))
    canonical_csv = {
        tuple(" ".join((r.get(c) or "").split()).replace("\ufffd", "-").replace("\u2013", "-") for c in ("brand", "generic", "strengths", "form", "source", "verified"))
        for r in rows
    }

    docx_info: dict[str, Any] = {"exists": docx_path.exists()}
    if docx_path.exists():
        with zipfile.ZipFile(docx_path) as zf:
            root = ET.fromstring(zf.read("word/document.xml"))
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paras = ["".join(t.text or "" for t in p.findall(".//w:t", ns)).strip() for p in root.findall(".//w:p", ns)]
        paras = [p for p in paras if p]
        docx_rows = list(csv.DictReader(paras)) if len(paras) > 1 else []
        unique_extra = 0
        for r in docx_rows:
            can = tuple(" ".join((r.get(c) or "").split()).replace("\ufffd", "-").replace("\u2013", "-") for c in ("brand", "generic", "strengths", "form", "source", "verified"))
            if can not in canonical_csv:
                unique_extra += 1
        docx_info.update({
            "size_bytes": docx_path.stat().st_size,
            "row_count": len(docx_rows),
            "unique_rows_not_in_drap_formulary_csv": unique_extra,
            "classification": "duplicate_of_drap_formulary_csv" if unique_extra == 0 else "has_unique_rows",
        })

    return {
        "exists": True,
        "authority_classification": "drap_formulary_reference_not_clinically_verified",
        "size_bytes": path.stat().st_size,
        "row_count": len(rows),
        "headers": list(rows[0].keys()) if rows else [],
        "fields_present": ["brand_name", "generic_name", "active_ingredients", "strength", "dosage_form"],
        "fields_missing": [
            "therapeutic_indications",
            "approved_dosage_instructions",
            "administration_frequency",
            "route_of_administration",
            "treatment_duration",
            "maximum_dosage_limits",
            "age_restrictions",
            "contraindications",
            "side_effects",
            "drug_interactions",
            "pregnancy_breastfeeding_warnings",
            "prescription_requirements",
            "storage_instructions",
        ],
        "untitled_docx_audit": docx_info,
    }


def _audit_meds_info_pdf(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"exists": False}
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    page_count = len(reader.pages)
    sample_chars: list[int] = []
    sample_text_snippets: list[str] = []
    for i in range(min(5, page_count)):
        txt = (reader.pages[i].extract_text() or "").strip()
        # Strip known repeating watermark text to measure true clinical text
        cleaned = re.sub(r"(?i)web publisher|tuesday,?\s*28 october,?\s*2025,?\s*[\d:]+\s*pm|sibghat ullah|section officer", "", txt)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        sample_chars.append(len(cleaned))
        if cleaned:
            sample_text_snippets.append(cleaned[:120])

    avg_non_watermark = sum(sample_chars) / max(len(sample_chars), 1)
    requires_ocr = avg_non_watermark < 50
    return {
        "exists": True,
        "title": "Pakistan National Essential Medicines List (NEML) 2025 — WHO 24th Model List Notification",
        "authority_classification": "official_gov_pk_scanned_notification",
        "size_bytes": path.stat().st_size,
        "page_count": page_count,
        "avg_non_watermark_chars_first_5_pages": round(avg_non_watermark, 1),
        "sample_non_watermark_text": sample_text_snippets[:3],
        "extraction_status": "scanned_requires_ocr" if requires_ocr else "extractable_text",
        "ocr_required": requires_ocr,
        "notes": (
            "Scanned image-based PDF containing only a digital signature/timestamp watermark text layer. "
            "Requires local OCR (e.g., Tesseract) or manual review before structured extraction."
            if requires_ocr
            else "Contains extractable embedded text."
        ),
    }


def _audit_smpc_csv_and_catalog(csv_path: Path, db_path: Path) -> dict[str, Any]:
    con = sqlite3.connect(str(db_path))
    con.row_factory = sqlite3.Row
    total = int(con.execute("SELECT COUNT(*) FROM medicines").fetchone()[0])
    cols = [r[1] for r in con.execute("PRAGMA table_info(medicines)").fetchall()]
    coverage: dict[str, dict[str, Any]] = {}
    for c in cols:
        cnt = int(
            con.execute(
                f"SELECT COUNT(*) FROM medicines WHERE {c} IS NOT NULL AND TRIM(CAST({c} AS TEXT)) != '' AND TRIM(CAST({c} AS TEXT)) != '[]'"
            ).fetchone()[0]
        )
        coverage[c] = {"count": cnt, "percent": round(cnt * 100.0 / total, 3)}

    smpc_rows = con.execute(
        "SELECT id, source_record_id, name, formulation, manufacturer, document_url FROM medicines WHERE document_url IS NOT NULL AND TRIM(document_url) != '' ORDER BY id"
    ).fetchall()

    # Check obvious filename vs product name mismatches in DRAP SmPC CSV
    mismatches: list[dict[str, Any]] = []
    for r in smpc_rows:
        name_low = (r["name"] or "").lower()
        url_file = (r["document_url"] or "").rstrip("/").split("/")[-1].lower()
        if "epirubicin" in name_low and "vinorelbin" in url_file:
            mismatches.append({
                "medicine_id": int(r["id"]),
                "reg_no": r["source_record_id"],
                "catalog_name": r["name"],
                "document_url": r["document_url"],
                "issue": "url_filename_references_different_drug_vinorelbine",
            })

    con.close()
    return {
        "total_records": total,
        "field_coverage": coverage,
        "smpc_csv_exists": csv_path.exists(),
        "smpc_url_count": len(smpc_rows),
        "known_csv_url_mismatches": mismatches,
        "smpc_urls": [
            {
                "id": int(r["id"]),
                "reg_no": r["source_record_id"],
                "name": r["name"],
                "formulation": r["formulation"],
                "document_url": r["document_url"],
            }
            for r in smpc_rows
        ],
    }


def main() -> None:
    report = {
        "audited_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "required_clinical_fields": REQUIRED_CLINICAL_FIELDS,
        "datasets": {
            "medicine_dataset.csv": _audit_medicine_dataset_csv(PRIVATE_DATA_DIR / "medicine_dataset.csv"),
            "Pakistan Medicines Dataset.xlsx": _audit_pakistan_xlsx(PRIVATE_DATA_DIR / "Pakistan Medicines Dataset.xlsx"),
            "drap_formulary.csv": _audit_drap_formulary(
                PRIVATE_DATA_DIR / "drap_formulary.csv",
                PRIVATE_DATA_DIR / "Untitled document.docx",
            ),
            "meds info.pdf": _audit_meds_info_pdf(PRIVATE_DATA_DIR / "meds info.pdf"),
        },
        "catalog_and_smpc": _audit_smpc_csv_and_catalog(
            PRIVATE_DATA_DIR / "24-Summary-of-Product-Characteristics-SmPC-2025-06-13.csv",
            DB_PATH,
        ),
    }

    OUT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Audit report saved to {OUT_PATH}")
    print("Total catalog records:", report["catalog_and_smpc"]["total_records"])
    print("SmPC URLs:", report["catalog_and_smpc"]["smpc_url_count"])
    print("Known CSV URL mismatches:", len(report["catalog_and_smpc"]["known_csv_url_mismatches"]))
    for m in report["catalog_and_smpc"]["known_csv_url_mismatches"]:
        print("  MISMATCH:", m)
    print("meds info.pdf:", report["datasets"]["meds info.pdf"]["extraction_status"], "| pages:", report["datasets"]["meds info.pdf"]["page_count"], "| avg non-watermark chars:", report["datasets"]["meds info.pdf"]["avg_non_watermark_chars_first_5_pages"])
    xlsx = report["datasets"]["Pakistan Medicines Dataset.xlsx"]
    print("XLSX anomalies:", len(xlsx["malformed_form_anomalies"]), "malformed forms,", len(xlsx["manufacturer_typos"]), "manufacturer typos")
    print("Untitled docx:", report["datasets"]["drap_formulary.csv"]["untitled_docx_audit"])


if __name__ == "__main__":
    main()
