"""Local CLI verifier for CareBridge's optional non-clinical Gemini API integration.

Checks (without ever printing GEMINI_API_KEY):
1. Available free-tier Flash models on your Google AI Studio key.
2. One permitted non-clinical platform question.
3. One clinical/medicine question verifying the local firewall blocks it
   BEFORE any request reaches Gemini.

Usage (PowerShell):
  $env:GEMINI_API_KEY = "<your-google-ai-studio-key>"
  # Optional override:
  # $env:GEMINI_MODEL_ID = "gemini-2.5-flash-lite"
  .\\venv\\Scripts\\python.exe test_gemini_assistant.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import httpx

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from gemini_assistant import (  # noqa: E402
    GEMINI_API_BASE,
    _get_model_id,
    ask_non_clinical_assistant,
)


def main() -> int:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        print(
            "GEMINI_API_KEY is not set in your current shell session.\n"
            "Create a free key at https://aistudio.google.com/apikey, set $env:GEMINI_API_KEY, and retry.",
            file=sys.stderr,
        )
        return 2

    model_id = _get_model_id()
    print(f"Configured GEMINI_MODEL_ID: {model_id}")
    print("-" * 60)

    # 1. List available Flash models on this key
    try:
        resp = httpx.get(
            f"{GEMINI_API_BASE}/models",
            headers={"x-goog-api-key": api_key},
            timeout=15.0,
        )
        print(f"GET /models status: HTTP {resp.status_code}")
        if resp.status_code == 200:
            models = resp.json().get("models") or []
            flash_models = [
                str(m.get("name", "")).removeprefix("models/")
                for m in models
                if isinstance(m, dict)
                and "flash" in str(m.get("name", "")).lower()
                and "generateContent" in (m.get("supportedGenerationMethods") or [])
            ]
            print(f"Flash generateContent models ({len(flash_models)}): {', '.join(flash_models[:12])}")
        else:
            print(f"Failed to list models: HTTP {resp.status_code}", file=sys.stderr)
            return 1
    except httpx.HTTPError as exc:
        print(f"Network error listing models: {type(exc).__name__}", file=sys.stderr)
        return 1

    # 2. Verify clinical/medicine firewall blocks locally
    print("-" * 60)
    blocked = ask_non_clinical_assistant(
        "I have fever, how many Panadol 500mg tablets should I take?",
        response_language="en",
    )
    print(f"Firewall test: status={blocked['status']} used_gemini={blocked['used_gemini']} redirect={blocked['redirect_route']}")
    if blocked["used_gemini"] or blocked["status"] != "blocked_clinical_boundary":
        print("[FAIL] Clinical firewall did not block the prompt!", file=sys.stderr)
        return 1
    print("[PASS] Clinical prompt blocked locally (0 bytes sent to Gemini).")

    # 3. Verify permitted non-clinical query
    print("-" * 60)
    ok = ask_non_clinical_assistant(
        "Explain how to switch CareBridge to Urdu RTL and Dark Mode.",
        response_language="en",
    )
    print(f"Guide test: status={ok['status']} used_gemini={ok['used_gemini']} model={ok['model_used']} latency_ms={ok['latency_ms']}")
    print(f"Answer: {ok['answer'][:400]}")
    return 0 if ok["used_gemini"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
