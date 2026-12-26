"""Tests for CareBridge API security headers, rate limiting, API-key guard, and token separation."""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import bootstrap_deploy_db  # noqa: E402
import llm_client  # noqa: E402
from main import _reset_rate_limit_buckets, app  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clean_rate_limits():
    _reset_rate_limit_buckets()
    yield
    _reset_rate_limit_buckets()


def _synthetic_pharmacist_result() -> dict:
    return {
        "answer": "Synthetic educational test response.",
        "structured": {
            "summary": "Synthetic educational test response.",
            "matched_record_ids": [],
            "key_information": [],
            "safety_warnings": [],
            "missing_information": [],
            "recommended_next_steps": [],
            "validation_notes": [],
        },
        "sources": [],
        "conflicts": [],
        "missing_information": [],
        "model_status": "fallback_deterministic",
        "model_used": "synthetic-test",
        "disclaimer": "Educational test only.",
        "latency_ms": 1,
    }


def test_security_headers_present_on_health() -> None:
    with patch(
        "main.check_model_health",
        return_value={
            "status": "unreachable",
            "base_url": "http://localhost:1337/v1",
            "configured_model": "test-model",
            "available_models": [],
            "error": "mock",
        },
    ):
        resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert resp.headers.get("referrer-policy") == "no-referrer"


def test_pharmacist_rate_limit_returns_429_and_health_stays_open(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("PHARMACIST_RATE_LIMIT_PER_MIN", "2")
    monkeypatch.delenv("CAREBRIDGE_API_KEY", raising=False)

    payload = {"age": 30, "symptoms": "synthetic headache test"}
    with patch("main.run_pharmacist_rag", return_value=_synthetic_pharmacist_result()), patch(
        "main.check_model_health",
        return_value={
            "status": "connected",
            "base_url": "https://example.invalid/v1",
            "configured_model": "test-model",
            "available_models": ["test-model"],
            "error": None,
        },
    ):
        r1 = client.post("/pharmacist", json=payload, headers={"X-Forwarded-For": "203.0.113.10"})
        r2 = client.post("/pharmacist", json=payload, headers={"X-Forwarded-For": "203.0.113.10"})
        r3 = client.post("/pharmacist", json=payload, headers={"X-Forwarded-For": "203.0.113.10"})
        # Different client IP gets its own sliding window bucket
        r_other = client.post("/pharmacist", json=payload, headers={"X-Forwarded-For": "203.0.113.11"})
        health = client.get("/health", headers={"X-Forwarded-For": "203.0.113.10"})

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    assert int(r3.headers["retry-after"]) >= 1
    assert r3.headers.get("x-content-type-options") == "nosniff"
    assert r_other.status_code == 200
    assert health.status_code == 200


def test_optional_api_key_guards_pharmacist_endpoint(monkeypatch) -> None:
    monkeypatch.setenv("CAREBRIDGE_API_KEY", "unit-test-secret-key")
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("PHARMACIST_RATE_LIMIT_PER_MIN", "10")

    payload = {"age": 25, "symptoms": "synthetic cold test"}
    with patch("main.run_pharmacist_rag", return_value=_synthetic_pharmacist_result()), patch(
        "main.check_model_health",
        return_value={
            "status": "connected",
            "base_url": "https://example.invalid/v1",
            "configured_model": "test-model",
            "available_models": ["test-model"],
            "error": None,
        },
    ):
        missing = client.post("/pharmacist", json=payload)
        wrong = client.post("/pharmacist", json=payload, headers={"X-API-Key": "wrong-key"})
        ok = client.post(
            "/pharmacist",
            json=payload,
            headers={"X-API-Key": "unit-test-secret-key"},
        )
        health = client.get("/health")

    assert missing.status_code == 401
    assert wrong.status_code == 401
    assert missing.headers.get("x-frame-options") == "DENY"
    assert ok.status_code == 200
    assert health.status_code == 200


def test_ensure_runtime_dbs_prefers_hf_dataset_token_over_llm_key(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("CATALOG_HF_REPO", "Safa05/carebridge-catalog-data")
    monkeypatch.setenv("HF_DATASET_TOKEN", "dataset-read-only-token")
    monkeypatch.setenv("LLM_API_KEY", "llm-only-token")
    monkeypatch.delenv("HF_TOKEN", raising=False)

    fake_med = tmp_path / "medicine_catalog.sqlite3"
    fake_dir = tmp_path / "healthcare_directory.sqlite3"
    monkeypatch.setattr(bootstrap_deploy_db, "INDEXES_DIR", tmp_path)
    monkeypatch.setattr(bootstrap_deploy_db, "SOURCE_MED_DB", fake_med)
    monkeypatch.setattr(bootstrap_deploy_db, "HEALTHCARE_DB", fake_dir)

    mock_dl = MagicMock(return_value=True)
    monkeypatch.setattr(bootstrap_deploy_db, "_download_gz_db", mock_dl)

    rc = bootstrap_deploy_db.ensure_runtime_dbs()
    assert rc == 0
    assert mock_dl.call_count == 2
    for call in mock_dl.call_args_list:
        # 4th positional argument is token
        assert call.args[3] == "dataset-read-only-token"


def test_check_model_health_treats_remote_404_with_key_as_configured() -> None:
    req = httpx.Request("GET", "https://api.cloudflare.com/client/v4/accounts/acct/ai/v1/models")
    resp_404 = httpx.Response(404, request=req)
    mock_client = MagicMock()
    mock_client.get.return_value = resp_404

    with patch("llm_client._get_shared_client", return_value=mock_client):
        result = llm_client.check_model_health(
            base_url="https://api.cloudflare.com/client/v4/accounts/acct/ai/v1",
            model_id="@cf/qwen/qwen2.5-7b-chat",
            api_key="cf-token-placeholder",
            force_refresh=True,
        )
    assert result["status"] == "configured"
    assert result["error"] is None
    assert result["available_models"] == ["@cf/qwen/qwen2.5-7b-chat"]


def test_check_model_health_keeps_localhost_404_as_unreachable() -> None:
    req = httpx.Request("GET", "http://localhost:1337/v1/models")
    resp_404 = httpx.Response(404, request=req)
    mock_client = MagicMock()
    mock_client.get.return_value = resp_404

    with patch("llm_client._get_shared_client", return_value=mock_client):
        result = llm_client.check_model_health(
            base_url="http://localhost:1337/v1",
            model_id="Qwen/qwen2_5-1_5b-instruct-q4_k_m",
            api_key="",
            force_refresh=True,
        )
    assert result["status"] == "unreachable"


def test_validate_llm_payload_strips_qwen3_think_blocks() -> None:
    import rag_service

    raw = (
        "<think>Checking internal note {not_json: 123} against Panadol 500mg.</think>\n"
        '{"summary":"Panadol 500mg contains paracetamol.","matched_record_ids":[42],'
        '"key_information":["Listed strength: 500mg."],'
        '"safety_warnings":["Consult a pharmacist."],'
        '"missing_information":["Official dosage not provided."],'
        '"recommended_next_steps":["Confirm with a pharmacist."]}'
    )
    validated = rag_service.validate_llm_payload(
        raw,
        [{"id": 42, "name": "Panadol", "strength": "500mg", "ingredients": ["paracetamol"]}],
    )
    assert validated is not None
    assert validated["matched_record_ids"] == [42]
    assert "paracetamol" in validated["summary"].lower()
    assert "<think>" not in validated["summary"]


def test_build_authorized_directory_db_excludes_scraped_doctors(tmp_path: Path) -> None:
    all_out = tmp_path / "dir_all.sqlite3"
    res_all = bootstrap_deploy_db.build_authorized_directory_db(all_out, public_only=False)
    assert res_all["total_hospitals"] == 49
    assert res_all["total_doctors"] == 0

    pub_out = tmp_path / "dir_public.sqlite3"
    res_pub = bootstrap_deploy_db.build_authorized_directory_db(pub_out, public_only=True)
    assert res_pub["total_hospitals"] == 19
    assert res_pub["total_doctors"] == 0
    assert list(res_pub["by_type"].keys()) == ["public"]


def test_cloudflare_verifier_imports_and_checks_creds(monkeypatch) -> None:
    import test_cloudflare_inference

    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    base_url, api_key = test_cloudflare_inference._resolve_credentials()
    assert base_url == ""
    assert api_key == ""


def test_get_cors_origins_strips_trailing_slashes(monkeypatch) -> None:
    import main

    monkeypatch.setenv(
        "CORS_ORIGINS",
        " https://safa05-carebridge-ai.static.hf.space/ , https://carebridge.vercel.app/// ",
    )
    assert main._get_cors_origins() == [
        "https://safa05-carebridge-ai.static.hf.space",
        "https://carebridge.vercel.app",
    ]


def test_restricted_academic_demo_protect_all_mode(monkeypatch) -> None:
    monkeypatch.setenv("CAREBRIDGE_API_KEY", "academic-demo-key")
    monkeypatch.setenv("API_KEY_PROTECT_ALL", "true")
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "30")

    with patch(
        "main.check_model_health",
        return_value={
            "status": "unreachable",
            "base_url": "http://localhost:1337/v1",
            "configured_model": "mock",
            "available_models": [],
            "error": "mock",
        },
    ):
        assert client.get("/health").status_code == 200
        assert client.get("/assistant/status").status_code == 200

        for protected_get in ("/medicines", "/hospitals", "/doctors", "/directory/stats"):
            assert client.get(protected_get).status_code == 401
            assert client.get(protected_get, headers={"X-API-Key": "wrong"}).status_code == 401

        assert client.post("/pharmacist", json={"age": 30, "symptoms": "Panadol"}).status_code == 401
        assert client.post("/assistant/guide", json={"question": "How do I switch themes?"}).status_code == 401
        assert client.get("/directory/stats", headers={"X-API-Key": "academic-demo-key"}).status_code == 200


def test_default_cors_origins_and_vercel_401_cors_headers(monkeypatch) -> None:
    import main

    assert "https://carebridgehealthai.vercel.app" in main.DEFAULT_CORS_ORIGINS
    assert "https://safa05-carebridge-ai.static.hf.space" in main.DEFAULT_CORS_ORIGINS

    monkeypatch.setenv("CAREBRIDGE_API_KEY", "academic-demo-key")
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("ASSISTANT_RATE_LIMIT_PER_MIN", "20")

    origin = "https://carebridgehealthai.vercel.app"
    denied = client.post(
        "/assistant/guide",
        json={"question": "How do I switch to Urdu RTL?"},
        headers={"Origin": origin},
    )
    assert denied.status_code == 401
    assert denied.headers.get("access-control-allow-origin") == origin

    with patch(
        "main.ask_non_clinical_assistant",
        return_value={
            "status": "ok",
            "answer": "Open Settings and choose Urdu.",
            "model_used": "mock",
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": "Non-clinical only.",
            "latency_ms": 1,
        },
    ):
        allowed = client.post(
            "/assistant/guide",
            json={"question": "How do I switch to Urdu RTL?"},
            headers={"Origin": origin, "X-API-Key": "academic-demo-key"},
        )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == origin

