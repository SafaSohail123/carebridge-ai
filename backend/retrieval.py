"""SQLite FTS5 + BM25 medicine retrieval for CareBridge."""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any, Optional

from form_detection import (
    SUPPORTED_DOSAGE_FORMS,
    build_dosage_form_sql_filter,
    detect_dosage_form,
)
from runtime_paths import get_medicine_db_path, open_sqlite_readonly

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "indexes" / "medicine_catalog.sqlite3"
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9]+")

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "could",
    "do", "does", "for", "from", "give", "got", "have", "has", "had", "how",
    "i", "if", "in", "into", "is", "it", "its", "like", "me", "mild", "my",
    "need", "no", "not", "of", "on", "or", "our", "please", "reported",
    "safe", "should", "side", "some", "take", "taking", "tell", "that",
    "the", "their", "then", "there", "these", "this", "to", "too", "use",
    "used", "uses", "using", "very", "want", "was", "what", "when", "which",
    "who", "will", "with", "would", "you", "your", "medicine", "medicines",
    "tablet", "tablets", "capsule", "capsules", "syrup", "drops", "dose",
    "dosage", "symptom", "symptoms", "effect", "effects", "about", "after",
    "before", "also", "any", "been", "day", "days", "every", "feeling",
    "feel", "have", "help", "info", "information", "know", "much", "now",
    "only", "other", "pain", "person", "problem", "review", "severe",
    "since", "someone", "still", "time", "today", "treat", "treatment",
    "week", "weeks", "yesterday", "year", "years", "old", "kg", "mg",
    # Common Roman Urdu filler words (prevent prefix hits like "hai" -> "hair loss")
    "hai", "hain", "aur", "mein", "main", "ka", "ki", "ke", "ko", "se",
    "ho", "rahi", "raha", "rahe", "mujhe", "mujh", "mera", "meri", "mere",
    "bhi", "kya", "kar", "karna", "bahut", "zyada", "kam", "din", "tha", "thi",
    "ye", "yeh", "wo", "woh", "par", "pe", "sar", "sir", "dard",
}

PRESCRIPTION_FILTER_MAP = {
    "rx": "Prescription Required",
    "otc": "No Prescription Required",
}

BM25_WEIGHTS = (
    "10.0, 8.0, 6.0, 4.0, 2.0, 2.0, "
    "2.5, 3.0, 1.5, 1.5, 1.5, 1.5, "
    "2.0, 1.5, 1.5, 1.0"
)


def _parse_json_list(raw: Optional[str]) -> Optional[list[str]]:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(item) for item in parsed]
    except json.JSONDecodeError:
        pass
    return None


def _build_fts_query(query: str, operator: str = "AND") -> Optional[str]:
    """Convert a user query into a safe FTS5 prefix query."""
    tokens = TOKEN_PATTERN.findall(query.strip())
    if not tokens:
        return None
    seen: set[str] = set()
    unique_tokens: list[str] = []
    for token in tokens:
        low = token.lower()
        if low not in seen:
            seen.add(low)
            unique_tokens.append(token)
    joiner = f" {operator} "
    return joiner.join(f'"{token}"*' for token in unique_tokens)


def _parse_json_dict(raw: Optional[str]) -> Optional[dict[str, Any]]:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    return None


def _row_to_record(row: sqlite3.Row, score: Optional[float] = None) -> dict[str, Any]:
    keys = set(row.keys())
    norm_form, form_source = detect_dosage_form(row["formulation"], row["name"])
    record: dict[str, Any] = {
        "id": row["id"],
        "source_file": row["source_file"],
        "source_record_id": row["source_record_id"],
        "source_row_number": row["source_row_number"],
        "variant_index": row["variant_index"],
        "authority_type": row["authority_type"],
        "verification_status": row["verification_status"],
        "jurisdiction": row["jurisdiction"],
        "name": row["name"],
        "normalized_name": row["normalized_name"],
        "ingredients": _parse_json_list(row["ingredients"]),
        "generic_name": row["generic_name"] if "generic_name" in keys else None,
        "strength": row["strength"],
        "formulation": row["formulation"],
        "normalized_dosage_form": norm_form,
        "dosage_form_source": form_source,
        "route_of_administration": row["route_of_administration"] if "route_of_administration" in keys else None,
        "release_type": row["release_type"] if "release_type" in keys else None,
        "manufacturer": row["manufacturer"],
        "dosage_administration": row["dosage_administration"],
        "frequency": row["frequency"] if "frequency" in keys else None,
        "treatment_duration": row["treatment_duration"] if "treatment_duration" in keys else None,
        "max_dose": row["max_dose"] if "max_dose" in keys else None,
        "reported_uses": _parse_json_list(row["reported_uses"]),
        "side_effects": _parse_json_list(row["side_effects"]),
        "contraindications": _parse_json_list(row["contraindications"]),
        "interactions": _parse_json_list(row["interactions"]),
        "warnings": _parse_json_list(row["warnings"]),
        "pregnancy_breastfeeding_warnings": row["pregnancy_breastfeeding_warnings"] if "pregnancy_breastfeeding_warnings" in keys else None,
        "storage_instructions": row["storage_instructions"] if "storage_instructions" in keys else None,
        "prescription_status": row["prescription_status"],
        "age_restriction": row["age_restriction"],
        "available_in": row["available_in"],
        "price": row["price"],
        "therapeutic_class": row["therapeutic_class"],
        "chemical_class": row["chemical_class"],
        "action_class": row["action_class"],
        "habit_forming": row["habit_forming"],
        "unverified_substitutes": _parse_json_list(row["unverified_substitutes"]),
        "substitutes_disclaimer": row["substitutes_disclaimer"],
        "document_url": row["document_url"],
        "source_reference": _parse_json_dict(row["source_reference_json"]) if "source_reference_json" in keys else None,
        "data_quality_flags": _parse_json_list(row["data_quality_flags"]) if "data_quality_flags" in keys else None,
    }
    if score is not None:
        record["bm25_score"] = score
    return record


def _build_filter_clauses(
    *,
    source_file: Optional[str] = None,
    authority_type: Optional[str] = None,
    prescription_status: Optional[str] = None,
    therapeutic_class: Optional[str] = None,
    dosage_form: Optional[str] = None,
) -> tuple[list[str], list[Any]]:
    filters: list[str] = []
    params: list[Any] = []

    if source_file:
        filters.append("m.source_file = ?")
        params.append(source_file)
    if authority_type:
        filters.append("m.authority_type = ?")
        params.append(authority_type)
    if prescription_status:
        key = prescription_status.strip().lower()
        if key == "unspecified":
            filters.append("m.prescription_status IS NULL")
        elif key in PRESCRIPTION_FILTER_MAP:
            filters.append("m.prescription_status = ?")
            params.append(PRESCRIPTION_FILTER_MAP[key])
        elif key != "all":
            filters.append("m.prescription_status = ?")
            params.append(prescription_status)
    if therapeutic_class and therapeutic_class.strip().lower() != "all":
        filters.append("m.therapeutic_class = ?")
        params.append(therapeutic_class)
    if dosage_form and dosage_form.strip().lower() != "all":
        form_filter = build_dosage_form_sql_filter(dosage_form)
        if form_filter is not None:
            clause, clause_params = form_filter
            filters.append(clause)
            params.extend(clause_params)

    return filters, params


def _resolve_db_path(db_path: Optional[Path]) -> Path:
    return db_path if db_path is not None else get_medicine_db_path()


def _connect(db_path: Optional[Path] = None) -> sqlite3.Connection:
    target = _resolve_db_path(db_path)
    if not target.exists():
        raise FileNotFoundError(f"Medicine catalog database not found at {target}")
    return open_sqlite_readonly(target)


def search_medicines(
    query: str,
    *,
    limit: int = 10,
    source_file: Optional[str] = None,
    authority_type: Optional[str] = None,
    prescription_status: Optional[str] = None,
    therapeutic_class: Optional[str] = None,
    dosage_form: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> list[dict[str, Any]]:
    """Search the SQLite FTS5 catalog with BM25 ranking."""
    conn = _connect(db_path)

    try:
        fts_query = _build_fts_query(query)
        filters, params = _build_filter_clauses(
            source_file=source_file,
            authority_type=authority_type,
            prescription_status=prescription_status,
            therapeutic_class=therapeutic_class,
            dosage_form=dosage_form,
        )
        where_extra = f" AND {' AND '.join(filters)}" if filters else ""

        if fts_query:
            sql = f"""
                SELECT m.*, bm25(medicines_fts, {BM25_WEIGHTS}) AS score
                FROM medicines_fts
                JOIN medicines m ON m.id = medicines_fts.rowid
                WHERE medicines_fts MATCH ?{where_extra}
                ORDER BY score ASC, m.id ASC
                LIMIT ?
            """
            rows = conn.execute(sql, [fts_query, *params, limit]).fetchall()
            if rows:
                return [_row_to_record(r, float(r["score"])) for r in rows]

        cleaned = " ".join(query.strip().lower().split())
        if not cleaned:
            base_where = f"WHERE {' AND '.join(filters)}" if filters else ""
            sql = f"SELECT m.* FROM medicines m {base_where} ORDER BY m.id ASC LIMIT ?"
            rows = conn.execute(sql, [*params, limit]).fetchall()
            return [_row_to_record(r) for r in rows]

        like_pattern = f"%{cleaned}%"
        sql = f"""
            SELECT m.*
            FROM medicines m
            WHERE m.normalized_name LIKE ?{where_extra}
            ORDER BY m.id ASC
            LIMIT ?
        """
        rows = conn.execute(sql, [like_pattern, *params, limit]).fetchall()
        return [_row_to_record(r) for r in rows]
    finally:
        conn.close()


def get_medicine_by_id(
    medicine_id: int,
    db_path: Optional[Path] = None,
) -> Optional[dict[str, Any]]:
    """Return a single normalized medicine record by primary key ID."""
    conn = _connect(db_path)
    try:
        row = conn.execute(
            "SELECT * FROM medicines WHERE id = ?",
            (medicine_id,),
        ).fetchone()
        return _row_to_record(row) if row is not None else None
    finally:
        conn.close()


def get_catalog_stats(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Return total record count and breakdowns by source and authority type."""
    target = _resolve_db_path(db_path)
    if not target.exists():
        return {
            "database_exists": False,
            "total_records": 0,
            "by_source": {},
            "by_authority_type": {},
        }

    conn = _connect(target)
    try:
        total = int(conn.execute("SELECT COUNT(*) FROM medicines").fetchone()[0])
        by_source = {
            row[0]: int(row[1])
            for row in conn.execute(
                "SELECT source_file, COUNT(*) FROM medicines GROUP BY source_file ORDER BY COUNT(*) DESC"
            ).fetchall()
        }
        by_authority = {
            row[0]: int(row[1])
            for row in conn.execute(
                "SELECT authority_type, COUNT(*) FROM medicines GROUP BY authority_type ORDER BY COUNT(*) DESC"
            ).fetchall()
        }
        return {
            "database_exists": True,
            "total_records": total,
            "by_source": by_source,
            "by_authority_type": by_authority,
        }
    finally:
        conn.close()


def get_filter_options(
    db_path: Optional[Path] = None,
    max_categories: int = 30,
) -> dict[str, list[str]]:
    """Return distinct sources, authority types, dosage forms, and top therapeutic classes."""
    conn = _connect(db_path)
    try:
        sources = [
            row[0]
            for row in conn.execute(
                "SELECT source_file FROM medicines GROUP BY source_file ORDER BY COUNT(*) DESC"
            ).fetchall()
            if row[0]
        ]
        authority_types = [
            row[0]
            for row in conn.execute(
                "SELECT authority_type FROM medicines GROUP BY authority_type ORDER BY COUNT(*) DESC"
            ).fetchall()
            if row[0]
        ]
        categories = [
            row[0]
            for row in conn.execute(
                """
                SELECT therapeutic_class
                FROM medicines
                WHERE therapeutic_class IS NOT NULL AND therapeutic_class != ''
                GROUP BY therapeutic_class
                ORDER BY COUNT(*) DESC
                LIMIT ?
                """,
                (max_categories,),
            ).fetchall()
            if row[0]
        ]
        return {
            "sources": sources,
            "authority_types": authority_types,
            "categories": categories,
            "dosage_forms": list(SUPPORTED_DOSAGE_FORMS),
        }
    finally:
        conn.close()


def _order_clause(sort_by: Optional[str], *, has_fts_score: bool, has_query: bool) -> str:
    mode = (sort_by or "").strip().lower()
    if mode == "name_asc":
        return "ORDER BY LOWER(m.name) ASC, m.id ASC"
    if mode == "name_desc":
        return "ORDER BY LOWER(m.name) DESC, m.id ASC"
    if has_fts_score:
        return "ORDER BY score ASC, m.id ASC"
    if has_query:
        return "ORDER BY m.id ASC"
    return """
        ORDER BY
            CASE m.authority_type
                WHEN 'official_drap' THEN 0
                WHEN 'drap_formulary_reference' THEN 1
                ELSE 2
            END ASC,
            CASE WHEN m.prescription_status IS NOT NULL THEN 0 ELSE 1 END ASC,
            m.id ASC
    """


def list_medicines(
    q: str = "",
    *,
    category: Optional[str] = None,
    prescription_status: Optional[str] = None,
    source_file: Optional[str] = None,
    authority_type: Optional[str] = None,
    dosage_form: Optional[str] = None,
    sort_by: Optional[str] = None,
    limit: int = 40,
    offset: int = 0,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Paginated FTS5/BM25 catalog search with filters and total match count."""
    safe_limit = max(1, min(int(limit), 100))
    safe_offset = max(0, int(offset))

    conn = _connect(db_path)
    try:
        filters, params = _build_filter_clauses(
            source_file=source_file,
            authority_type=authority_type,
            prescription_status=prescription_status,
            therapeutic_class=category,
            dosage_form=dosage_form,
        )
        where_extra = f" AND {' AND '.join(filters)}" if filters else ""
        cleaned = " ".join(q.strip().split())

        if cleaned:
            fts_query = _build_fts_query(cleaned)
            if fts_query:
                count_sql = f"""
                    SELECT COUNT(*)
                    FROM medicines_fts
                    JOIN medicines m ON m.id = medicines_fts.rowid
                    WHERE medicines_fts MATCH ?{where_extra}
                """
                total = int(conn.execute(count_sql, [fts_query, *params]).fetchone()[0])
                if total > 0:
                    order_sql = _order_clause(sort_by, has_fts_score=True, has_query=True)
                    data_sql = f"""
                        SELECT m.*, bm25(medicines_fts, {BM25_WEIGHTS}) AS score
                        FROM medicines_fts
                        JOIN medicines m ON m.id = medicines_fts.rowid
                        WHERE medicines_fts MATCH ?{where_extra}
                        {order_sql}
                        LIMIT ? OFFSET ?
                    """
                    rows = conn.execute(
                        data_sql, [fts_query, *params, safe_limit, safe_offset]
                    ).fetchall()
                    return {
                        "items": [_row_to_record(r, float(r["score"])) for r in rows],
                        "total": total,
                        "limit": safe_limit,
                        "offset": safe_offset,
                    }

            # Fallback substring search on normalized_name
            like_pattern = f"%{cleaned.lower()}%"
            count_sql = f"""
                SELECT COUNT(*)
                FROM medicines m
                WHERE m.normalized_name LIKE ?{where_extra}
            """
            total = int(conn.execute(count_sql, [like_pattern, *params]).fetchone()[0])
            order_sql = _order_clause(sort_by, has_fts_score=False, has_query=True)
            data_sql = f"""
                SELECT m.*
                FROM medicines m
                WHERE m.normalized_name LIKE ?{where_extra}
                {order_sql}
                LIMIT ? OFFSET ?
            """
            rows = conn.execute(
                data_sql, [like_pattern, *params, safe_limit, safe_offset]
            ).fetchall()
            return {
                "items": [_row_to_record(r) for r in rows],
                "total": total,
                "limit": safe_limit,
                "offset": safe_offset,
            }

        # No search query: order official/formulary records ahead of bulk CSV unless user sorts explicitly
        base_where = f"WHERE {' AND '.join(filters)}" if filters else ""
        total = int(conn.execute(f"SELECT COUNT(*) FROM medicines m {base_where}", params).fetchone()[0])
        order_sql = _order_clause(sort_by, has_fts_score=False, has_query=False)
        data_sql = f"""
            SELECT m.*
            FROM medicines m
            {base_where}
            {order_sql}
            LIMIT ? OFFSET ?
        """
        rows = conn.execute(data_sql, [*params, safe_limit, safe_offset]).fetchall()
        return {
            "items": [_row_to_record(r) for r in rows],
            "total": total,
            "limit": safe_limit,
            "offset": safe_offset,
        }
    finally:
        conn.close()


def _extract_clinical_terms(query_texts: list[str]) -> list[str]:
    """Extract meaningful search keywords from natural-language clinical queries."""
    tokens: list[str] = []
    seen: set[str] = set()
    for text in query_texts:
        if not text:
            continue
        for raw in TOKEN_PATTERN.findall(text):
            low = raw.lower()
            if len(low) < 3 or low.isdigit() or low in STOPWORDS:
                continue
            if low not in seen:
                seen.add(low)
                tokens.append(low)
    return tokens


def _fts_search_with_operator(
    conn: sqlite3.Connection,
    fts_query: str,
    *,
    authority_types: Optional[list[str]] = None,
    limit: int = 6,
) -> list[dict[str, Any]]:
    extra = ""
    params: list[Any] = [fts_query]
    if authority_types:
        placeholders = ",".join("?" for _ in authority_types)
        extra = f" AND m.authority_type IN ({placeholders})"
        params.extend(authority_types)
    params.append(limit)

    sql = f"""
        SELECT m.*, bm25(medicines_fts, {BM25_WEIGHTS}) AS score
        FROM medicines_fts
        JOIN medicines m ON m.id = medicines_fts.rowid
        WHERE medicines_fts MATCH ?{extra}
        ORDER BY score ASC, m.id ASC
        LIMIT ?
    """
    rows = conn.execute(sql, params).fetchall()
    return [_row_to_record(r, float(r["score"])) for r in rows]


def retrieve_for_clinical_query(
    query_texts: list[str],
    *,
    limit: int = 6,
    prefer_uses: bool = False,
    db_path: Optional[Path] = None,
) -> list[dict[str, Any]]:
    """Retrieve diverse, ranked medicine records for RAG grounding.

    Prioritizes balancing official DRAP / formulary records with third-party
    records that carry reported uses, side effects, and prescription status.
    When ``prefer_uses`` is True (symptom-intake queries), searches ``reported_uses``
    first and excludes vaccines so symptom queries never hit vaccine side-effect text,
    while still preserving any explicit medicine brand mentioned in the query.
    """
    terms = _extract_clinical_terms(query_texts)
    if not terms:
        return []

    conn = _connect(db_path)
    try:
        joined_q = " ".join(query_texts)
        requested_form, _ = detect_dosage_form(None, joined_q)
        asks_side_effects = bool(re.search(r"\bside\s*effects?\b|\badverse\b|\bnuksan\b", joined_q, re.I))

        def _build_scoped_query(tok_list: list[str], op: str) -> str:
            # Never match symptom/indication queries against side_effects column!
            if asks_side_effects:
                return f" {op} ".join(f'"{t}"*' for t in tok_list)
            cols = "{name normalized_name ingredients strength formulation reported_uses dosage_administration}"
            return f" {op} ".join(f'{cols} : "{t}"*' for t in tok_list)

        if prefer_uses:
            selected_sym: list[dict[str, Any]] = []
            seen_sym: set[int] = set()

            def _add_sym(rec: dict[str, Any]) -> None:
                if rec["id"] not in seen_sym and len(selected_sym) < limit:
                    seen_sym.add(rec["id"])
                    selected_sym.append(rec)

            # 1) Preserve explicit brand mentions even inside symptom text (e.g. "Arinac cold and fever")
            symptom_words = {
                "fever", "headache", "cough", "cold", "throat", "sore", "flu",
                "stomach", "acidity", "gastric", "indigestion", "nausea", "vomiting",
                "diarrhea", "constipation", "rash", "itching", "skin", "allergy",
                "muscle", "joint", "back", "ache", "mild", "moderate", "body",
                "discomfort", "pain", "itch", "itchy",
            }
            brand_candidates = [t for t in terms if t.lower() not in symptom_words and len(t) >= 4]
            if brand_candidates:
                name_q = " OR ".join(f'name : "{t}"*' for t in brand_candidates[:4])
                brand_rows = conn.execute(
                    f"""
                    SELECT m.*, bm25(medicines_fts, {BM25_WEIGHTS}) AS score
                    FROM medicines_fts
                    JOIN medicines m ON m.id = medicines_fts.rowid
                    WHERE medicines_fts MATCH ?
                      AND LOWER(m.name) NOT LIKE '%vaccine%'
                    ORDER BY
                      CASE WHEN m.dosage_administration IS NOT NULL THEN 0
                           WHEN m.prescription_status IS NOT NULL THEN 1
                           ELSE 2 END,
                      score ASC, m.id ASC
                    LIMIT ?
                    """,
                    [name_q, limit],
                ).fetchall()
                for row in brand_rows:
                    _add_sym(_row_to_record(row, float(row["score"])))

            # 2) Query reported_uses directly, excluding vaccines and typhoid vaccine indications
            if len(selected_sym) < limit:
                uses_q = " OR ".join(f'reported_uses : "{t}"*' for t in terms[:6])
                uses_rows = conn.execute(
                    f"""
                    SELECT m.*, bm25(medicines_fts, {BM25_WEIGHTS}) AS score
                    FROM medicines_fts
                    JOIN medicines m ON m.id = medicines_fts.rowid
                    WHERE medicines_fts MATCH ?
                      AND LOWER(m.name) NOT LIKE '%vaccine%'
                      AND LOWER(COALESCE(m.reported_uses, '')) NOT LIKE '%typhoid%'
                    ORDER BY
                      CASE WHEN m.dosage_administration IS NOT NULL AND m.authority_type = 'official_drap' THEN 0
                           WHEN m.prescription_status = 'No Prescription Required' THEN 1
                           WHEN m.authority_type != 'third_party' THEN 2
                           WHEN m.prescription_status IS NOT NULL THEN 3
                           ELSE 4 END,
                      score ASC, m.id ASC
                    LIMIT ?
                    """,
                    [uses_q, limit * 2],
                ).fetchall()
                for row in uses_rows:
                    _add_sym(_row_to_record(row, float(row["score"])))

            if selected_sym:
                return selected_sym

        and_query = _build_scoped_query(terms[:6], "AND")
        or_query = _build_scoped_query(terms[:8], "OR")

        official_auth = ["official_drap", "drap_formulary_reference"]
        third_party_auth = ["third_party"]

        official_hits = _fts_search_with_operator(
            conn, and_query, authority_types=official_auth, limit=6
        )
        third_party_hits = _fts_search_with_operator(
            conn, and_query, authority_types=third_party_auth, limit=6
        )

        # If strict AND returned very few results, broaden using OR
        if len(official_hits) < 2:
            more_off = _fts_search_with_operator(
                conn, or_query, authority_types=official_auth, limit=6
            )
            existing = {r["id"] for r in official_hits}
            official_hits.extend(r for r in more_off if r["id"] not in existing)

        if len(third_party_hits) < 3:
            more_tp = _fts_search_with_operator(
                conn, or_query, authority_types=third_party_auth, limit=6
            )
            existing = {r["id"] for r in third_party_hits}
            third_party_hits.extend(r for r in more_tp if r["id"] not in existing)

        # Prioritize extracted official SmPC text and requested dosage form
        def _official_rank(r: dict[str, Any]) -> tuple[Any, ...]:
            form_match = 0 if (requested_form and r.get("normalized_dosage_form") == requested_form) else 1
            return (
                0 if r.get("dosage_administration") else 1,
                form_match,
                0 if r.get("authority_type") == "official_drap" else 1,
                r.get("bm25_score", 0.0),
            )

        official_hits.sort(key=_official_rank)

        # Prioritize third-party rows that carry richer fields + requested dosage form
        third_party_hits.sort(
            key=lambda r: (
                0 if (requested_form and r.get("normalized_dosage_form") == requested_form) else 1,
                0 if r.get("prescription_status") else 1,
                0 if r.get("reported_uses") else 1,
                0 if r.get("side_effects") else 1,
                r.get("bm25_score", 0.0),
            )
        )

        # Interleave official/formulary (up to 3) with third-party (up to remainder)
        selected: list[dict[str, Any]] = []
        seen_ids: set[int] = set()

        def add_record(rec: dict[str, Any]) -> None:
            if rec["id"] not in seen_ids and len(selected) < limit:
                seen_ids.add(rec["id"])
                selected.append(rec)

        official_quota = min(3, max(1, limit // 2))
        for rec in official_hits[:official_quota]:
            add_record(rec)
        for rec in third_party_hits:
            if len(selected) >= limit:
                break
            add_record(rec)
        for rec in official_hits[official_quota:]:
            if len(selected) >= limit:
                break
            add_record(rec)

        return selected
    finally:
        conn.close()


if __name__ == "__main__":
    import sys

    sample_queries = sys.argv[1:] or [
        "Panadol",
        "Arinac",
        "Anoro Ellipta",
        "Aripiprazole",
        "augmentin",
    ]
    for q in sample_queries:
        results = search_medicines(q, limit=4)
        print(f"\n=== Query: {q!r} ({len(results)} results) ===")
        for item in results:
            print(
                f"  [{item['source_file']} | auth={item['authority_type']} | "
                f"ver={item['verification_status']} | row={item['source_row_number']} | "
                f"id={item['source_record_id']}] {item['name']} | "
                f"ing={item['ingredients']} | strength={item['strength']} | "
                f"form={item['normalized_dosage_form'] or item['formulation']} | "
                f"doc={item['document_url']} | bm25={item.get('bm25_score')}"
            )
