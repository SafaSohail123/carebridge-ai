"""Regression tests preventing symptom-as-medicine, invented medicines, and unsupported clinical claims."""

from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from rag_service import validate_llm_payload  # noqa: E402

SAMPLE_PANADOL = [
    {
        "id": 42,
        "name": "Panadol",
        "generic_name": "Paracetamol",
        "ingredients": ["Paracetamol"],
        "strength": "500mg",
        "normalized_dosage_form": "Tablet",
        "reported_uses": ["mild pain", "fever"],
        "prescription_status": None,
        "age_restriction": None,
        "dosage_administration": None,
    }
]


def _make_raw(summary: str, key_info: list[str] | None = None) -> str:
    return json.dumps(
        {
            "summary": summary,
            "matched_record_ids": [42],
            "key_information": key_info or [],
            "safety_warnings": ["Confirm with a licensed pharmacist."],
            "missing_information": ["Official dosage not provided."],
            "recommended_next_steps": ["Verify product label."],
        }
    )


def test_rejects_roman_urdu_symptom_treated_as_medicine_name() -> None:
    raw = _make_raw("Bukhar hai tablets are available without a prescription.")
    validated = validate_llm_payload(raw, SAMPLE_PANADOL)
    assert validated is not None
    assert "bukhar hai tablets" not in validated["summary"].lower()
    assert any("symptom phrase" in n.lower() for n in validated["validation_notes"])


def test_rejects_other_symptom_phrases_as_medicines() -> None:
    for bad in [
        "Sar dard syrup helps quickly.",
        "Fever tablets are listed in the catalog.",
        "Khansi drops are available.",
    ]:
        validated = validate_llm_payload(_make_raw(bad), SAMPLE_PANADOL)
        assert validated is not None
        assert any("symptom phrase" in n.lower() for n in validated["validation_notes"])


def test_rejects_invented_medicine_brand_name() -> None:
    raw = _make_raw("ZyntrolX 500mg tablets are used for mild fever.")
    validated = validate_llm_payload(raw, SAMPLE_PANADOL)
    assert validated is not None
    assert "zyntrolx" not in validated["summary"].lower()
    assert any("ungrounded medicine name" in n.lower() for n in validated["validation_notes"])


def test_rejects_unsupported_negative_safety_claims() -> None:
    for bad in [
        "Panadol 500mg Tablet has no age restriction.",
        "None of the medicines have an age restriction.",
        "Panadol 500mg Tablet has no side effects.",
        "Panadol 500mg Tablet is completely safe during pregnancy.",
    ]:
        validated = validate_llm_payload(_make_raw(bad), SAMPLE_PANADOL)
        assert validated is not None
        assert any("negative safety claim" in n.lower() for n in validated["validation_notes"])


def test_rejects_not_prescribed_when_rx_status_unspecified() -> None:
    raw = _make_raw("Panadol 500mg Tablet is not prescribed.")
    validated = validate_llm_payload(raw, SAMPLE_PANADOL)
    assert validated is not None
    assert any("otc" in n.lower() or "non-prescription" in n.lower() for n in validated["validation_notes"])


def test_accepts_clean_grounded_panadol_summary() -> None:
    raw = _make_raw(
        "Panadol 500mg Tablet contains Paracetamol and is listed for mild pain and fever.",
        key_info=["Panadol 500mg Tablet — active ingredient: Paracetamol; used for: mild pain, fever."],
    )
    validated = validate_llm_payload(raw, SAMPLE_PANADOL)
    assert validated is not None
    assert validated["validation_notes"] == []
    assert validated["matched_record_ids"] == [42]
