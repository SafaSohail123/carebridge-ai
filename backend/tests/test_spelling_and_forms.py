"""Pytest tests for CareBridge spelling detection, dosage-form detection, and confirmation gating."""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from form_detection import (  # noqa: E402
    SUPPORTED_DOSAGE_FORMS,
    detect_dosage_form,
    normalize_dosage_form_label,
)
from llm_client import LLMUnavailableError  # noqa: E402
from main import app  # noqa: E402
from spelling import suggest_medicines  # noqa: E402

client = TestClient(app)


def test_dosage_form_detection_all_supported_forms_and_no_invention() -> None:
    cases = [
        ("Tablet", "Panadol", ("Tablet", "source_formulation")),
        ("Capsule", "Amoxil", ("Capsule", "source_formulation")),
        (None, "Benadryl Syrup", ("Syrup", "product_name")),
        (None, "Brufen Junior 100mg/5ml Suspension", ("Suspension", "product_name")),
        (None, "Bactroban 2% Ointment", ("Ointment", "product_name")),
        (None, "Betnovate-C Cream", ("Cream", "product_name")),
        (None, "Voltral Emulgel", ("Gel", "product_name")),
        ("Eye Drops", "Acular", ("Drops", "source_formulation")),
        ("Injection", "Ceftron", ("Injection", "source_formulation")),
        (None, "Anoro Ellipta Dry Powder Inhaler", ("Inhaler", "product_name")),
        ("Sachet", "Acetylcysteine", ("Sachet", "source_formulation")),
        (None, "ORS Powder", ("Powder", "product_name")),
        ("Lotion", "Caladryl", ("Lotion", "source_formulation")),
        ("Nasal Spray", "Avamys", ("Spray", "source_formulation")),
        (None, "Buvalor 10mg Transdermal Patch", ("Patch", "product_name")),
        ("Softgel", "Vitamin E", ("Capsule", "source_formulation")),
        (None, "MysteryDrug 100mg", (None, None)),
        (None, "Arinac", (None, None)),
    ]
    for formulation, name, expected in cases:
        assert detect_dosage_form(formulation, name) == expected, (
            formulation,
            name,
        )

    assert len(SUPPORTED_DOSAGE_FORMS) == 15
    assert normalize_dosage_form_label("ointments") == "Ointment"
    assert normalize_dosage_form_label("creams") == "Cream"
    assert normalize_dosage_form_label("gels") == "Gel"


def test_suggest_exact_case_insensitive_panadol() -> None:
    res = suggest_medicines("pAnAdOl", limit=5)
    assert res["needs_confirmation"] is False
    assert len(res["suggestions"]) >= 1
    assert any(
        s["name"].lower() == "panadol" and s["match_type"] == "exact"
        for s in res["suggestions"]
    )
    assert all(s["similarity_score"] >= 0.9 for s in res["suggestions"])


def test_suggest_misspelled_brufin() -> None:
    res = suggest_medicines("brufin", limit=5)
    assert res["needs_confirmation"] is True
    assert res["confirmation_prompt"] is not None
    assert len(res["suggestions"]) >= 2
    assert any("brufen" in s["name"].lower() for s in res["suggestions"])
    assert all(s["requires_confirmation"] is True for s in res["suggestions"])


def test_suggest_ambiguous_nebrol_shows_both_nebrol_and_nuberol() -> None:
    res = suggest_medicines("nebrol", limit=5)
    assert res["needs_confirmation"] is True
    assert res["ambiguous"] is True
    names_lower = [s["name"].lower() for s in res["suggestions"]]
    assert any("nebrol" in n for n in names_lower)
    assert any("nuberol" in n for n in names_lower)


def test_suggest_partial_brand_and_generic() -> None:
    aug = suggest_medicines("augm", limit=5)
    assert any("augmentin" in s["name"].lower() for s in aug["suggestions"])

    arip = suggest_medicines("aripip", limit=5)
    assert any("aripiprazole" in s["name"].lower() for s in arip["suggestions"])
    assert any(s["matched_field"] == "generic" for s in arip["suggestions"])

    betno = suggest_medicines("betno", limit=5)
    assert any("betnovate" in s["name"].lower() for s in betno["suggestions"])


def test_suggest_unknown_medicine_returns_empty() -> None:
    res = suggest_medicines("xyzqwertnotamed999", limit=5)
    assert res["suggestions"] == []
    assert res["needs_confirmation"] is False
    assert res["confirmation_prompt"] is None


def test_api_suggest_endpoint_and_topical_dosage_form_filters() -> None:
    suggest_resp = client.get("/medicines/suggest", params={"q": "brufin", "limit": 5})
    assert suggest_resp.status_code == 200
    sdata = suggest_resp.json()
    assert sdata["needs_confirmation"] is True
    assert any("brufen" in s["name"].lower() for s in sdata["suggestions"])

    for form in ("Ointment", "Cream", "Gel"):
        resp = client.get("/medicines", params={"dosage_form": form, "limit": 5})
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] > 0
        assert form in data["filters"]["dosage_forms"]
        assert all(item["normalized_dosage_form"] == form for item in data["items"])


def test_pharmacist_confirmation_gate_for_misspelled_medicine() -> None:
    # Without confirmation: must NOT call Qwen / LLM
    with patch("rag_service.chat_completion") as mock_llm:
        resp = client.post(
            "/pharmacist",
            json={
                "age": 30,
                "weight": 70,
                "symptoms": "brufin side effects",
            },
        )
    assert resp.status_code == 200
    data = resp.json()
    mock_llm.assert_not_called()
    assert data["needs_confirmation"] is True
    assert data["model_status"] == "confirmation_required"
    assert any("brufen" in s["name"].lower() for s in data["suggested_medicines"])

    # With explicit confirmation: proceeds past gate into RAG retrieval
    confirmed = next(
        s for s in data["suggested_medicines"] if "brufen" in s["name"].lower()
    )
    with patch(
        "rag_service.chat_completion",
        side_effect=LLMUnavailableError("Mocked offline for test"),
    ):
        resp2 = client.post(
            "/pharmacist",
            json={
                "age": 30,
                "weight": 70,
                "symptoms": "brufin side effects",
                "confirmed_medicine": confirmed["name"],
                "confirmed_record_id": confirmed["id"],
            },
        )
    assert resp2.status_code == 200
    data2 = resp2.json()
    assert data2["needs_confirmation"] is False
    assert data2["model_status"] == "fallback_deterministic"
    assert any(src["id"] == confirmed["id"] for src in data2["sources"])
