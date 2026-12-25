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
