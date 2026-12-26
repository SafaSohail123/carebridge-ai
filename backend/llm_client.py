"""Client for local Qwen2.5-1.5B-Instruct served via Atomic Chat.

Phase 2 performance optimizations for 8 GB RAM CPU laptops:
- Persistent pooled `httpx.Client` (reuses TCP keep-alive connections).
- Lightweight 10-second TTL cache on `check_model_health()` to avoid redundant
  `/models` probes on repeated requests.
- Bounded compact `max_tokens`, deterministic `temperature`, and bounded retries.
"""

from __future__ import annotations

import os
import threading
import time
from typing import Any, Optional

import httpx

from runtime_paths import is_serverless_runtime

ATOMIC_CHAT_URL = os.getenv(
    "LLM_BASE_URL",
    os.getenv("ATOMIC_CHAT_URL", "http://localhost:1337/v1"),
).rstrip("/")
QWEN_MODEL_ID = os.getenv(
    "LLM_MODEL_ID",
    os.getenv("QWEN_MODEL_ID", "Qwen/qwen2_5-1_5b-instruct-q4_k_m"),
)
HEALTH_CACHE_TTL_SEC = 10.0

ONLINE_UNAVAILABLE_MESSAGE = (
    "Hosted Qwen inference is unavailable online until a verified remote "
    "inference endpoint is configured. Grounded database reference mode is "
    "active; local Atomic Chat remains available locally."
)


def _resolve_api_key() -> Optional[str]:
    # Strictly use LLM_API_KEY; never leak HF_TOKEN to external LLM endpoints.
    key = (os.getenv("LLM_API_KEY") or "").strip()
    return key or None


def _auth_headers(api_key: Optional[str] = None) -> dict[str, str]:
    token = (api_key if api_key is not None else _resolve_api_key()) or ""
    token = token.strip()
    if token:
        return {"Authorization": f"Bearer {token}"}
    return {}


def _is_online_llm_unconfigured(base_url: Optional[str]) -> bool:
    """On serverless runtimes, report Qwen unavailable unless a remote HTTPS LLM_BASE_URL is set."""
    if not is_serverless_runtime():
        return False
    explicit = (base_url or os.getenv("LLM_BASE_URL") or "").strip()
    if not explicit:
        return True
    return not _is_remote_https_url(explicit)

_CLIENT_LOCK = threading.Lock()
_SHARED_CLIENT: Optional[httpx.Client] = None
_HEALTH_LOCK = threading.Lock()
_HEALTH_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}


def _get_shared_client() -> httpx.Client:
    global _SHARED_CLIENT
    with _CLIENT_LOCK:
        if _SHARED_CLIENT is None or _SHARED_CLIENT.is_closed:
            _SHARED_CLIENT = httpx.Client(
                limits=httpx.Limits(max_keepalive_connections=4, max_connections=8),
                timeout=httpx.Timeout(60.0, connect=5.0),
            )
        return _SHARED_CLIENT


class LLMUnavailableError(RuntimeError):
    """Raised when the local LLM endpoint cannot be reached or returns invalid data."""


def _is_remote_https_url(url: str) -> bool:
    lower = url.lower()
    if not lower.startswith("https://"):
        return False
    return not any(host in lower for host in ("//localhost", "//127.0.0.1", "//[::1]"))


def check_model_health(
    base_url: Optional[str] = None,
    model_id: Optional[str] = None,
    timeout: float = 5.0,
    force_refresh: bool = False,
    api_key: Optional[str] = None,
) -> dict[str, Any]:
    """Check Atomic Chat or OpenAI-compatible router connectivity and model availability."""
    target_model = (
        model_id
        or os.getenv("LLM_MODEL_ID")
        or os.getenv("QWEN_MODEL_ID")
        or QWEN_MODEL_ID
    )
    if _is_online_llm_unconfigured(base_url):
        return {
            "status": "unavailable_online",
            "base_url": "unconfigured",
            "configured_model": target_model,
            "available_models": [],
            "error": ONLINE_UNAVAILABLE_MESSAGE,
        }
    target_url = (
        base_url
        or os.getenv("LLM_BASE_URL")
        or os.getenv("ATOMIC_CHAT_URL")
        or ATOMIC_CHAT_URL
    ).rstrip("/")
    headers = _auth_headers(api_key)
    cache_key = f"{target_url}|{target_model}|{bool(headers)}"

    if not force_refresh:
        with _HEALTH_LOCK:
            cached = _HEALTH_CACHE.get(cache_key)
            if cached and (time.monotonic() - cached[0]) < HEALTH_CACHE_TTL_SEC:
                return dict(cached[1])

    client = _get_shared_client()
    try:
        resp = client.get(
            f"{target_url}/models",
            headers=headers,
            timeout=httpx.Timeout(timeout, connect=min(timeout, 3.0)),
        )
        resp.raise_for_status()
        payload = resp.json()
    except httpx.ConnectError as exc:
        result = {
            "status": "unreachable",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": [],
            "error": f"Connection refused or server not reachable: {exc}",
        }
        with _HEALTH_LOCK:
            _HEALTH_CACHE[cache_key] = (time.monotonic(), dict(result))
        return result
    except httpx.TimeoutException as exc:
        result = {
            "status": "unreachable",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": [],
            "error": f"Health check timed out: {exc}",
        }
        with _HEALTH_LOCK:
            _HEALTH_CACHE[cache_key] = (time.monotonic(), dict(result))
        return result
    except httpx.HTTPStatusError as exc:
        if (
            exc.response.status_code == 404
            and _is_remote_https_url(target_url)
            and bool(headers)
        ):
            # Some remote OpenAI-compatible endpoints (e.g., Cloudflare Workers AI
            # `/ai/v1`) expose `/chat/completions` without implementing `/models`.
            result = {
                "status": "configured",
                "base_url": target_url,
                "configured_model": target_model,
                "available_models": [target_model],
                "error": None,
            }
        else:
            result = {
                "status": "unreachable",
                "base_url": target_url,
                "configured_model": target_model,
                "available_models": [],
                "error": f"Unexpected response from model server: {exc}",
            }
        with _HEALTH_LOCK:
            _HEALTH_CACHE[cache_key] = (time.monotonic(), dict(result))
        return result
    except ValueError as exc:
        result = {
            "status": "unreachable",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": [],
            "error": f"Unexpected response from model server: {exc}",
        }
        with _HEALTH_LOCK:
            _HEALTH_CACHE[cache_key] = (time.monotonic(), dict(result))
        return result

    models_data = payload.get("data", []) if isinstance(payload, dict) else []
    available_models = [
        str(item.get("id"))
        for item in models_data
        if isinstance(item, dict) and item.get("id")
    ]

    base_target = target_model.split(":", 1)[0].lower()
    exact_match = any(
        m.lower() == target_model.lower() or m.lower() == base_target
        for m in available_models
    )
    if exact_match:
        result = {
            "status": "connected",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": available_models,
            "error": None,
        }
    else:
        result = {
            "status": "model_not_found",
            "base_url": target_url,
            "configured_model": target_model,
            "available_models": available_models,
            "error": (
                f"Configured model '{target_model}' was not listed in /models "
                f"(found: {', '.join(available_models) if available_models else 'none'})."
            ),
        }

    with _HEALTH_LOCK:
        _HEALTH_CACHE[cache_key] = (time.monotonic(), dict(result))
    return result


def _resolve_timeout(timeout: Optional[float]) -> float:
    if timeout is not None:
        return max(15.0, min(120.0, float(timeout)))
    raw = (os.getenv("LLM_TIMEOUT_SEC") or "").strip()
    if not raw:
        return 65.0
    try:
        return max(15.0, min(120.0, float(raw)))
    except ValueError:
        return 65.0


def chat_completion(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.1,
    max_tokens: Optional[int] = None,
    timeout: Optional[float] = None,
    retries: int = 1,
    base_url: Optional[str] = None,
    model_id: Optional[str] = None,
    api_key: Optional[str] = None,
) -> dict[str, Any]:
    """Send a chat completion request to Atomic Chat or OpenAI-compatible router API.

    Optimized for 8 GB RAM CPU inference locally (default max_tokens=480) and
    authenticated Ngrok / OpenAI-compatible gateways in cloud deployment.
    """
    if _is_online_llm_unconfigured(base_url):
        raise LLMUnavailableError(ONLINE_UNAVAILABLE_MESSAGE)
    target_url = (
        base_url
        or os.getenv("LLM_BASE_URL")
        or os.getenv("ATOMIC_CHAT_URL")
        or ATOMIC_CHAT_URL
    ).rstrip("/")
    target_model = (
        model_id
        or os.getenv("LLM_MODEL_ID")
        or os.getenv("QWEN_MODEL_ID")
        or QWEN_MODEL_ID
    )
    headers = _auth_headers(api_key)
    effective_timeout = _resolve_timeout(timeout)

    effective_max_tokens = max_tokens
    if effective_max_tokens is None:
        raw_max = os.getenv("LLM_MAX_TOKENS", "").strip()
        try:
            parsed_max = int(raw_max) if raw_max else 0
        except ValueError:
            parsed_max = 0
        effective_max_tokens = parsed_max if parsed_max > 0 else 480

    request_body = {
        "model": target_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": effective_max_tokens,
    }

    client = _get_shared_client()
    last_exc: Optional[Exception] = None
    attempts = max(1, retries + 1)
    for attempt in range(attempts):
        started = time.perf_counter()
        try:
            resp = client.post(
                f"{target_url}/chat/completions",
                headers=headers,
                json=request_body,
                timeout=httpx.Timeout(effective_timeout, connect=5.0),
            )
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
            last_exc = LLMUnavailableError(
                f"Atomic Chat request timed out after {effective_timeout}s: {exc}"
            )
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
