"""Unit tests for the optional non-clinical Gemini assistant and clinical/PHI firewall."""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import gemini_assistant  # noqa: E402
from main import _reset_rate_limit_buckets, app  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clean_rate_limits():
    _reset_rate_limit_buckets()
    yield
    _reset_rate_limit_buckets()


@pytest.mark.parametrize(
    "blocked_prompt",
    [
        "I have fever and headache, what should I do?",
        "Bukhar hai aur gala kharab hai",
        "مجھے بخار ہے اور کھانسی ہو رہی ہے",
        "How many Panadol 500mg tablets can I take daily?",
        "Review my prescription for Amoxicillin 250mg",
        "What are the side effects of Brufen?",
        "Patient CNIC is 42101-1234567-1 and phone 03001234567",
        "Can you check my lab report and medical history?",
    ],
)
def test_clinical_and_phi_prompts_blocked_before_gemini_call(monkeypatch, blocked_prompt: str) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "unit-test-fake-key")
    with patch("gemini_assistant.httpx.post") as mock_post:
        res = gemini_assistant.ask_non_clinical_assistant(blocked_prompt, response_language="en")
    mock_post.assert_not_called()
    assert res["status"] == "blocked_clinical_boundary"
    assert res["used_gemini"] is False
    assert res["redirect_route"] == "/pharmacist"


def test_permitted_non_clinical_query_calls_gemini(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "unit-test-fake-key")
    monkeypatch.setenv("GEMINI_MODEL_ID", "gemini-flash-lite-latest")

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": "Open Settings or use the top header toggle to switch to Urdu RTL and Dark Mode."}]
                }
            }
        ]
    }
    with patch("gemini_assistant.httpx.post", return_value=mock_resp) as mock_post:
        res = gemini_assistant.ask_non_clinical_assistant(
            "How do I switch CareBridge to Urdu RTL and dark mode?",
            response_language="en",
        )
    assert mock_post.call_count == 1
    assert res["status"] == "ok"
    assert res["used_gemini"] is True
    assert res["model_used"] == "gemini-flash-lite-latest"
    assert "Settings" in res["answer"]


def test_unconfigured_gemini_returns_gracefully(monkeypatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with patch("gemini_assistant.httpx.post") as mock_post:
        res = gemini_assistant.ask_non_clinical_assistant(
            "How does CareBridge RAG work?",
            response_language="en",
        )
    mock_post.assert_not_called()
    assert res["status"] == "unconfigured"
    assert res["used_gemini"] is False


def test_assistant_status_never_exposes_api_key(monkeypatch) -> None:
    secret_val = "secret-gemini-value-should-never-leak"
    monkeypatch.setenv("GEMINI_API_KEY", secret_val)
    resp = client.get("/assistant/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["configured"] is True
    assert data["scope"] == "non_clinical_only"
    assert len(data["allowlisted_prompts"]) >= 3
    assert secret_val not in resp.text


@pytest.mark.parametrize(
    "off_topic",
    [
        "Write a poem about Mars and spaceships.",
        "Who won the 2022 World Cup final?",
        "Give me a chocolate cake recipe.",
    ],
)
def test_off_topic_prompts_blocked_by_allowlist(monkeypatch, off_topic: str) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "unit-test-fake-key")
    with patch("gemini_assistant.httpx.post") as mock_post:
        res = gemini_assistant.ask_non_clinical_assistant(off_topic, response_language="en")
    mock_post.assert_not_called()
    assert res["status"] == "outside_allowlisted_scope"
    assert res["used_gemini"] is False


def test_assistant_guide_rate_limit_and_api_key(monkeypatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("ASSISTANT_RATE_LIMIT_PER_MIN", "2")
    monkeypatch.setenv("CAREBRIDGE_API_KEY", "test-guard")

    payload = {"question": "How do I switch themes?", "response_language": "en"}
    unauth = client.post("/assistant/guide", json=payload)
    assert unauth.status_code == 401

    headers = {"X-API-Key": "test-guard", "X-Forwarded-For": "198.51.100.42"}
    r1 = client.post("/assistant/guide", json=payload, headers=headers)
    r2 = client.post("/assistant/guide", json=payload, headers=headers)
    r3 = client.post("/assistant/guide", json=payload, headers=headers)
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
