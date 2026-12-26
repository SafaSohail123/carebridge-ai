"""Indexed intelligent medicine spelling detection and autocomplete for CareBridge.

Uses Python standard library (Damerau-Levenshtein + SequenceMatcher) with a
lightweight lazy-cached trigram/prefix index over the 250,277-record SQLite catalog
so lookups stay fast and memory-efficient on 8 GB RAM laptops.

Safety note: Spelling similarity NEVER implies clinical equivalence or approved
substitution. Uncertain or ambiguous matches always request user confirmation.
"""

from __future__ import annotations

import difflib
import json
import re
import sqlite3
import threading
from collections import defaultdict
from pathlib import Path
from typing import Any, Optional

from form_detection import SUPPORTED_DOSAGE_FORMS, detect_dosage_form, normalize_dosage_form_label
from runtime_paths import get_medicine_db_path, open_sqlite_readonly

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "indexes" / "medicine_catalog.sqlite3"
WORD_RE = re.compile(r"[A-Za-z][A-Za-z0-9-]*")

SUGGESTION_DISCLAIMER = (
    "Spelling similarity does not imply clinical equivalence or approved "
    "substitution. Confirm the exact product name, strength, dosage form, and "
    "manufacturer with a licensed pharmacist."
)

# Common clinical/symptom/question words excluded when scanning free-text prompts
# for potentially misspelled medicine names.
NON_MEDICINE_WORDS = {
    "about", "acid", "acidity", "adult", "adults", "after", "again", "allergies",
    "allergy", "also", "always", "amount", "amounts", "anemia", "anxiety",
    "anyone", "anything", "around", "asthma", "back", "backache", "bacterial",
    "based", "because", "before", "being", "below", "between", "blood", "body",
    "both", "breathing", "burning", "care", "cause", "causes", "causing",
    "change", "check", "chest", "child", "children", "chronic", "cold", "common",
    "compare", "condition", "conditions", "congestion", "constipation", "consult",
    "contain", "contains", "cough", "could", "current", "currently", "daily",
    "damage", "days", "detail", "details", "diabetes", "diarrhea", "different",
    "disease", "dizziness", "dizzy", "doctor", "does", "doing", "dose", "doses",
    "dosage", "drowsiness", "drowsy", "drug", "drugs", "during", "each", "effect",
    "effects", "equivalent", "every", "explain", "fatigue", "feel", "feeling",
    "fever", "find", "flu", "food", "form", "from", "fungal", "gastric", "give",
    "given", "good", "guidance", "have", "having", "head", "headache", "health",
    "heart", "heartburn", "help", "high", "history", "hours", "hurt", "hurts",
    "indication", "indications", "infection", "infections", "inflammation",
    "info", "information", "ingredient", "ingredients", "interaction",
    "interactions", "into", "issue", "issues", "itch", "itching", "joint", "just",
    "kidney", "know", "label", "last", "like", "listed", "liver", "long", "lower",
    "many", "medical", "medication", "medications", "medicine", "medicines",
    "mild", "moderate", "month", "months", "more", "morning", "most", "mouth",
    "much", "muscle", "name", "names", "nasal", "nausea", "near", "need", "night",
    "none", "normal", "nose", "nothing", "often", "once", "only", "oral", "other",
    "over", "pain", "painful", "patient", "people", "person", "pharmacist",
    "pharmacy", "please", "possible", "pregnant", "pregnancy", "prescribe",
    "prescribed", "prescription", "pressure", "price", "problem", "problems",
    "product", "question", "rash", "reaction", "reactions", "really", "recently",
    "record", "records", "reduce", "relief", "relieve", "reported", "required",
    "restriction", "review", "right", "risk", "risks", "runny", "safe", "safety",
    "same", "severe", "should", "show", "sick", "side", "since", "skin", "sleep",
    "slight", "small", "sneezing", "some", "someone", "something", "sore",
    "source", "stomach", "stop", "strength", "sugar", "suitable", "sure",
    "swelling", "symptom", "symptoms", "take", "taken", "taking", "tell", "than",
    "that", "their", "them", "then", "there", "these", "they", "thing", "think",
    "this", "those", "throat", "through", "time", "times", "tired", "today",
    "together", "toothache", "treat", "treatment", "twice", "type", "unknown",
    "upset", "usage", "used", "uses", "using", "very", "viral", "vomiting", "want",
    "warning", "warnings", "water", "weak", "weakness", "week", "weeks", "weight",
    "well", "were", "what", "when", "where", "which", "while", "will", "with",
    "within", "without", "work", "works", "worse", "would", "year", "years",
    "yesterday", "your",
    # Form words (handled by dosage-form detection, not medicine-name spelling)
    *{f.lower() for f in SUPPORTED_DOSAGE_FORMS},
    *(f"{f.lower()}s" for f in SUPPORTED_DOSAGE_FORMS),
    "emulgel", "softgel", "forte", "plus", "extra", "junior", "retard", "adult",
    "pediatric", "kids", "tabs", "caps",
}

AUTHORITY_PRIORITY = {
    "official_drap": 0,
    "drap_formulary_reference": 1,
    "third_party": 2,
}

MATCH_PRIORITY = {
    "exact": 0,
    "prefix": 1,
    "fuzzy": 2,
}


def damerau_levenshtein(a: str, b: str, max_dist: int = 3) -> int:
    """Compute optimal string alignment (Damerau-Levenshtein) distance with early exit."""
    if a == b:
        return 0
    la, lb = len(a), len(b)
    if abs(la - lb) > max_dist:
        return max_dist + 1
    if la == 0:
        return lb
    if lb == 0:
        return la

    # Full small DP matrix (medicine tokens are short, typically 4-18 chars)
    dp = [[0] * (lb + 1) for _ in range(la + 1)]
    for i in range(la + 1):
        dp[i][0] = i
    for j in range(lb + 1):
        dp[0][j] = j

    for i in range(1, la + 1):
        row_min = max_dist + 1
        ai = a[i - 1]
        for j in range(1, lb + 1):
            cost = 0 if ai == b[j - 1] else 1
            val = min(
                dp[i - 1][j] + 1,      # deletion
                dp[i][j - 1] + 1,      # insertion
                dp[i - 1][j - 1] + cost,  # substitution
            )
            if i > 1 and j > 1 and ai == b[j - 2] and a[i - 2] == b[j - 1]:
                val = min(val, dp[i - 2][j - 2] + 1)  # transposition
            dp[i][j] = val
            if val < row_min:
                row_min = val
        if row_min > max_dist:
            return max_dist + 1

    return dp[la][lb]


def compute_similarity(query: str, target: str) -> tuple[float, int]:
    """Return (combined_similarity_0_to_1, edit_distance)."""
    if query == target:
        return 1.0, 0
    max_len = max(len(query), len(target), 1)
    max_dist = 3 if max_len >= 7 else 2
    dist = damerau_levenshtein(query, target, max_dist=max_dist)
    dl_sim = max(0.0, 1.0 - (dist / max_len)) if dist <= max_dist else 0.0
    seq_sim = difflib.SequenceMatcher(None, query, target).ratio()
    combined = max(seq_sim, 0.55 * dl_sim + 0.45 * seq_sim)
    return round(combined, 4), dist


def _ngrams(token: str, n: int = 3) -> set[str]:
    if len(token) < n:
        return {token} if token else set()
    return {token[i : i + n] for i in range(len(token) - n + 1)}


def _parse_ingredients(raw: Optional[str]) -> Optional[list[str]]:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed if str(x).strip()]
    except json.JSONDecodeError:
        pass
    return None


def _split_generic_terms(ingredients: Optional[list[str]]) -> list[str]:
    if not ingredients:
        return []
    terms: list[str] = []
    for ing in ingredients:
        cleaned = ing.strip().lower()
        if cleaned:
            terms.append(cleaned)
        for part in re.split(r"[\s+/(),]+", cleaned):
            if len(part) >= 3:
                terms.append(part)
    return terms


class _SpellingIndex:
    """Compact in-memory index over curated rows + all distinct head tokens."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        st = db_path.stat()
        self.mtime = st.st_mtime
        self.size = st.st_size
        self.curated: list[dict[str, Any]] = []
        self.head_tokens: list[str] = []
        self.head_token_set: set[str] = set()
        self.trigram_index: dict[str, list[int]] = defaultdict(list)
        self.first_char_index: dict[str, list[int]] = defaultdict(list)
        self._build()

    def _build(self) -> None:
        conn = open_sqlite_readonly(self.db_path)
        try:
            curated_rows = conn.execute(
                """
                SELECT
                    id, name, normalized_name, ingredients, strength, formulation,
                    manufacturer, prescription_status, source_file,
                    source_record_id, source_row_number, authority_type,
                    verification_status, jurisdiction
                FROM medicines
                WHERE authority_type IN ('official_drap', 'drap_formulary_reference')
                   OR source_file = 'Pakistan Medicines Dataset.xlsx'
                """
            ).fetchall()

            for row in curated_rows:
                ingredients = _parse_ingredients(row["ingredients"])
                norm_form, form_src = detect_dosage_form(row["formulation"], row["name"])
                norm_name = row["normalized_name"] or row["name"].strip().lower()
                name_words = [w for w in re.split(r"[\s+/(),-]+", norm_name) if w]
                self.curated.append(
                    {
                        "id": int(row["id"]),
                        "name": row["name"],
                        "normalized_name": norm_name,
                        "head_word": name_words[0] if name_words else norm_name,
                        "name_words": name_words,
                        "ingredients": ingredients,
                        "generic_terms": _split_generic_terms(ingredients),
                        "strength": row["strength"],
                        "formulation": row["formulation"],
                        "normalized_dosage_form": norm_form,
                        "dosage_form_source": form_src,
                        "manufacturer": row["manufacturer"],
                        "prescription_status": row["prescription_status"],
                        "source_file": row["source_file"],
                        "source_record_id": row["source_record_id"],
                        "source_row_number": int(row["source_row_number"]),
                        "authority_type": row["authority_type"],
                        "verification_status": row["verification_status"],
                        "jurisdiction": row["jurisdiction"],
                    }
                )

            token_set: set[str] = set()
            for (norm_name,) in conn.execute("SELECT normalized_name FROM medicines"):
                if not norm_name:
                    continue
                head = norm_name.split()[0].strip()
                if len(head) >= 2:
                    token_set.add(head)

            self.head_tokens = sorted(token_set)
            self.head_token_set = token_set

            for idx, tok in enumerate(self.head_tokens):
                self.first_char_index[tok[0]].append(idx)
                for gram in _ngrams(tok, 3):
                    self.trigram_index[gram].append(idx)
        finally:
            conn.close()


_INDEX_LOCK = threading.Lock()
_INDEX_CACHE: dict[str, _SpellingIndex] = {}


def _get_index(db_path: Path) -> _SpellingIndex:
    key = str(db_path.resolve())
    st = db_path.stat()
    with _INDEX_LOCK:
        cached = _INDEX_CACHE.get(key)
        if cached is not None and cached.mtime == st.st_mtime and cached.size == st.st_size:
            return cached
        idx = _SpellingIndex(db_path)
        _INDEX_CACHE[key] = idx
        return idx


def _make_suggestion(
    rec: dict[str, Any],
    *,
    match_type: str,
    matched_field: str,
    similarity_score: float,
    edit_distance: int,
) -> dict[str, Any]:
    return {
        "id": rec["id"],
        "name": rec["name"],
        "ingredients": rec.get("ingredients"),
        "strength": rec.get("strength"),
        "formulation": rec.get("formulation"),
        "normalized_dosage_form": rec.get("normalized_dosage_form"),
        "dosage_form_source": rec.get("dosage_form_source"),
        "manufacturer": rec.get("manufacturer"),
        "prescription_status": rec.get("prescription_status"),
        "source_file": rec["source_file"],
        "source_record_id": rec.get("source_record_id"),
        "source_row_number": rec["source_row_number"],
        "authority_type": rec["authority_type"],
        "verification_status": rec["verification_status"],
        "jurisdiction": rec["jurisdiction"],
        "match_type": match_type,
        "matched_field": matched_field,
        "similarity_score": round(float(similarity_score), 3),
        "edit_distance": int(edit_distance),
        "requires_confirmation": match_type == "fuzzy",
    }


def _fetch_rows_by_head_token(
    conn: sqlite3.Connection,
    head_token: str,
    limit: int = 4,
) -> list[dict[str, Any]]:
    upper_bound = f"{head_token}\uffff"
    rows = conn.execute(
        """
        SELECT
            id, name, normalized_name, ingredients, strength, formulation,
            manufacturer, prescription_status, source_file,
            source_record_id, source_row_number, authority_type,
            verification_status, jurisdiction
        FROM medicines
        WHERE normalized_name >= ? AND normalized_name < ?
        ORDER BY
            CASE authority_type
                WHEN 'official_drap' THEN 0
                WHEN 'drap_formulary_reference' THEN 1
                ELSE 2
            END ASC,
            id ASC
        LIMIT ?
        """,
        (head_token, upper_bound, limit),
    ).fetchall()

    results: list[dict[str, Any]] = []
    for row in rows:
        norm_name = row["normalized_name"]
        if norm_name.split()[0] != head_token and not norm_name.startswith(head_token):
            continue
        norm_form, form_src = detect_dosage_form(row["formulation"], row["name"])
        results.append(
            {
                "id": int(row["id"]),
                "name": row["name"],
                "normalized_name": norm_name,
                "ingredients": _parse_ingredients(row["ingredients"]),
                "strength": row["strength"],
                "formulation": row["formulation"],
                "normalized_dosage_form": norm_form,
                "dosage_form_source": form_src,
                "manufacturer": row["manufacturer"],
                "prescription_status": row["prescription_status"],
                "source_file": row["source_file"],
                "source_record_id": row["source_record_id"],
                "source_row_number": int(row["source_row_number"]),
                "authority_type": row["authority_type"],
                "verification_status": row["verification_status"],
                "jurisdiction": row["jurisdiction"],
            }
        )
    return results


def _find_fuzzy_head_tokens(
    index: _SpellingIndex,
    q_head: str,
    max_tokens: int = 6,
) -> list[tuple[str, float, int]]:
    """Use trigram + first-char posting lists to find closest head tokens fast."""
    if len(q_head) < 3:
        return []

    q_len = len(q_head)
    gram_hits: dict[int, int] = defaultdict(int)
    for gram in _ngrams(q_head, 3):
        for tok_idx in index.trigram_index.get(gram, ()):
            gram_hits[tok_idx] += 1

    # Also consider tokens sharing the same first character and close length
    # when trigram overlap is small (e.g., short words with 1-2 substitutions).
    min_overlap = 2 if q_len >= 6 else 1
    candidate_indices = [
        idx for idx, count in gram_hits.items() if count >= min_overlap
    ]
    if q_len <= 6 and len(candidate_indices) < 25:
        for idx in index.first_char_index.get(q_head[0], ()):
            tok = index.head_tokens[idx]
            if abs(len(tok) - q_len) <= 1 and idx not in gram_hits:
                candidate_indices.append(idx)

    # Cap scoring work for very common trigrams on 8 GB RAM
    if len(candidate_indices) > 2500:
        candidate_indices.sort(key=lambda idx: -gram_hits.get(idx, 0))
        candidate_indices = candidate_indices[:2500]

    scored: list[tuple[str, float, int]] = []
    for idx in candidate_indices:
        tok = index.head_tokens[idx]
        if tok == q_head or abs(len(tok) - q_len) > 2:
            continue
        # Quick reject if neither first nor second char aligns when short
        if q_len <= 5 and tok[0] != q_head[0] and (len(tok) < 2 or tok[1] != q_head[1]):
            continue
        sim, dist = compute_similarity(q_head, tok)
        if (sim >= 0.72 and dist <= 2) or (q_len >= 5 and dist == 1 and sim >= 0.68):
            scored.append((tok, sim, dist))

    scored.sort(key=lambda item: (-item[1], item[2], len(item[0])))
    return scored[:max_tokens]


def suggest_medicines(
    query: str,
    *,
    limit: int = 5,
    dosage_form: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Return exact, partial, and fuzzy medicine-name suggestions from SQLite."""
    target = db_path if db_path is not None else get_medicine_db_path()
    cleaned_display = " ".join(query.strip().split())
    q = cleaned_display.lower()
    canonical_form = normalize_dosage_form_label(dosage_form)
    safe_limit = max(1, min(int(limit), 10))

    if len(q) < 2 or not target.exists():
        return {
            "query": cleaned_display,
            "normalized_dosage_form_filter": canonical_form,
            "suggestions": [],
            "needs_confirmation": False,
            "ambiguous": False,
            "confirmation_prompt": None,
            "disclaimer": SUGGESTION_DISCLAIMER,
        }

    index = _get_index(target)
    q_tokens = q.split()
    q_head = q_tokens[0]
    candidates: list[dict[str, Any]] = []

    # 1. Search all curated records (official DRAP, DRAP formulary, Pakistan Excel)
    for rec in index.curated:
        if canonical_form and rec["normalized_dosage_form"] != canonical_form:
            continue

        best_match: Optional[tuple[str, str, float, int]] = None

        def consider(mtype: str, field: str, score: float, dist: int) -> None:
            nonlocal best_match
            key = (MATCH_PRIORITY[mtype], -score, dist)
            if best_match is None or key < (
                MATCH_PRIORITY[best_match[0]],
                -best_match[2],
                best_match[3],
            ):
                best_match = (mtype, field, score, dist)

        norm_name = rec["normalized_name"]
        head_word = rec["head_word"]

        # Brand matching
        if norm_name == q or head_word == q:
            consider("exact", "brand", 1.0, 0)
        elif norm_name.startswith(q) or head_word.startswith(q):
            ratio = min(0.97, 0.90 + 0.07 * (len(q) / max(len(head_word), 1)))
            consider("prefix", "brand", ratio, 0)
        elif len(q_tokens) > 1 and norm_name.startswith(q_head):
            sim, dist = compute_similarity(q, norm_name)
            consider("prefix", "brand", max(0.86, sim), dist)
        else:
            sim_head, dist_head = compute_similarity(q_head, head_word)
            sim_full, dist_full = compute_similarity(q, norm_name)
            best_s, best_d = (
                (sim_head, dist_head)
                if sim_head >= sim_full
                else (sim_full, dist_full)
            )
            if (
                best_s >= 0.68
                or (len(q_head) >= 5 and best_d <= 2 and best_s >= 0.62)
                or (len(q_head) in (3, 4) and best_d <= 1)
            ):
                consider("fuzzy", "brand", best_s, best_d)

        # Generic / ingredient matching
        for gterm in rec["generic_terms"]:
            if gterm == q:
                consider("exact", "generic", 1.0, 0)
            elif len(q) >= 3 and gterm.startswith(q):
                ratio = min(0.96, 0.89 + 0.07 * (len(q) / max(len(gterm), 1)))
                consider("prefix", "generic", ratio, 0)
            elif len(q_head) >= 4 and len(gterm) >= 4 and abs(len(gterm) - len(q_head)) <= 2:
                sim_g, dist_g = compute_similarity(q_head, gterm)
                if sim_g >= 0.76 and dist_g <= 2:
                    consider("fuzzy", "generic", sim_g, dist_g)

        if best_match is not None:
            candidates.append(
                _make_suggestion(
                    rec,
                    match_type=best_match[0],
                    matched_field=best_match[1],
                    similarity_score=best_match[2],
                    edit_distance=best_match[3],
                )
            )

    # 2. Search indexed head tokens across the active SQLite catalog
    conn = open_sqlite_readonly(target)
    try:
        tokens_to_fetch: list[tuple[str, str, float, int, int]] = []
        # Exact head token match
        if q_head in index.head_token_set:
            tokens_to_fetch.append((q_head, "exact", 1.0, 0, 5))

        # Prefix head tokens (skip if query is long and exact already matched heavily)
        if len(q_head) >= 3:
            prefix_hits: list[str] = []
            for idx in index.first_char_index.get(q_head[0], ()):
                tok = index.head_tokens[idx]
                if tok != q_head and tok.startswith(q_head):
                    prefix_hits.append(tok)
            prefix_hits.sort(key=len)
            for tok in prefix_hits[:5]:
                ratio = min(0.96, 0.90 + 0.06 * (len(q_head) / max(len(tok), 1)))
                tokens_to_fetch.append((tok, "prefix", ratio, 0, 2))

        # Fuzzy head tokens across full 250k vocabulary
        if len(q_head) >= 3:
            for tok, sim, dist in _find_fuzzy_head_tokens(index, q_head, max_tokens=5):
                tokens_to_fetch.append((tok, "fuzzy", sim, dist, 2))

        for tok, mtype, score, dist, row_lim in tokens_to_fetch:
            for rec in _fetch_rows_by_head_token(conn, tok, limit=row_lim * 3 if canonical_form else row_lim):
                if canonical_form and rec["normalized_dosage_form"] != canonical_form:
                    continue
                actual_type = mtype
                actual_score = score
                if mtype == "exact" and len(q_tokens) > 1 and not rec["normalized_name"].startswith(q):
                    actual_type = "prefix"
                    actual_score = 0.92
                candidates.append(
                    _make_suggestion(
                        rec,
                        match_type=actual_type,
                        matched_field="brand",
                        similarity_score=actual_score,
                        edit_distance=dist,
                    )
                )
    finally:
        conn.close()

    # 3. Deduplicate distinct products (keeping different strengths/forms/sources)
    deduped: dict[tuple[str, str, str, str, str], dict[str, Any]] = {}
    for cand in candidates:
        key = (
            cand["name"].strip().lower(),
            (cand.get("strength") or "").strip().lower(),
            (cand.get("normalized_dosage_form") or "").strip().lower(),
            (cand.get("manufacturer") or "").strip().lower(),
            cand["source_file"],
        )
        existing = deduped.get(key)
        if existing is None or (
            MATCH_PRIORITY[cand["match_type"]],
            -cand["similarity_score"],
            cand["edit_distance"],
        ) < (
            MATCH_PRIORITY[existing["match_type"]],
            -existing["similarity_score"],
            existing["edit_distance"],
        ):
            deduped[key] = cand

    ranked = sorted(
        deduped.values(),
        key=lambda c: (
            MATCH_PRIORITY[c["match_type"]],
            AUTHORITY_PRIORITY.get(c["authority_type"], 3),
            -round(c["similarity_score"], 2),
            c["edit_distance"],
            0 if c.get("strength") else 1,
            len(c["name"]),
            c["id"],
        ),
    )

    # 4. Ensure diversity so e.g. exact third-party "nebrol" AND fuzzy DRAP "Nuberol"
    # both appear in the top suggestions for user confirmation.
    selected: list[dict[str, Any]] = []
    selected_ids: set[int] = set()
    brand_counts: dict[str, int] = defaultdict(int)

    # First pass: cap each base brand word at 2 entries to surface competing candidates
    for cand in ranked:
        if len(selected) >= safe_limit:
            break
        base_brand = cand["name"].split()[0].lower()
        if brand_counts[base_brand] >= 2:
            continue
        selected.append(cand)
        selected_ids.add(cand["id"])
        brand_counts[base_brand] += 1

    # Priority injection: if an exact match is third-party only, make sure a close
    # DRAP/formulary fuzzy match is visible inside the top `safe_limit` (e.g. nebrol vs Nuberol).
    has_exact_official = any(
        c["match_type"] == "exact"
        and c["authority_type"] in ("official_drap", "drap_formulary_reference")
        for c in selected
    )
    if not has_exact_official:
        drap_fuzzy = [
            c
            for c in ranked
            if c["id"] not in selected_ids
            and c["authority_type"] in ("official_drap", "drap_formulary_reference")
            and c["similarity_score"] >= 0.72
            and c["edit_distance"] <= 2
        ]
        if drap_fuzzy:
            # Prefer putting up to 2 close DRAP candidates in the top list
            insert_count = min(2, len(drap_fuzzy))
            if len(selected) + insert_count > safe_limit:
                selected = selected[: max(1, safe_limit - insert_count)]
                selected_ids = {c["id"] for c in selected}
            for cand in drap_fuzzy[:insert_count]:
                selected.append(cand)
                selected_ids.add(cand["id"])

    # Fill remaining slots if still below limit
    if len(selected) < safe_limit:
        for cand in ranked:
            if len(selected) >= safe_limit:
                break
            if cand["id"] in selected_ids:
                continue
            selected.append(cand)
            selected_ids.add(cand["id"])

    # If we have exact official/DRAP hits, keep top results focused on exact/prefix hits
    # rather than appending noisier fuzzy third-party lookalikes like "painadol".
    has_exact_official_final = any(
        c["match_type"] == "exact"
        and c["authority_type"] in ("official_drap", "drap_formulary_reference")
        for c in selected
    )
    if has_exact_official_final:
        non_fuzzy = [c for c in ranked if c["match_type"] in ("exact", "prefix")]
        if len(non_fuzzy) >= 2:
            selected = non_fuzzy[:safe_limit]

    has_exact = any(c["match_type"] == "exact" for c in selected)
    distinct_brands = {c["name"].split()[0].lower() for c in selected}
    ambiguous = len(distinct_brands) > 1 or (len(selected) > 1 and not has_exact)
    has_fuzzy_only = bool(selected) and all(c["match_type"] == "fuzzy" for c in selected)
    exact_tp_with_fuzzy_drap = (
        has_exact
        and not has_exact_official
        and any(
            c["match_type"] == "fuzzy"
            and c["authority_type"] in ("official_drap", "drap_formulary_reference")
            for c in selected
        )
    )

    needs_confirmation = bool(selected) and (
        has_fuzzy_only
        or exact_tp_with_fuzzy_drap
        or (ambiguous and not has_exact)
    )

    if needs_confirmation:
        for cand in selected:
            cand["requires_confirmation"] = True

    confirmation_prompt: Optional[str] = None
    if needs_confirmation:
        if exact_tp_with_fuzzy_drap:
            confirmation_prompt = (
                f"Multiple similar medicine names match '{cleaned_display}', including "
                "both an exact third-party entry and a close Pakistan DRAP/formulary match. "
                "Please confirm the exact medicine (check strength, dosage form, and manufacturer) "
                "before continuing. Spelling similarity does not indicate clinical equivalence."
            )
        elif has_fuzzy_only:
            confirmation_prompt = (
                f"No exact match was found for '{cleaned_display}'. Did you mean one of "
                "the listed medicines? Please confirm the exact product name, strength, "
                "and dosage form before continuing."
            )
        else:
            confirmation_prompt = (
                f"Multiple medicines match '{cleaned_display}'. Please confirm the exact "
                "product name, strength, dosage form, and manufacturer."
            )

    return {
        "query": cleaned_display,
        "normalized_dosage_form_filter": canonical_form,
        "suggestions": selected,
        "needs_confirmation": needs_confirmation,
        "ambiguous": ambiguous,
        "confirmation_prompt": confirmation_prompt,
        "disclaimer": SUGGESTION_DISCLAIMER,
    }


def detect_uncertain_medicine_terms(
    query_text: str,
    *,
    db_path: Optional[Path] = None,
) -> Optional[dict[str, Any]]:
    """Scan a user question for misspelled or ambiguous medicine names.

    Returns the `suggest_medicines(...)` payload requiring confirmation, or `None`
    if all detected medicine names are unambiguous exact matches (or pure symptoms).
    """
    target = db_path if db_path is not None else get_medicine_db_path()
    if not query_text or not target.exists():
        return None

    candidate_tokens: list[str] = []
    seen: set[str] = set()
    for raw in WORD_RE.findall(query_text):
        low = raw.lower()
        if len(low) < 4 or low.isdigit() or low in NON_MEDICINE_WORDS or low in seen:
            continue
        seen.add(low)
        candidate_tokens.append(raw)

    for token in candidate_tokens[:4]:
        res = suggest_medicines(token, limit=5, db_path=target)
        if res["needs_confirmation"] and res["suggestions"]:
            # Only gate on genuine spelling/ambiguity uncertainty where top score is strong
            top_score = max(c["similarity_score"] for c in res["suggestions"])
            if top_score >= 0.72:
                return res

    return None
