"""Build authorized public SQLite export and bootstrap runtime DBs on cloud hosts.

Modes:
  --build-authorized-public <output_db_path>
      Exports ONLY authorized public regulatory/formulary records
      (`authority_type IN ('official_drap', 'drap_formulary_reference')`),
      excluding all third-party CSV/XLSX rows, plus `official_documents` and
      `catalog_conflicts_audit` metadata, with a freshly rebuilt FTS5 index.

  --build-authorized-directory <output_db_path> [--public-hospitals-only]
      Exports factual institutional hospital pointers ONLY (0 scraped
      third-party/private doctor profile rows). Use `--public-hospitals-only`
      to restrict to the 19 government/public hospitals (`type = 'public'`).

  --ensure-runtime-dbs
      Startup helper for ephemeral cloud filesystems (e.g., Render free tier).
      If `backend/indexes/medicine_catalog.sqlite3` or
      `backend/indexes/healthcare_directory.sqlite3` are absent and
      `CATALOG_HF_REPO` is configured, downloads gzip-compressed SQLite files
      from that Hugging Face dataset repo using server-side `HF_DATASET_TOKEN`
      (read-only, scoped strictly to that dataset repo; falls back to `HF_TOKEN`
      only if `HF_DATASET_TOKEN` is unset).
"""

from __future__ import annotations

import argparse
import gzip
import os
import shutil
import sqlite3
import sys
import threading
import time
from pathlib import Path
from typing import Any

from runtime_paths import (
    get_directory_db_path,
    get_hf_cache_dir,
    get_medicine_db_path,
    get_runtime_indexes_dir,
    is_serverless_runtime,
)

BASE_DIR = Path(__file__).resolve().parent
INDEXES_DIR = BASE_DIR / "indexes"
_DEFAULT_SOURCE_MED_DB = INDEXES_DIR / "medicine_catalog.sqlite3"
_DEFAULT_HEALTHCARE_DB = INDEXES_DIR / "healthcare_directory.sqlite3"
SOURCE_MED_DB = _DEFAULT_SOURCE_MED_DB
HEALTHCARE_DB = _DEFAULT_HEALTHCARE_DB

AUTHORIZED_AUTHORITIES = ("official_drap", "drap_formulary_reference")


def _resolve_runtime_db_targets() -> tuple[Path, Path]:
    """Use runtime_paths (/tmp on Vercel, indexes/ locally) unless module globals are overridden."""
    med_db = SOURCE_MED_DB if SOURCE_MED_DB != _DEFAULT_SOURCE_MED_DB else get_medicine_db_path()
    dir_db = HEALTHCARE_DB if HEALTHCARE_DB != _DEFAULT_HEALTHCARE_DB else get_directory_db_path()
    return med_db, dir_db

_BOOTSTRAP_LOCK = threading.Lock()
_BOOTSTRAP_RETRY_COOLDOWN_SEC = 15.0
_LAST_BOOTSTRAP_ERROR: str | None = None
_LAST_BOOTSTRAP_FAILURE_AT: float = 0.0


def _reset_bootstrap_state() -> None:
    """Reset lazy bootstrap cooldown state (used by unit tests)."""
    global _LAST_BOOTSTRAP_ERROR, _LAST_BOOTSTRAP_FAILURE_AT
    with _BOOTSTRAP_LOCK:
        _LAST_BOOTSTRAP_ERROR = None
        _LAST_BOOTSTRAP_FAILURE_AT = 0.0


def build_authorized_public_db(output_path: Path, source_path: Path = SOURCE_MED_DB) -> dict[str, object]:
    """Create a compact SQLite FTS5 DB containing only official DRAP & formulary rows."""
    if not source_path.exists():
        raise FileNotFoundError(f"Source medicine catalog not found: {source_path}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()

    src = sqlite3.connect(str(source_path))
    dst = sqlite3.connect(str(output_path))
    try:
        # Mirror table schemas verbatim from source
        for table_name in ("medicines", "official_documents", "catalog_conflicts_audit"):
            row = src.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?",
                (table_name,),
            ).fetchone()
            if row and row[0]:
                dst.execute(row[0])

        # Copy indexes on medicines
        for (idx_sql,) in src.execute(
            "SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='medicines' AND sql IS NOT NULL"
        ).fetchall():
            dst.execute(idx_sql)

        # Copy ONLY authorized public records (no third_party CSV/XLSX rows)
        med_cols = [r[1] for r in src.execute("PRAGMA table_info(medicines)").fetchall()]
        col_list = ", ".join(med_cols)
        placeholders = ", ".join("?" for _ in med_cols)
        auth_rows = src.execute(
            f"SELECT {col_list} FROM medicines WHERE authority_type IN (?, ?) ORDER BY id",
            AUTHORIZED_AUTHORITIES,
        ).fetchall()
        dst.executemany(f"INSERT INTO medicines ({col_list}) VALUES ({placeholders})", auth_rows)
        auth_ids = {int(r[0]) for r in auth_rows}

        # Copy official_documents rows (all belong to DRAP SmPC / gov.pk NEML)
        if dst.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='official_documents'").fetchone():
            doc_cols = [r[1] for r in src.execute("PRAGMA table_info(official_documents)").fetchall()]
            d_list = ", ".join(doc_cols)
            d_ph = ", ".join("?" for _ in doc_cols)
            docs = src.execute(f"SELECT {d_list} FROM official_documents").fetchall()
            dst.executemany(f"INSERT INTO official_documents ({d_list}) VALUES ({d_ph})", docs)

        # Copy only conflict audit rows referencing authorized medicine IDs
        if dst.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='catalog_conflicts_audit'").fetchone():
            c_cols = [r[1] for r in src.execute("PRAGMA table_info(catalog_conflicts_audit)").fetchall()]
            c_list = ", ".join(c_cols)
            c_ph = ", ".join("?" for _ in c_cols)
            conflicts = src.execute(f"SELECT {c_list} FROM catalog_conflicts_audit").fetchall()
            med_id_idx = c_cols.index("medicine_id")
            kept_conflicts = [
                row for row in conflicts if row[med_id_idx] in auth_ids
            ]
            if kept_conflicts:
                dst.executemany(
                    f"INSERT INTO catalog_conflicts_audit ({c_list}) VALUES ({c_ph})",
                    kept_conflicts,
                )

        # Recreate FTS5 virtual table and rebuild index
        fts_row = src.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='medicines_fts'"
        ).fetchone()
        if not fts_row or not fts_row[0]:
            raise RuntimeError("Source database is missing medicines_fts schema.")
        dst.execute(fts_row[0])
        dst.execute("INSERT INTO medicines_fts(medicines_fts) VALUES('rebuild');")
        dst.commit()

        # Compact file size
        dst.execute("VACUUM;")
        dst.commit()

        total_meds = int(dst.execute("SELECT COUNT(*) FROM medicines").fetchone()[0])
        by_auth = dict(
            dst.execute("SELECT authority_type, COUNT(*) FROM medicines GROUP BY authority_type").fetchall()
        )
        total_docs = int(dst.execute("SELECT COUNT(*) FROM official_documents").fetchone()[0])
        total_conflicts = int(dst.execute("SELECT COUNT(*) FROM catalog_conflicts_audit").fetchone()[0])
    finally:
        src.close()
        dst.close()

    size_mb = output_path.stat().st_size / (1024 * 1024)
    return {
        "output_path": str(output_path),
        "total_records": total_meds,
        "by_authority": by_auth,
        "official_documents": total_docs,
        "conflicts_audit": total_conflicts,
        "size_mb": round(size_mb, 3),
    }


def build_authorized_directory_db(
    output_path: Path,
    source_path: Path = HEALTHCARE_DB,
    public_only: bool = False,
    include_public_hospital_doctors: bool = False,
) -> dict[str, object]:
    """Create a clean directory DB containing institutional hospital pointers and optionally public-hospital doctors."""
    if not source_path.exists():
        raise FileNotFoundError(f"Source healthcare directory not found: {source_path}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()

    src = sqlite3.connect(str(source_path))
    dst = sqlite3.connect(str(output_path))
    try:
        for table_name in ("hospitals", "doctors"):
            row = src.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?",
                (table_name,),
            ).fetchone()
            if not row or not row[0]:
                raise RuntimeError(f"Source directory is missing '{table_name}' table schema.")
            dst.execute(row[0])

        for (idx_sql,) in src.execute(
            "SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name IN ('hospitals', 'doctors') AND sql IS NOT NULL"
        ).fetchall():
            dst.execute(idx_sql)

        fts_row = src.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='doctors_fts'"
        ).fetchone()
        if fts_row and fts_row[0]:
            dst.execute(fts_row[0])

        hosp_cols = [r[1] for r in src.execute("PRAGMA table_info(hospitals)").fetchall()]
        col_list = ", ".join(hosp_cols)
        placeholders = ", ".join("?" for _ in hosp_cols)
        if public_only:
            hosp_rows = src.execute(
                f"SELECT {col_list} FROM hospitals WHERE lower(type) = 'public' ORDER BY id"
            ).fetchall()
        else:
            hosp_rows = src.execute(
                f"SELECT {col_list} FROM hospitals ORDER BY id"
            ).fetchall()
        dst.executemany(f"INSERT INTO hospitals ({col_list}) VALUES ({placeholders})", hosp_rows)

        if include_public_hospital_doctors:
            doc_cols = [r[1] for r in src.execute("PRAGMA table_info(doctors)").fetchall()]
            d_list = ", ".join(f"d.{c}" for c in doc_cols)
            d_ins_list = ", ".join(doc_cols)
            d_ph = ", ".join("?" for _ in doc_cols)
            doc_rows = src.execute(
                f"SELECT {d_list} FROM doctors d "
                "JOIN hospitals h ON d.hospital_id = h.id "
                "WHERE lower(h.type) = 'public' ORDER BY d.id"
            ).fetchall()
            if doc_rows:
                dst.executemany(
                    f"INSERT INTO doctors ({d_ins_list}) VALUES ({d_ph})", doc_rows
                )
            if fts_row and fts_row[0]:
                dst.execute("INSERT INTO doctors_fts(doctors_fts) VALUES('rebuild');")

        dst.commit()

        dst.execute("VACUUM;")
        dst.commit()

        total_hospitals = int(dst.execute("SELECT COUNT(*) FROM hospitals").fetchone()[0])
        by_type = dict(
            dst.execute("SELECT type, COUNT(*) FROM hospitals GROUP BY type").fetchall()
        )
        total_doctors = int(dst.execute("SELECT COUNT(*) FROM doctors").fetchone()[0])
        doctors_with_schedule = int(
            dst.execute(
                "SELECT COUNT(*) FROM doctors "
                "WHERE trim(coalesce(consultation_days, '')) != '' "
                "OR trim(coalesce(consultation_timings, '')) != ''"
            ).fetchone()[0]
        )
    finally:
        src.close()
        dst.close()

    size_mb = output_path.stat().st_size / (1024 * 1024)
    return {
        "output_path": str(output_path),
        "public_only": public_only,
        "include_public_hospital_doctors": include_public_hospital_doctors,
        "total_hospitals": total_hospitals,
        "by_type": by_type,
        "total_doctors": total_doctors,
        "doctors_with_schedule": doctors_with_schedule,
        "size_mb": round(size_mb, 3),
    }


def _download_gz_db(repo_id: str, filename: str, dest: Path, token: str | None) -> bool:
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    from huggingface_hub import hf_hub_download

    if dest.exists() and dest.stat().st_size > 1024:
        print(f"[bootstrap] Using existing {dest.name} ({dest.stat().st_size / (1024 * 1024):.2f} MB)")
        return True

    dest.parent.mkdir(parents=True, exist_ok=True)
    use_tmp_cache = is_serverless_runtime() or bool((os.getenv("CAREBRIDGE_DATA_DIR") or "").strip())
    cache_dir = get_hf_cache_dir() if use_tmp_cache else None
    if cache_dir is not None:
        cache_dir.mkdir(parents=True, exist_ok=True)

    print(f"[bootstrap] Downloading {filename} from dataset repo {repo_id}...")
    dl_kwargs: dict[str, Any] = {
        "repo_id": repo_id,
        "filename": filename,
        "repo_type": "dataset",
        "token": token or None,
    }
    if cache_dir is not None:
        dl_kwargs["cache_dir"] = str(cache_dir)

    local_gz = hf_hub_download(**dl_kwargs)
    tmp_path = dest.with_suffix(dest.suffix + ".tmp")
    if filename.endswith(".gz"):
        with gzip.open(local_gz, "rb") as src_f, tmp_path.open("wb") as dst_f:
            shutil.copyfileobj(src_f, dst_f)
    else:
        shutil.copy2(local_gz, tmp_path)
    tmp_path.replace(dest)

    # Free ephemeral /tmp disk space on serverless after decompressing.
    if cache_dir is not None:
        try:
            local_path = Path(local_gz).resolve()
            if cache_dir.resolve() in local_path.parents and local_path.exists():
                local_path.unlink()
        except OSError:
            pass

    print(f"[bootstrap] Ready: {dest.name} ({dest.stat().st_size / (1024 * 1024):.2f} MB)")
    return True


def _db_ready(path: Path) -> bool:
    return path.exists() and path.stat().st_size > 1024


def ensure_runtime_dbs_ready() -> dict[str, Any]:
    """Thread-safe lazy SQLite bootstrap for Vercel serverless cold starts and local CLI."""
    global _LAST_BOOTSTRAP_ERROR, _LAST_BOOTSTRAP_FAILURE_AT

    med_db, dir_db = _resolve_runtime_db_targets()

    if _db_ready(med_db) and _db_ready(dir_db):
        return {
            "ready": True,
            "medicine_db_exists": True,
            "directory_db_exists": True,
            "error": None,
        }

    with _BOOTSTRAP_LOCK:
        # Re-check after acquiring lock
        med_db, dir_db = _resolve_runtime_db_targets()
        if _db_ready(med_db) and _db_ready(dir_db):
            return {
                "ready": True,
                "medicine_db_exists": True,
                "directory_db_exists": True,
                "error": None,
            }

        repo_id = (os.getenv("CATALOG_HF_REPO") or "").strip()
        if not repo_id:
            return {
                "ready": _db_ready(med_db) and _db_ready(dir_db),
                "medicine_db_exists": _db_ready(med_db),
                "directory_db_exists": _db_ready(dir_db),
                "error": "CATALOG_HF_REPO is not configured.",
            }

        now = time.monotonic()
        if (
            _LAST_BOOTSTRAP_ERROR is not None
            and (now - _LAST_BOOTSTRAP_FAILURE_AT) < _BOOTSTRAP_RETRY_COOLDOWN_SEC
        ):
            return {
                "ready": _db_ready(med_db) and _db_ready(dir_db),
                "medicine_db_exists": _db_ready(med_db),
                "directory_db_exists": _db_ready(dir_db),
                "error": _LAST_BOOTSTRAP_ERROR,
            }

        get_runtime_indexes_dir().mkdir(parents=True, exist_ok=True)
        token = (os.getenv("HF_DATASET_TOKEN") or os.getenv("HF_TOKEN") or "").strip() or None
        med_filename = (os.getenv("MED_DB_FILENAME") or "medicine_catalog_public.sqlite3.gz").strip()
        dir_filename = (os.getenv("DIR_DB_FILENAME") or "healthcare_directory_public.sqlite3.gz").strip()

        try:
            if not _db_ready(med_db):
                _download_gz_db(repo_id, med_filename, med_db, token)
            if not _db_ready(dir_db):
                _download_gz_db(repo_id, dir_filename, dir_db, token)
            _LAST_BOOTSTRAP_ERROR = None
            _LAST_BOOTSTRAP_FAILURE_AT = 0.0
            return {
                "ready": True,
                "medicine_db_exists": _db_ready(med_db),
                "directory_db_exists": _db_ready(dir_db),
                "error": None,
            }
        except Exception as exc:
            # Never store or print tokens; keep error message sanitized to exception type.
            safe_error = f"Database bootstrap failed ({type(exc).__name__})."
            print(f"[bootstrap] ERROR downloading runtime DBs: {safe_error}", file=sys.stderr)
            _LAST_BOOTSTRAP_ERROR = safe_error
            _LAST_BOOTSTRAP_FAILURE_AT = time.monotonic()
            return {
                "ready": False,
                "medicine_db_exists": _db_ready(med_db),
                "directory_db_exists": _db_ready(dir_db),
                "error": safe_error,
            }


def ensure_runtime_dbs() -> int:
    """Download read-only runtime SQLite DBs on cloud boot if missing."""
    result = ensure_runtime_dbs_ready()
    if result["ready"]:
        return 0
    if not (os.getenv("CATALOG_HF_REPO") or "").strip():
        print(
            "[bootstrap] CATALOG_HF_REPO is not set; skipping remote DB download. "
            "Set CATALOG_HF_REPO to auto-bootstrap read-only SQLite databases on startup."
        )
        return 0
    return 1


def main() -> None:
    parser = argparse.ArgumentParser(description="CareBridge Deployment Database Bootstrap Utility")
    parser.add_argument(
        "--build-authorized-public",
        metavar="OUTPUT_PATH",
        help="Export only official_drap + drap_formulary_reference rows into a clean SQLite FTS5 DB.",
    )
    parser.add_argument(
        "--build-authorized-directory",
        metavar="OUTPUT_PATH",
        help="Export factual institutional hospital pointers only (0 scraped doctor rows).",
    )
    parser.add_argument(
        "--public-hospitals-only",
        action="store_true",
        help="With --build-authorized-directory, keep only public government hospitals (type = 'public').",
    )
    parser.add_argument(
        "--include-public-hospital-doctors",
        action="store_true",
        help=(
            "With --build-authorized-directory, also include doctors affiliated with "
            "public government hospitals (lower(h.type) = 'public') and rebuild doctors_fts."
        ),
    )
    parser.add_argument(
        "--ensure-runtime-dbs",
        action="store_true",
        help="Download missing read-only SQLite DBs from CATALOG_HF_REPO on cloud startup.",
    )
    args = parser.parse_args()

    if args.build_authorized_public:
        import json

        result = build_authorized_public_db(Path(args.build_authorized_public))
        print(json.dumps(result, indent=2))
        return

    if args.build_authorized_directory:
        import json

        result = build_authorized_directory_db(
            Path(args.build_authorized_directory),
            public_only=args.public_hospitals_only,
            include_public_hospital_doctors=args.include_public_hospital_doctors,
        )
        print(json.dumps(result, indent=2))
        return

    if args.ensure_runtime_dbs:
        raise SystemExit(ensure_runtime_dbs())

    parser.print_help()


if __name__ == "__main__":
    main()
