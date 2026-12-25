"""Pytest suite for CareBridge FastAPI endpoints and RAG grounding validation."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from llm_client import LLMUnavailableError  # noqa: E402
from main import app  # noqa: E402
from rag_service import validate_llm_payload  # noqa: E402

client = TestClient(app)


def test_health_endpoint() -> None:
    with patch(
        "main.check_model_health",
        return_value={
            "status": "unreachable",
            "base_url": "http://localhost:1337/v1",
            "configured_model": "Qwen/qwen2_5-1_5b-instruct-q4_k_m",
            "available_models": [],
            "error": "Mocked offline",
        },
    ):
        resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["catalog"]["database_exists"] is True
    assert data["catalog"]["total_records"] == 250277
    assert data["model"]["configured_model"] == "Qwen/qwen2_5-1_5b-instruct-q4_k_m"


def test_list_medicines_search_and_pagination() -> None:
    resp = client.get("/medicines", params={"q": "Panadol", "limit": 3, "offset": 0})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    assert len(data["items"]) <= 3
    assert any("panadol" in item["name"].lower() for item in data["items"])
    assert "sources" in data["filters"]
    assert "authority_types" in data["filters"]
    assert "categories" in data["filters"]


def test_list_medicines_filters_by_authority() -> None:
    resp = client.get(
        "/medicines", params={"authority_type": "official_drap", "limit": 5}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 70
    assert all(item["authority_type"] == "official_drap" for item in data["items"])


def test_get_medicine_detail_and_404() -> None:
    list_resp = client.get("/medicines", params={"q": "Panadol", "limit": 1})
    first_id = list_resp.json()["items"][0]["id"]

    ok_resp = client.get(f"/medicines/{first_id}")
    assert ok_resp.status_code == 200
    assert ok_resp.json()["medicine"]["id"] == first_id

    missing_resp = client.get("/medicines/999999999")
    assert missing_resp.status_code == 404


def test_pharmacist_validation_error() -> None:
    resp = client.post("/pharmacist", json={"age": -5, "symptoms": "Panadol"})
    assert resp.status_code == 422


def test_pharmacist_offline_fallback() -> None:
    with patch(
        "rag_service.chat_completion",
        side_effect=LLMUnavailableError("Mocked timeout"),
    ):
        resp = client.post(
            "/pharmacist",
            json={
                "age": 30,
                "weight": 68,
                "symptoms": "Arinac cold and fever",
                "allergies": "Ibuprofen",
                "conditions": "None",
                "medications": "None",
            },
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["model_status"] == "fallback_deterministic"
    assert len(data["sources"]) > 0
    assert len(data["conflicts"]) > 0
    assert "no personalized prescription" in data["answer"].lower()


def test_validate_llm_payload_strips_hallucinated_ids() -> None:
    raw = json.dumps(
        {
            "summary": "Panadol contains paracetamol per formulary record.",
            "matched_record_ids": [42, 12345678, "not-an-int"],
            "key_information": ["Listed strength: 500mg."],
            "safety_warnings": ["Consult a pharmacist."],
            "missing_information": ["Official dosage not present."],
            "recommended_next_steps": ["Verify package label."],
        }
    )
    validated = validate_llm_payload(
        raw, [{"id": 42, "name": "Panadol", "strength": "500mg"}]
    )
    assert validated is not None
    assert validated["matched_record_ids"] == [42]
    assert len(validated["validation_notes"]) == 1


def test_prescription_review_text_upload_and_invalid_mime() -> None:
    with patch(
        "rag_service.chat_completion",
        side_effect=LLMUnavailableError("Mocked offline"),
    ):
        ok_resp = client.post(
            "/prescription/review",
            files={"file": ("sample_rx.txt", b"Panadol 500mg", "text/plain")},
            data={"notes": "Review medicine info"},
        )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["ocr_status"] == "plain_text_read"
    assert len(data["sources"]) > 0

    bad_resp = client.post(
        "/prescription/review",
        files={"file": ("script.exe", b"binary", "application/octet-stream")},
    )
    assert bad_resp.status_code == 400


def test_list_medicines_sorting_and_patch_form() -> None:
    asc = client.get("/medicines", params={"q": "Panadol", "sort_by": "name_asc", "limit": 5})
    assert asc.status_code == 200
    asc_names = [item["name"].lower() for item in asc.json()["items"]]
    assert asc_names == sorted(asc_names)

    desc = client.get("/medicines", params={"q": "Panadol", "sort_by": "name_desc", "limit": 5})
    assert desc.status_code == 200
    desc_names = [item["name"].lower() for item in desc.json()["items"]]
    assert desc_names == sorted(desc_names, reverse=True)

    patch_resp = client.get("/medicines", params={"dosage_form": "Patch", "limit": 5})
    assert patch_resp.status_code == 200
    assert patch_resp.json()["total"] > 0
    assert all(item["normalized_dosage_form"] == "Patch" for item in patch_resp.json()["items"])

    unspec = client.get("/medicines", params={"prescription_status": "unspecified", "limit": 5})
    assert unspec.status_code == 200
    assert unspec.json()["total"] > 0
    assert all(item["prescription_status"] is None for item in unspec.json()["items"])


def test_suggest_medicines_misspellings() -> None:
    for term, expected_fragment in [
        ("Brufin", "brufen"),
        ("Nebrol", "nuberol"),
        ("Panadoll", "panadol"),
    ]:
        resp = client.get("/medicines/suggest", params={"q": term, "limit": 5})
        assert resp.status_code == 200
        data = resp.json()
        assert data["needs_confirmation"] is True
        assert any(expected_fragment in s["name"].lower() for s in data["suggestions"])


def test_hospitals_province_cascade_and_sorting() -> None:
    sindh = client.get("/hospitals", params={"province": "Sindh", "limit": 50})
    assert sindh.status_code == 200
    data = sindh.json()
    assert data["total"] > 0
    assert data["total"] == 19
    assert all(item["city"] in {"Karachi", "Hyderabad", "Sukkur"} for item in data["items"])
    assert data["filters"]["cities"] == ["Hyderabad", "Karachi", "Sukkur"]
    assert "Stadium Road" in data["filters"]["areas"]

    asc = client.get("/hospitals", params={"sort_by": "name_asc", "limit": 50})
    assert asc.status_code == 200
    asc_names = [i["name"].lower() for i in asc.json()["items"]]
    assert asc_names == sorted(asc_names)

    by_docs = client.get("/hospitals", params={"sort_by": "doctors_desc", "limit": 50})
    assert by_docs.status_code == 200
    counts = [i["doctor_count"] for i in by_docs.json()["items"]]
    assert counts == sorted(counts, reverse=True)


def test_doctors_province_cascade_day_type_and_sorting() -> None:
    sindh = client.get("/doctors", params={"province": "Sindh", "limit": 10})
    assert sindh.status_code == 200
    s_data = sindh.json()
    assert s_data["total"] > 0
    assert all(item["city"] in {"Karachi", "Hyderabad", "Sukkur"} for item in s_data["items"])
    assert s_data["filters"]["cities"] == ["Hyderabad", "Karachi", "Sukkur"]

    lnh_mon = client.get(
        "/doctors",
        params={
            "hospital_id": "lnh-karachi",
            "consultation_day": "Mon",
            "limit": 20,
        },
    )
    assert lnh_mon.status_code == 200
    m_data = lnh_mon.json()
    assert m_data["total"] > 0
    assert all("Mon" in (item["consultation_days"] or "") for item in m_data["items"])
    assert "in_person" in m_data["filters"]["consultation_types"]

    desc = client.get(
        "/doctors",
        params={
            "consultation_type": "in_person",
            "sort_by": "name_desc",
            "limit": 15,
        },
    )
    assert desc.status_code == 200
    d_data = desc.json()
    assert d_data["total"] > 0
    assert all(len(item["consultation_schedule"]) > 0 for item in d_data["items"])
    from enrich_missing_doctors import normalize_name

    names = [normalize_name(item["name"]) for item in d_data["items"]]
    assert names == sorted(names, reverse=True)


def test_expanded_hospitals_directory_all_regions_and_pagination() -> None:
    all_resp = client.get("/hospitals", params={"limit": 100})
    assert all_resp.status_code == 200
    payload = all_resp.json()
    assert payload["total"] >= 35
    provinces = set(payload["filters"]["provinces"])
    for expected_region in (
        "Sindh",
        "Punjab",
        "Islamabad Capital Territory",
        "Khyber Pakhtunkhwa",
        "Balochistan",
        "Gilgit-Baltistan",
        "Azad Jammu & Kashmir",
    ):
        assert expected_region in provinces

    seen_ids: set[str] = set()
    for item in payload["items"]:
        assert item["id"] not in seen_ids
        seen_ids.add(item["id"])
        assert item["province"]
        assert item["city"]
        assert item["address"]
        assert item["website"].startswith("http")
        assert item["phone"]

    punjab = client.get("/hospitals", params={"province": "Punjab", "limit": 50}).json()
    assert punjab["total"] >= 10
    assert all(item["province"] == "Punjab" for item in punjab["items"])
    assert "Lahore" in punjab["filters"]["cities"]
    assert "Multan" in punjab["filters"]["cities"]

    baloch = client.get("/hospitals", params={"province": "Balochistan", "limit": 50}).json()
    assert baloch["total"] >= 3
    assert all(item["province"] == "Balochistan" for item in baloch["items"])
    assert baloch["filters"]["cities"] == ["Quetta"]

    page1 = client.get("/hospitals", params={"limit": 12, "offset": 0}).json()
    page2 = client.get("/hospitals", params={"limit": 12, "offset": 12}).json()
    ids1 = {h["id"] for h in page1["items"]}
    ids2 = {h["id"] for h in page2["items"]}
    assert len(ids1) == 12
    assert len(ids2) == 12
    assert ids1.isdisjoint(ids2)


def test_enriched_directory_stats_and_schedules() -> None:
    resp = client.get("/directory/stats")
    assert resp.status_code == 200
    stats = resp.json()
    assert stats["total_hospitals"] == 49
    assert stats["total_doctors"] >= 4300
    assert stats["doctors_with_schedule"] >= 1000
    with_docs = sum(1 for h in stats["by_hospital"] if h["doctor_count"] > 0)
    assert with_docs >= 35
