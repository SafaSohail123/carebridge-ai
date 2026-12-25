"""Pharmaceutical dosage-form normalization and SQL filter helpers for CareBridge.

Only classifies forms explicitly stated in a record's `formulation` column or
explicitly named in its product `name`. Never invents missing formulations,
routes, or strengths.
"""

from __future__ import annotations

import re
from typing import Optional

SUPPORTED_DOSAGE_FORMS: tuple[str, ...] = (
    "Tablet",
    "Capsule",
    "Syrup",
    "Suspension",
    "Ointment",
    "Cream",
    "Gel",
    "Drops",
    "Injection",
    "Inhaler",
    "Sachet",
    "Powder",
    "Lotion",
    "Spray",
    "Patch",
)

# Ordered from most specific phrases to broader terms so e.g.
# "dry powder inhaler" maps to "Inhaler" (not "Powder") and
# "softgel" maps to "Capsule" (not "Gel").
_DETECTION_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Inhaler", re.compile(r"\bdry\s+powder\s+inhaler\b", re.IGNORECASE)),
    ("Inhaler", re.compile(r"\b(?:inhaler|turbuhaler|evohaler|diskus|ellipta|rotacap|respule|mdi|dpi)s?\b", re.IGNORECASE)),
    ("Drops", re.compile(r"\b(?:eye|ear|nasal|oral|pediatric)?\s*drops?\b", re.IGNORECASE)),
    ("Spray", re.compile(r"\b(?:nasal|oral|topical|throat)?\s*sprays?\b", re.IGNORECASE)),
    ("Patch", re.compile(r"\b(?:transdermal\s+)?patch(?:es)?\b", re.IGNORECASE)),
    ("Ointment", re.compile(r"\b(?:eye\s+)?ointments?\b|\boint\.?\b", re.IGNORECASE)),
    ("Cream", re.compile(r"\bcreams?\b|\bcrm\.?\b", re.IGNORECASE)),
    ("Capsule", re.compile(r"\bsoftgels?\b", re.IGNORECASE)),
    ("Gel", re.compile(r"\b(?:emulgel|gel|gels)\b", re.IGNORECASE)),
    ("Lotion", re.compile(r"\blotions?\b", re.IGNORECASE)),
    ("Sachet", re.compile(r"\bsachets?\b", re.IGNORECASE)),
    ("Suspension", re.compile(r"\bsuspensions?\b|\bsusp\.?\b", re.IGNORECASE)),
    ("Syrup", re.compile(r"\bsyrups?\b|\bsyr\.?\b", re.IGNORECASE)),
    ("Injection", re.compile(r"\b(?:injections?|inj\.?|vials?|ampoules?|flexpens?|prefilled\s+syringe|infusion)\b", re.IGNORECASE)),
    ("Powder", re.compile(r"\bpowders?\b", re.IGNORECASE)),
    ("Capsule", re.compile(r"\bcapsules?\b|\bcaps?\.?\b", re.IGNORECASE)),
    ("Tablet", re.compile(r"\b(?:effervescent|film\s+coated|sublingual|chewable|dispersible|sustained\s+release|controlled\s+release)?\s*tablets?\b|\btabs?\.?\b", re.IGNORECASE)),
)

_LABEL_ALIASES: dict[str, str] = {
    "tablet": "Tablet",
    "tablets": "Tablet",
    "tab": "Tablet",
    "tabs": "Tablet",
    "capsule": "Capsule",
    "capsules": "Capsule",
    "cap": "Capsule",
    "caps": "Capsule",
    "softgel": "Capsule",
    "softgels": "Capsule",
    "syrup": "Syrup",
    "syrups": "Syrup",
    "syr": "Syrup",
    "suspension": "Suspension",
    "suspensions": "Suspension",
    "susp": "Suspension",
    "ointment": "Ointment",
    "ointments": "Ointment",
    "oint": "Ointment",
    "cream": "Cream",
    "creams": "Cream",
    "gel": "Gel",
    "gels": "Gel",
    "emulgel": "Gel",
    "drop": "Drops",
    "drops": "Drops",
    "eye drops": "Drops",
    "ear drops": "Drops",
    "nasal drops": "Drops",
    "injection": "Injection",
    "injections": "Injection",
    "inj": "Injection",
    "vial": "Injection",
    "ampoule": "Injection",
    "flexpen": "Injection",
    "inhaler": "Inhaler",
    "inhalers": "Inhaler",
    "turbuhaler": "Inhaler",
    "evohaler": "Inhaler",
    "diskus": "Inhaler",
    "ellipta": "Inhaler",
    "sachet": "Sachet",
    "sachets": "Sachet",
    "powder": "Powder",
    "powders": "Powder",
    "lotion": "Lotion",
    "lotions": "Lotion",
    "spray": "Spray",
    "sprays": "Spray",
    "nasal spray": "Spray",
    "patch": "Patch",
    "patches": "Patch",
    "transdermal patch": "Patch",
}

# Explicit SQL keyword patterns for fast pre-filtering across 250k+ rows.
# Keep these aligned with _DETECTION_RULES.
_SQL_KEYWORDS: dict[str, tuple[list[str], list[str]]] = {
    "Tablet": (["tablet", "tab"], []),
    "Capsule": (["capsule", "softgel", "cap"], []),
    "Syrup": (["syrup", "syr"], []),
    "Suspension": (["suspension", "susp"], []),
    "Ointment": (["ointment", "oint"], []),
    "Cream": (["cream"], []),
    "Gel": (["gel", "emulgel"], ["softgel"]),
    "Drops": (["drop"], []),
    "Injection": (["injection", "inj", "vial", "ampoule", "flexpen", "infusion"], []),
    "Inhaler": (["inhaler", "turbuhaler", "evohaler", "diskus", "ellipta", "rotacap", "respule"], []),
    "Sachet": (["sachet"], []),
    "Powder": (["powder"], ["inhaler"]),
    "Lotion": (["lotion"], []),
    "Spray": (["spray"], []),
    "Patch": (["patch"], []),
}


def _match_rules(text: str) -> Optional[str]:
    for canonical, pattern in _DETECTION_RULES:
        if pattern.search(text):
            return canonical
    return None


def normalize_dosage_form_label(raw: Optional[str]) -> Optional[str]:
    """Normalize a user-provided dosage-form filter label to a canonical form."""
    if not raw:
        return None
    cleaned = " ".join(raw.strip().lower().split())
    if not cleaned or cleaned == "all":
        return None
    if cleaned in _LABEL_ALIASES:
        return _LABEL_ALIASES[cleaned]
    return _match_rules(cleaned)


def detect_dosage_form(
    formulation: Optional[str],
    name: Optional[str],
) -> tuple[Optional[str], Optional[str]]:
    """Detect canonical dosage form from explicit source field or product name.

    Returns `(canonical_form, source)` where source is `"source_formulation"`,
    `"product_name"`, or `None` when no explicit form is present.
    """
    if formulation and formulation.strip():
        matched = _match_rules(formulation.strip())
        if matched:
            return matched, "source_formulation"

    if name and name.strip():
        matched = _match_rules(name.strip())
        if matched:
            return matched, "product_name"

    return None, None


def build_dosage_form_sql_filter(
    dosage_form: Optional[str],
) -> Optional[tuple[str, list[str]]]:
    """Build a parameterized SQL clause matching explicit form or product name."""
    canonical = normalize_dosage_form_label(dosage_form)
    if not canonical or canonical not in _SQL_KEYWORDS:
        return None

    includes, excludes = _SQL_KEYWORDS[canonical]
    or_clauses: list[str] = []
    params: list[str] = []

    for kw in includes:
        pattern = f"%{kw}%"
        or_clauses.append("LOWER(COALESCE(m.formulation, '')) LIKE ?")
        params.append(pattern)
        # Word-ish matching on normalized_name (start, space-prefixed, hyphen-prefixed)
        if kw in {"tab", "cap", "inj", "gel", "oint", "syr", "susp", "drop"}:
            or_clauses.append("(m.normalized_name LIKE ? OR m.normalized_name LIKE ? OR m.normalized_name LIKE ?)")
            params.extend([f"% {kw} %", f"% {kw}", f"%-{kw}%"])
        else:
            or_clauses.append("m.normalized_name LIKE ?")
            params.append(pattern)

    sql = f"({' OR '.join(or_clauses)})"
    for excl in excludes:
        excl_pat = f"%{excl}%"
        sql += " AND LOWER(COALESCE(m.formulation, '')) NOT LIKE ? AND m.normalized_name NOT LIKE ?"
        params.extend([excl_pat, excl_pat])

    return sql, params
