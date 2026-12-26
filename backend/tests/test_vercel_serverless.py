"""Tests for Vercel serverless FastAPI adaptation, /tmp SQLite bootstrap, and honest Qwen status."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import bootstrap_deploy_db
import llm_client
import main
import runtime_paths

BACKEND_DIR = Path(__file__).resolve().parent.parent
STAGED_DATASET_DIR = BACKEND_DIR.parent / "deploy" / "hf-dataset"
MED_GZ = STAGED_DATASET_DIR / "medicine_catalog_public.sqlite3.gz"
DIR_PUB_DOCS_GZ = STAGED_DATASET_DIR / "healthcare_directory_public_doctors.sqlite3.gz"


@pytest.fixture(autouse=True)
def clean_runtime_state():
    main._reset_rate_limit_buckets()
    bootstrap_deploy_db._reset_bootstrap_state()
    yield
    main._reset_rate_limit_buckets()
    bootstrap_deploy_db._reset_bootstrap_state()


def test_vercel_requirements_are_slim() -> None:
    req_text = (BACKEND_DIR / "requirements.txt").read_text(encoding="utf-8").lower()
    for needed in ("fastapi", "uvicorn", "pydantic", "httpx", "python-multipart", "pypdf", "huggingface_hub"):
        assert needed in req_text
    for forbidden in ("torch", "transformers", "sentence-transformers", "faiss-cpu", "scikit-learn", "scipy"):
        assert forbidden not in req_text


def test_vercel_json_targets_main_py() -> None:
    cfg_path = BACKEND_DIR / "vercel.json"
    assert cfg_path.exists()
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    assert cfg["framework"] == "fastapi"
    assert "main.py" in cfg["functions"]
    assert cfg["functions"]["main.py"]["maxDuration"] == 60


def test_runtime_paths_serverless_vs_local(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    monkeypatch.delenv("CAREBRIDGE_DATA_DIR", raising=False)
    assert not runtime_paths.is_serverless_runtime()
    assert runtime_paths.get_runtime_indexes_dir() == BACKEND_DIR / "indexes"

    monkeypatch.setenv("VERCEL", "1")
    assert runtime_paths.is_serverless_runtime()
    assert runtime_paths.get_runtime_indexes_dir().name == "carebridge_indexes"
    assert runtime_paths.get_hf_cache_dir().name == "carebridge_hf_cache"

    monkeypatch.setenv("CAREBRIDGE_DATA_DIR", str(tmp_path / "custom"))
    assert runtime_paths.get_runtime_indexes_dir() == tmp_path / "custom"


def test_llm_client_reports_unavailable_online_and_isolates_hf_token(monkeypatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setenv("HF_TOKEN", "hf_should_never_leak")

    assert llm_client._resolve_api_key() is None
    health = llm_client.check_model_health(force_refresh=True)
    assert health["status"] == "unavailable_online"
    assert health["base_url"] == "unconfigured"
    assert health["available_models"] == []

    with pytest.raises(llm_client.LLMUnavailableError):
        llm_client.chat_completion([{"role": "user", "content": "test"}])


def test_serverless_cold_start_bootstrap_and_endpoints(monkeypatch, tmp_path: Path) -> None:
    if not MED_GZ.exists() or not DIR_PUB_DOCS_GZ.exists():
        pytest.skip("Staged public gz databases not present locally.")

    data_dir = tmp_path / "serverless_indexes"
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("CAREBRIDGE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("CATALOG_HF_REPO", "Safa05/carebridge-catalog-data")
    monkeypatch.setenv("HF_TOKEN", "hf_read_only_mock")
    monkeypatch.setenv("MED_DB_FILENAME", "medicine_catalog_public.sqlite3.gz")
    monkeypatch.setenv("DIR_DB_FILENAME", "healthcare_directory_public_doctors.sqlite3.gz")
    monkeypatch.setenv("CAREBRIDGE_API_KEY", "demo-access-secret")
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)

    download_calls: list[str] = []

    def fake_hf_download(*, repo_id, filename, repo_type, token, cache_dir=None):
        assert repo_id == "Safa05/carebridge-catalog-data"
        assert repo_type == "dataset"
        assert token == "hf_read_only_mock"
        assert cache_dir is not None
        download_calls.append(filename)
        if filename == "medicine_catalog_public.sqlite3.gz":
            return str(MED_GZ)
        if filename == "healthcare_directory_public_doctors.sqlite3.gz":
            return str(DIR_PUB_DOCS_GZ)
        raise AssertionError(f"Unexpected filename: {filename}")

    with patch("huggingface_hub.hf_hub_download", side_effect=fake_hf_download):
        client = TestClient(main.app)

        root_r = client.get("/")
        assert root_r.status_code == 200
        assert root_r.json()["health"] == "/health"
        assert root_r.json()["docs"] == "/docs"

        docs_r = client.get("/docs")
        assert docs_r.status_code == 200
        assert "swagger" in docs_r.text.lower()

        openapi_r = client.get("/openapi.json")
        assert openapi_r.status_code == 200
        paths = openapi_r.json().get("paths", {})
        for expected_path in ("/health", "/medicines", "/hospitals", "/doctors", "/pharmacist", "/assistant/guide"):
            assert expected_path in paths

        health_r = client.get("/health")
        assert health_r.status_code == 200
        health_data = health_r.json()
        assert health_data["status"] == "ok"
        assert health_data["catalog"]["total_records"] == 1962
        assert health_data["model"]["status"] == "unavailable_online"

        meds_r = client.get("/medicines?q=Panadol&limit=5")
        assert meds_r.status_code == 200
        assert meds_r.json()["total"] > 0

        sug_r = client.get("/medicines/suggest?q=Brufin")
        assert sug_r.status_code == 200
        assert isinstance(sug_r.json()["suggestions"], list)

        hosp_r = client.get("/hospitals?city=Karachi&limit=5")
        assert hosp_r.status_code == 200
        assert hosp_r.json()["total"] > 0

        doc_r = client.get("/doctors?limit=5")
        assert doc_r.status_code == 200
        assert doc_r.json()["total"] == 1079

        stats_r = client.get("/directory/stats")
        assert stats_r.status_code == 200
        stats = stats_r.json()
        assert stats["total_hospitals"] == 49
        assert stats["total_doctors"] == 1079
        assert stats["doctors_with_schedule"] == 78

        # Auth + CORS check for Vercel frontend origin
        origin = "https://carebridgehealthai.vercel.app"
        denied = client.post(
            "/assistant/guide",
            json={"question": "How do I switch to Urdu RTL?"},
            headers={"Origin": origin},
        )
        assert denied.status_code == 401
        assert denied.headers.get("access-control-allow-origin") == origin

        pharm_r = client.post(
            "/pharmacist",
            json={"age": 30, "symptoms": "Panadol 500mg", "response_language": "en"},
            headers={"Origin": origin, "X-API-Key": "demo-access-secret"},
        )
        assert pharm_r.status_code == 200
        pharm_data = pharm_r.json()
        assert pharm_data["model_status"] == "fallback_deterministic"
        assert pharm_r.headers.get("access-control-allow-origin") == origin

        # Confirm lazy bootstrap ran exactly once per DB across all warm requests
        assert len(download_calls) == 2
        assert set(download_calls) == {
            "medicine_catalog_public.sqlite3.gz",
            "healthcare_directory_public_doctors.sqlite3.gz",
        }
