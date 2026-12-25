"""Client for local Qwen2.5-1.5B-Instruct served via Atomic Chat."""

from __future__ import annotations

import os
import time
from typing import Any, Optional

import httpx

ATOMIC_CHAT_URL = os.getenv("ATOMIC_CHAT_URL", "http://localhost:1337/v1").rstrip("/")
QWEN_MODEL_ID = os.getenv("QWEN_MODEL_ID", "Qwen/qwen2_5-1_5b-instruct-q4_k_m")


class LLMUnavailableError(RuntimeError):
    """Raised when the local LLM endpoint cannot be reached or returns invalid data."""


def check_model_health(
    base_url: Optional[str] = None,
    model_id: Optional[str] = None,
    timeout: float = 5.0,
) -> dict[str, Any]:
    """Check Atomic Chat connectivity and whether the configured Qwen model is loaded."""
    target_url = (base_url or os.getenv("ATOMIC_CHAT_URL", ATOMIC_CHAT_URL)).rstrip("/")
    target_model = model_id or os.getenv("QWEN_MODEL_ID", QWEN_MODEL_ID)

    try:
        with httpx.Client(timeout=httpx.Timeout(timeout, connect=min(timeout, 3.0))) as client:
            resp = client.get(f"{target_url}/models")
            resp.raise_for_status()
            payload = resp.json()
    except httpx.ConnectError as exc:
        return {
            "status": "unreachable",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": [],
            "error": f"Connection refused or server not reachable: {exc}",
        }
    except httpx.TimeoutException as exc:
        return {
            "status": "unreachable",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": [],
            "error": f"Health check timed out: {exc}",
        }
    except (httpx.HTTPStatusError, ValueError) as exc:
        return {
            "status": "unreachable",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": [],
            "error": f"Unexpected response from model server: {exc}",
        }

    models_data = payload.get("data", []) if isinstance(payload, dict) else []
    available_models = [
        str(item.get("id"))
        for item in models_data
        if isinstance(item, dict) and item.get("id")
    ]

    exact_match = any(m.lower() == target_model.lower() for m in available_models)
    if exact_match:
        return {
            "status": "connected",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": available_models,
            "error": None,
        }

    return {
        "status": "model_not_found",
        "base_url": target_url,
        "configured_model": target_model,
        "available_models": available_models,
        "error": (
            f"Configured model '{target_model}' was not listed in /models "
            f"(found: {', '.join(available_models) if available_models else 'none'})."
        ),
    }


def chat_completion(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.15,
    max_tokens: int = 450,
    timeout: float = 60.0,
    retries: int = 1,
    base_url: Optional[str] = None,
    model_id: Optional[str] = None,
) -> dict[str, Any]:
    """Send a chat completion request to Atomic Chat OpenAI-compatible API.

    Optimized for 8 GB RAM CPU inference: compact max_tokens, bounded timeout,
    one automatic retry on transient timeout/5xx, and wall-clock latency_ms.
    """
    target_url = (base_url or os.getenv("ATOMIC_CHAT_URL", ATOMIC_CHAT_URL)).rstrip("/")
    target_model = model_id or os.getenv("QWEN_MODEL_ID", QWEN_MODEL_ID)

    request_body = {
        "model": target_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }

    last_exc: Optional[Exception] = None
    attempts = max(1, retries + 1)
    for attempt in range(attempts):
        started = time.perf_counter()
        try:
            with httpx.Client(timeout=httpx.Timeout(timeout, connect=5.0)) as client:
                resp = client.post(f"{target_url}/chat/completions", json=request_body)
                if resp.status_code >= 500 and attempt < attempts - 1:
                    last_exc = LLMUnavailableError(f"Atomic Chat HTTP {resp.status_code}")
                    continue
                resp.raise_for_status()
                payload = resp.json()
            latency_ms = int((time.perf_counter() - started) * 1000)
            break
        except httpx.ConnectError as exc:
            raise LLMUnavailableError(f"Atomic Chat unreachable at {target_url}: {exc}") from exc
        except httpx.TimeoutException as exc:
            last_exc = LLMUnavailableError(f"Atomic Chat request timed out after {timeout}s: {exc}")
            if attempt < attempts - 1:
                continue
            raise last_exc from exc
        except httpx.HTTPStatusError as exc:
            raise LLMUnavailableError(
                f"Atomic Chat returned HTTP {exc.response.status_code}: {exc.response.text[:240]}"
            ) from exc
        except ValueError as exc:
            raise LLMUnavailableError(f"Atomic Chat returned malformed JSON: {exc}") from exc
    else:
        raise last_exc or LLMUnavailableError("Atomic Chat request failed.")

    try:
        content = payload["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMUnavailableError(
            "Atomic Chat response missing choices[0].message.content"
        ) from exc

    if not isinstance(content, str) or not content.strip():
        raise LLMUnavailableError("Atomic Chat returned an empty completion.")

    return {
        "content": content,
        "model": payload.get("model") or target_model,
        "usage": payload.get("usage"),
        "latency_ms": latency_ms,
    }
