"""Runtime path & SQLite connection helpers for local and Vercel serverless execution."""

from __future__ import annotations

import os
import sqlite3
import tempfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
LOCAL_INDEXES_DIR = BACKEND_DIR / "indexes"


def is_serverless_runtime() -> bool:
    """Return True when running on Vercel or another read-only serverless runtime."""
    return any(
        bool((os.getenv(name) or "").strip())
        for name in ("VERCEL", "VERCEL_ENV", "AWS_LAMBDA_FUNCTION_NAME")
    )


def get_runtime_indexes_dir() -> Path:
    """Resolve the writable SQLite directory (ephemeral /tmp on serverless, local indexes/ otherwise)."""
    override = (os.getenv("CAREBRIDGE_DATA_DIR") or "").strip()
    if override:
        return Path(override)
    if is_serverless_runtime():
        return Path(tempfile.gettempdir()) / "carebridge_indexes"
    return LOCAL_INDEXES_DIR


def get_medicine_db_path() -> Path:
    """Return the active medicine catalog SQLite path."""
    return get_runtime_indexes_dir() / "medicine_catalog.sqlite3"


def get_directory_db_path() -> Path:
    """Return the active healthcare directory SQLite path."""
    return get_runtime_indexes_dir() / "healthcare_directory.sqlite3"


def get_hf_cache_dir() -> Path:
    """Return a writable cache directory for Hugging Face downloads on serverless hosts."""
    return Path(tempfile.gettempdir()) / "carebridge_hf_cache"


def open_sqlite_readonly(path: Path) -> sqlite3.Connection:
    """Open SQLite safely for concurrent read-only queries on serverless Fluid Compute."""
    if is_serverless_runtime():
        uri = f"file:{path.resolve().as_posix()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=15.0, check_same_thread=False)
    else:
        conn = sqlite3.connect(str(path), timeout=15.0)
    conn.row_factory = sqlite3.Row
    return conn
