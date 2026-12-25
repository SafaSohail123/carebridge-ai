r"""Pre-deployment synthetic inference verifier for Cloudflare Workers AI.

Runs two live checks against Cloudflare's OpenAI-compatible Workers AI endpoint
WITHOUT modifying the local 250,277-record database or printing any credentials:

1. Direct JSON echo probe to confirm the exact Qwen model ID is active on the
   user's Cloudflare account and measure latency.
2. End-to-end CareBridge RAG + `validate_llm_payload()` pipeline test against
   the 1,962-record `backend/indexes/medicine_catalog_public.sqlite3` using a
   synthetic medicine query ("What is Panadol 500mg Tablet used for?").

Usage (PowerShell):
  $env:CLOUDFLARE_ACCOUNT_ID = "<your-account-id>"
  $env:CLOUDFLARE_API_TOKEN  = "<your-workers-ai-token>"
  .\venv\Scripts\python.exe test_cloudflare_inference.py
  # Optional alternate model:
  .\venv\Scripts\python.exe test_cloudflare_inference.py --model @cf/qwen/qwen3.8-27b
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

DEFAULT_CF_MODEL = "@cf/qwen/qwen3-30b-a3b-fp8"
PUBLIC_DB_PATH = BACKEND_DIR / "indexes" / "medicine_catalog_public.sqlite3"


def _resolve_credentials() -> tuple[str, str]:
    base_url = os.getenv("LLM_BASE_URL", "").strip().rstrip("/")
    api_key = os.getenv("LLM_API_KEY", "").strip()

    if not base_url:
        account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
        if account_id:
            base_url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1"

    if not api_key:
        api_key = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()

    return base_url, api_key


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify Cloudflare Workers AI Qwen inference for CareBridge.")
    parser.add_argument(
        "--model",
        default=os.getenv("LLM_MODEL_ID", "").strip() or DEFAULT_CF_MODEL,
        help=f"Cloudflare Workers AI model ID (default: {DEFAULT_CF_MODEL})",
    )
    parser.add_argument(
        "--max-tokens",
        type=int,
        default=1024,
        help="Max tokens for the grounded CareBridge RAG call (default: 1024)",
    )
    args = parser.parse_args()

    base_url, api_key = _resolve_credentials()
    if not base_url or not api_key:
        print(
            "Missing Cloudflare Workers AI credentials.\n"
            "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (or LLM_BASE_URL and LLM_API_KEY) "
            "in your current shell session and retry.",
            file=sys.stderr,
        )
        return 2

    if not PUBLIC_DB_PATH.exists():
        print(
            f"Deployment database not found: {PUBLIC_DB_PATH}\n"
            "Run: python bootstrap_deploy_db.py --build-authorized-public indexes/medicine_catalog_public.sqlite3",
            file=sys.stderr,
        )
        return 2

    # Temporarily point runtime env + retrieval module ONLY for this process
    os.environ["LLM_BASE_URL"] = base_url
    os.environ["LLM_MODEL_ID"] = args.model
    os.environ["LLM_API_KEY"] = api_key
    os.environ["LLM_MAX_TOKENS"] = str(args.max_tokens)

    import llm_client
    import rag_service
    import retrieval

    retrieval.DEFAULT_DB_PATH = PUBLIC_DB_PATH

    print(f"Endpoint: {base_url}")
    print(f"Model:    {args.model}")
    print(f"Catalog:  {PUBLIC_DB_PATH.name} (1,962-record authorized subset)")
    print("-" * 60)

    # Test 1: Direct connectivity & model ID probe (non-medical)
    t0 = time.perf_counter()
    try:
        probe = llm_client.chat_completion(
            messages=[
                {"role": "system", "content": "Return ONLY compact JSON: {\"ok\": true, \"reply\": \"ready\"}."},
                {"role": "user", "content": "Ping"},
            ],
            temperature=0.0,
            max_tokens=128,
            timeout=30.0,
            retries=0,
            base_url=base_url,
            model_id=args.model,
            api_key=api_key,
        )
        probe_ms = int((time.perf_counter() - t0) * 1000)
        parsed_probe = rag_service._extract_json_object(probe["content"])
        print(f"[PASS] Probe 1 (direct chat): HTTP 200 | {probe_ms} ms | json_ok={parsed_probe is not None}")
        print(f"       Returned model: {probe.get('model')} | usage={probe.get('usage')}")
    except llm_client.LLMUnavailableError as exc:
        print(f"[FAIL] Probe 1 (direct chat): {exc}", file=sys.stderr)
        return 1

    # Test 2: Full CareBridge RAG + medical grounding validation (synthetic input only)
    t1 = time.perf_counter()
    rag_result = rag_service.run_pharmacist_rag(
        age=30,
        symptoms="What is Panadol 500mg Tablet used for?",
        confirmed_medicine="Panadol 500mg",
        response_language="en",
    )
    rag_ms = int((time.perf_counter() - t1) * 1000)

    status = rag_result.get("model_status")
    sources = rag_result.get("sources") or []
    structured = rag_result.get("structured") or {}
    val_notes = structured.get("validation_notes") or []

    print("-" * 60)
    print(f"Probe 2 (grounded RAG): model_status={status} | {rag_ms} ms | matched_sources={len(sources)}")
    print(f"Summary:          {structured.get('summary')}")
    print(f"Matched IDs:      {structured.get('matched_record_ids')}")
    print(f"Validation notes: {val_notes if val_notes else 'none (all claims passed)'}")
    print(f"Missing info:     {rag_result.get('missing_information')}")
    if status == "fallback_deterministic":
        print(f"Fallback reason:  {rag_result.get('fallback_reason')}")
        print("\n[WARN] Pipeline fell back to deterministic mode instead of validated LLM JSON.")
        return 1

    print("\nReport summary JSON:")
    print(
        json.dumps(
            {
                "model": args.model,
                "probe_ms": probe_ms,
                "rag_ms": rag_ms,
                "model_status": status,
                "matched_sources": len(sources),
                "validation_notes": val_notes,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
