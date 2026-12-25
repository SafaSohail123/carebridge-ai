"""Incremental, idempotent doctor enrichment & upsert engine for CareBridge.

Strictly operates IN-PLACE on ``indexes/healthcare_directory.sqlite3``:
- Never rebuilds the database from scratch.
- Never deletes existing doctor records.
- Deduplicates within the same hospital_id by normalized_name while preserving
  multi-hospital affiliations for doctors practising at multiple hospitals.
- Preserves missing fields as NULL (never fabricates schedules, fees, or credentials).
- Filters out known WordPress theme demo placeholder entries.
"""

from __future__ import annotations

import html
import json
import re
import shutil
import sqlite3
from pathlib import Path
from typing import Any, Optional

ROOT = Path(__file__).resolve().parent
INDEX_DIR = ROOT / "indexes"
DB_PATH = INDEX_DIR / "healthcare_directory.sqlite3"
BACKUP_PATH = INDEX_DIR / "healthcare_directory.sqlite3.bak"
LAST_VERIFIED_DATE = "2026-12-25"

SCRIPT_STYLE_RE = re.compile(r"<script.*?</script>|<style.*?</style>|<!--.*?-->", re.S | re.I)
TAG_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")
ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")

# Known WordPress theme demo/placeholder names discovered during audit.
DEMO_PLACEHOLDER_TOKENS = {
    "zinia zara",
    "nadim kamal",
    "rihana roy",
    "steven roy",
    "jorge carnival",
    "aimee devlin",
    "andrew bert",
    "ken morgan",
    "jordan kelley",
    "jane doe",
    "john doe",
}

DAY_EXPANSION = [
    ("monday", "Mon"),
    ("mon", "Mon"),
    ("tuesday", "Tue"),
    ("tue", "Tue"),
    ("wednesday", "Wed"),
    ("wed", "Wed"),
    ("thursday", "Thu"),
    ("thu", "Thu"),
    ("friday", "Fri"),
    ("fri", "Fri"),
    ("saturday", "Sat"),
    ("sat", "Sat"),
    ("sunday", "Sun"),
    ("sun", "Sun"),
]
DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
DAY_INDEX = {d: i for i, d in enumerate(DAY_ORDER)}

# Factual audit record explaining outcomes for all 38 originally zero-doctor hospitals.
AUDIT_LOG_PATH = ROOT / "doctor_enrichment_audit.json"


def ensure_backup() -> None:
    if not BACKUP_PATH.exists() and DB_PATH.exists():
        shutil.copy2(DB_PATH, BACKUP_PATH)


def clean_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    text = SCRIPT_STYLE_RE.sub(" ", str(raw))
    text = html.unescape(text)
    text = ZERO_WIDTH_RE.sub("", text)
    text = TAG_RE.sub(" ", text)
    text = html.unescape(text)
    return WS_RE.sub(" ", text).strip()


def normalize_name(name: str) -> str:
    n = clean_text(name).lower()
    # Strip common titles/prefixes repeatedly so "Prof. Dr." / "Brig (R) Dr." align
    for _ in range(3):
        n = re.sub(
            r"^(?:prof|professor|dr|assistant|associate|consultant|brig|col|maj|lt|gen|cdre|gp|capt|r|retd|retired|surg|haji|mr|mrs|ms|miss|syed|engr|pt)\.?\s*(?:\(r(?:etd)?\.?\)\s*)?",
            "",
            n,
            flags=re.I,
        ).strip()
    n = re.sub(r"[^a-z0-9\s]", " ", n)
    return WS_RE.sub(" ", n).strip()


def is_demo_or_invalid_name(name: str) -> bool:
    c = clean_text(name)
    if not c or len(c) < 4 or len(c) > 100:
        return True
    low = c.lower()
    if any(tok in low for tok in DEMO_PLACEHOLDER_TOKENS):
        return True
    norm = normalize_name(c)
    if not norm or len(norm) < 3 or norm in DEMO_PLACEHOLDER_TOKENS:
        return True
    bad_phrases = (
        "find a doctor",
        "book appointment",
        "make an appointment",
        "contact us",
        "all rights reserved",
        "privacy policy",
        "read more",
        "view profile",
        "management team",
        "executive team",
        "board member",
        "our doctors",
        "doctor timing",
        "copyright",
        "hospital",
        "department of",
        "click here",
        "loading",
    )
    if any(bp == low or (bp in low and len(low) > 28) for bp in bad_phrases):
        return True
    if low in {"dr.", "dr", "prof", "prof.", "consultant", "doctor", "specialist"}:
        return True
    return False


def expand_day_tokens(day_text: str) -> list[str]:
    """Expand expressions like 'Mon to Sat', 'Mon, Wed & Fri', 'Daily' into ['Mon', ...]."""
    raw = clean_text(day_text)
    if not raw:
        return []
    low = raw.lower()
    if "daily" in low or "7 days" in low or "all days" in low:
        return list(DAY_ORDER)

    # Handle ranges like "mon to fri", "monday - thursday"
    found: list[str] = []
    range_pat = re.compile(
        r"\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\s*(?:to|thru|through|\-|–|—)\s*(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b",
        re.I,
    )
    for m in range_pat.finditer(low):
        s_tok = m.group(1)[:3].capitalize()
        e_tok = m.group(2)[:3].capitalize()
        if s_tok in DAY_INDEX and e_tok in DAY_INDEX:
            si, ei = DAY_INDEX[s_tok], DAY_INDEX[e_tok]
            if si <= ei:
                for d in DAY_ORDER[si : ei + 1]:
                    if d not in found:
                        found.append(d)
            else:
                for d in DAY_ORDER[si:] + DAY_ORDER[: ei + 1]:
                    if d not in found:
                        found.append(d)

    # Also match individual days mentioned
    indiv_pat = re.compile(
        r"\b(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thur|thu|friday|fri|saturday|sat|sunday|sun)\b",
        re.I,
    )
    for m in indiv_pat.finditer(low):
        tok = m.group(1)[:3].capitalize()
        if tok in DAY_INDEX and tok not in found:
            found.append(tok)

    return sorted(found, key=lambda d: DAY_INDEX[d])


def build_schedule_summary(
    slots: list[dict[str, str]],
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    if not slots:
        return None, None, None
    days: list[str] = []
    timings: list[str] = []
    seen_slots: set[tuple[str, str, str]] = set()
    deduped: list[dict[str, str]] = []
    for s in slots:
        d = clean_text(s.get("day", ""))
        t = clean_text(s.get("timings", ""))
        sh = clean_text(s.get("shift", ""))
        cl = clean_text(s.get("clinic", "")) or "OPD Clinic"
        if not d and not t:
            continue
        key = (d.lower(), sh.lower(), t.lower())
        if key in seen_slots:
            continue
        seen_slots.add(key)
        deduped.append({"clinic": cl, "day": d, "shift": sh, "timings": t})
        for expanded in expand_day_tokens(d):
            if expanded not in days:
                days.append(expanded)
        if not days and d:
            days.append(d)
        label = f"{d}: {t}" if (d and t) else (t or d)
        if sh and d and t:
            label = f"{d} ({sh}): {t}"
        if label and label not in timings:
            timings.append(label)

    if not deduped:
        return None, None, None
    days_sorted = sorted(days, key=lambda d: DAY_INDEX[d]) if all(d in DAY_INDEX for d in days) else days
    days_str = ", ".join(days_sorted) if days_sorted else None
    timings_str = (
        " | ".join(timings[:6]) + (" ..." if len(timings) > 6 else "")
        if timings
        else None
    )
    return json.dumps(deduped, ensure_ascii=False), days_str, timings_str


def make_doc(
    *,
    doc_id: str,
    hospital_id: str,
    name: str,
    specialty: str,
    city: str,
    clinic_location: str,
    contact_phone: str,
    official_profile_url: str,
    appointment_url: str,
    source_name: str,
    source_url: Optional[str] = None,
    role: Optional[str] = None,
    sub_specialty: Optional[str] = None,
    department: Optional[str] = None,
    qualifications: Optional[str] = None,
    experience: Optional[str] = None,
    branch: Optional[str] = None,
    schedule_slots: Optional[list[dict[str, str]]] = None,
    consultation_days: Optional[str] = None,
    consultation_timings: Optional[str] = None,
    published_fee: Optional[str] = None,
) -> dict[str, Any]:
    clean_name = clean_text(name)
    clean_name = re.sub(r"^(Dr\.?\s+)+", "Dr. ", clean_name, flags=re.I)
    sched_json, sum_days, sum_timings = build_schedule_summary(schedule_slots or [])
    final_days = sum_days or (clean_text(consultation_days) or None)
    final_timings = sum_timings or (clean_text(consultation_timings) or None)
    if not sched_json and (final_days or final_timings):
        sched_json = json.dumps(
            [
                {
                    "clinic": branch or "OPD Clinic",
                    "day": final_days or "",
                    "shift": "",
                    "timings": final_timings or "",
                }
            ],
            ensure_ascii=False,
        )

    qual_clean = clean_text(qualifications) or None
    if qual_clean and len(qual_clean) > 380:
        qual_clean = qual_clean[:377] + "..."

    spec_clean = clean_text(specialty) or "General Medicine"
    if len(spec_clean) > 120:
        spec_clean = spec_clean[:117] + "..."

    return {
        "id": doc_id,
        "hospital_id": hospital_id,
        "name": clean_name,
        "normalized_name": normalize_name(clean_name),
        "role": clean_text(role) or None,
        "specialty": spec_clean,
        "sub_specialty": clean_text(sub_specialty) or None,
        "department": clean_text(department) or spec_clean or None,
        "qualifications": qual_clean,
        "experience": clean_text(experience) or None,
        "city": clean_text(city),
        "branch": clean_text(branch) or clean_text(clinic_location),
        "clinic_location": clean_text(clinic_location),
        "consultation_schedule_json": sched_json,
        "consultation_days": final_days,
        "consultation_timings": final_timings,
        "published_fee": clean_text(published_fee) or None,
        "contact_phone": clean_text(contact_phone),
        "official_profile_url": official_profile_url.strip(),
        "appointment_url": appointment_url.strip(),
        "source_name": clean_text(source_name),
        "source_url": (source_url or official_profile_url).strip(),
        "last_verified_date": LAST_VERIFIED_DATE,
    }


def _merge_doc_records(base: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    merged = dict(base)
    for key in (
        "role",
        "sub_specialty",
        "department",
        "qualifications",
        "experience",
        "published_fee",
        "consultation_days",
        "consultation_timings",
        "consultation_schedule_json",
    ):
        if not merged.get(key) and incoming.get(key):
            merged[key] = incoming[key]
        elif key == "qualifications" and incoming.get(key) and merged.get(key):
            if len(str(incoming[key])) > len(str(merged[key])) and len(str(incoming[key])) <= 380:
                merged[key] = incoming[key]
    # Merge schedule slots JSON if both exist
    if base.get("consultation_schedule_json") and incoming.get("consultation_schedule_json"):
        try:
            s1 = json.loads(base["consultation_schedule_json"])
            s2 = json.loads(incoming["consultation_schedule_json"])
            if isinstance(s1, list) and isinstance(s2, list):
                sj, ds, ts = build_schedule_summary(s1 + s2)
                if sj:
                    merged["consultation_schedule_json"] = sj
                    merged["consultation_days"] = ds
                    merged["consultation_timings"] = ts
        except Exception:
            pass
    # Merge branch strings if distinct
    b1 = (base.get("branch") or "").strip()
    b2 = (incoming.get("branch") or "").strip()
    if b1 and b2 and b2.lower() not in b1.lower():
        combined = f"{b1}; {b2}"
        if len(combined) <= 240:
            merged["branch"] = combined
    return merged


def rebuild_fts(conn: sqlite3.Connection) -> None:
    conn.execute("DELETE FROM doctors_fts")
    conn.execute(
        """
        INSERT INTO doctors_fts (
            doctor_id, name, specialty, sub_specialty, department,
            qualifications, branch, clinic_location, hospital_name
        )
        SELECT
            d.id,
            d.name,
            d.specialty,
            COALESCE(d.sub_specialty, ''),
            COALESCE(d.department, ''),
            COALESCE(d.qualifications, ''),
            COALESCE(d.branch, ''),
            d.clinic_location,
            h.name
        FROM doctors d
        JOIN hospitals h ON h.id = d.hospital_id
        """
    )


def upsert_hospital_doctors(
    hospital_id: str,
    doctors: list[dict[str, Any]],
    *,
    doctors_directory_url: Optional[str] = None,
    appointment_url: Optional[str] = None,
) -> dict[str, int]:
    """Idempotently upsert doctors for ONE hospital without touching any other hospital."""
    ensure_backup()

    # Deduplicate incoming records strictly within this hospital_id by normalized_name
    deduped_by_name: dict[str, dict[str, Any]] = {}
    skipped_invalid = 0
    for d in doctors:
        if d.get("hospital_id") != hospital_id:
            continue
        if is_demo_or_invalid_name(d.get("name", "")):
            skipped_invalid += 1
            continue
        nkey = d.get("normalized_name") or normalize_name(d.get("name", ""))
        if not nkey:
            skipped_invalid += 1
            continue
        d = dict(d)
        d["normalized_name"] = nkey
        if nkey in deduped_by_name:
            deduped_by_name[nkey] = _merge_doc_records(deduped_by_name[nkey], d)
        else:
            deduped_by_name[nkey] = d

    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    inserted = 0
    updated = 0
    try:
        hosp = conn.execute("SELECT * FROM hospitals WHERE id = ?", (hospital_id,)).fetchone()
        if not hosp:
            raise ValueError(f"Unknown hospital_id: {hospital_id}")

        # Build existing lookup for THIS hospital only (allows same doctor at multiple hospitals)
        existing_rows = conn.execute(
            "SELECT id, normalized_name FROM doctors WHERE hospital_id = ?",
            (hospital_id,),
        ).fetchall()
        existing_by_norm = {r["normalized_name"]: r["id"] for r in existing_rows}

        for nkey, rec in deduped_by_name.items():
            # Reuse existing ID if same normalized name already stored for this hospital
            target_id = existing_by_norm.get(nkey, rec["id"])
            rec["id"] = target_id
            already_exists = target_id in existing_by_norm.values() or conn.execute(
                "SELECT 1 FROM doctors WHERE id = ?", (target_id,)
            ).fetchone() is not None

            conn.execute(
                """
                INSERT INTO doctors (
                    id, hospital_id, name, normalized_name, role,
                    specialty, sub_specialty, department, qualifications, experience,
                    city, branch, clinic_location,
                    consultation_schedule_json, consultation_days, consultation_timings,
                    published_fee, contact_phone, official_profile_url, appointment_url,
                    source_name, source_url, last_verified_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    role = COALESCE(excluded.role, doctors.role),
                    specialty = CASE
                        WHEN doctors.specialty IS NULL OR doctors.specialty IN ('', 'Consultant', 'General Medicine')
                        THEN excluded.specialty
                        ELSE doctors.specialty
                    END,
                    sub_specialty = COALESCE(excluded.sub_specialty, doctors.sub_specialty),
                    department = COALESCE(excluded.department, doctors.department),
                    qualifications = COALESCE(excluded.qualifications, doctors.qualifications),
                    experience = COALESCE(excluded.experience, doctors.experience),
                    branch = COALESCE(excluded.branch, doctors.branch),
                    consultation_schedule_json = COALESCE(excluded.consultation_schedule_json, doctors.consultation_schedule_json),
                    consultation_days = COALESCE(excluded.consultation_days, doctors.consultation_days),
                    consultation_timings = COALESCE(excluded.consultation_timings, doctors.consultation_timings),
                    published_fee = COALESCE(excluded.published_fee, doctors.published_fee),
                    last_verified_date = excluded.last_verified_date
                """,
                (
                    rec["id"],
                    hospital_id,
                    rec["name"],
                    rec["normalized_name"],
                    rec["role"],
                    rec["specialty"],
                    rec["sub_specialty"],
                    rec["department"],
                    rec["qualifications"],
                    rec["experience"],
                    rec["city"],
                    rec["branch"],
                    rec["clinic_location"],
                    rec["consultation_schedule_json"],
                    rec["consultation_days"],
                    rec["consultation_timings"],
                    rec["published_fee"],
                    rec["contact_phone"],
                    rec["official_profile_url"],
                    rec["appointment_url"],
                    rec["source_name"],
                    rec["source_url"],
                    rec["last_verified_date"],
                ),
            )
            existing_by_norm[nkey] = target_id
            if already_exists:
                updated += 1
            else:
                inserted += 1

        # Merge newly imported specialties & departments into hospital record
        spec_set = set(json.loads(hosp["specialties_json"] or "[]"))
        dept_set = set(json.loads(hosp["departments_json"] or "[]"))
        for rec in deduped_by_name.values():
            if rec.get("specialty") and rec["specialty"] not in ("Consultant",):
                spec_set.add(rec["specialty"])
            if rec.get("department") and rec["department"] not in ("Consultant",):
                dept_set.add(rec["department"])

        new_dir_url = doctors_directory_url or hosp["doctors_directory_url"]
        new_appt_url = appointment_url or hosp["appointment_url"]
        conn.execute(
            """
            UPDATE hospitals
            SET specialties_json = ?,
                departments_json = ?,
                doctors_directory_url = ?,
                appointment_url = ?,
                last_verified_date = ?
            WHERE id = ?
            """,
            (
                json.dumps(sorted(spec_set), ensure_ascii=False),
                json.dumps(sorted(dept_set), ensure_ascii=False),
                new_dir_url,
                new_appt_url,
                LAST_VERIFIED_DATE,
                hospital_id,
            ),
        )

        rebuild_fts(conn)
        conn.commit()
        total_for_hosp = conn.execute(
            "SELECT COUNT(*) FROM doctors WHERE hospital_id = ?", (hospital_id,)
        ).fetchone()[0]
        sched_for_hosp = conn.execute(
            "SELECT COUNT(*) FROM doctors WHERE hospital_id = ? AND consultation_schedule_json IS NOT NULL",
            (hospital_id,),
        ).fetchone()[0]
        return {
            "inserted": inserted,
            "updated": updated,
            "skipped_invalid": skipped_invalid,
            "hospital_total_doctors": int(total_for_hosp),
            "hospital_with_schedules": int(sched_for_hosp),
        }
    finally:
        conn.close()


def update_hospital_urls(
    hospital_id: str,
    *,
    doctors_directory_url: Optional[str] = None,
    appointment_url: Optional[str] = None,
) -> None:
    ensure_backup()
    conn = sqlite3.connect(str(DB_PATH))
    try:
        if doctors_directory_url:
            conn.execute(
                "UPDATE hospitals SET doctors_directory_url = ?, last_verified_date = ? WHERE id = ?",
                (doctors_directory_url, LAST_VERIFIED_DATE, hospital_id),
            )
        if appointment_url:
            conn.execute(
                "UPDATE hospitals SET appointment_url = ?, last_verified_date = ? WHERE id = ?",
                (appointment_url, LAST_VERIFIED_DATE, hospital_id),
            )
        conn.commit()
    finally:
        conn.close()


def enrich_existing_schedules(
    hospital_id: str,
    updates: list[dict[str, Any]],
) -> dict[str, int]:
    """Update consultation schedules / qualifications on existing doctor rows in-place."""
    ensure_backup()
    conn = sqlite3.connect(str(DB_PATH))
    updated = 0
    try:
        for u in updates:
            doc_id = u.get("id")
            if not doc_id:
                continue
            sched_json = u.get("consultation_schedule_json")
            days = u.get("consultation_days")
            timings = u.get("consultation_timings")
            quals = u.get("qualifications")
            exp = u.get("experience")
            fee = u.get("published_fee")
            if not any([sched_json, days, timings, quals, exp, fee]):
                continue
            cur = conn.execute(
                """
                UPDATE doctors
                SET consultation_schedule_json = COALESCE(?, consultation_schedule_json),
                    consultation_days = COALESCE(?, consultation_days),
                    consultation_timings = COALESCE(?, consultation_timings),
                    qualifications = CASE
                        WHEN qualifications IS NULL OR qualifications = '' THEN ?
                        ELSE qualifications
                    END,
                    experience = CASE
                        WHEN experience IS NULL OR experience = '' THEN ?
                        ELSE experience
                    END,
                    published_fee = CASE
                        WHEN published_fee IS NULL OR published_fee = '' THEN ?
                        ELSE published_fee
                    END,
                    last_verified_date = ?
                WHERE id = ? AND hospital_id = ?
                """,
                (sched_json, days, timings, quals, exp, fee, LAST_VERIFIED_DATE, doc_id, hospital_id),
            )
            if cur.rowcount > 0:
                updated += 1
        rebuild_fts(conn)
        conn.commit()
        sched_cnt = conn.execute(
            "SELECT COUNT(*) FROM doctors WHERE hospital_id = ? AND consultation_schedule_json IS NOT NULL",
            (hospital_id,),
        ).fetchone()[0]
        return {"updated": updated, "hospital_with_schedules": int(sched_cnt)}
    finally:
        conn.close()


def record_audit_entry(hospital_id: str, entry: dict[str, Any]) -> None:
    data: dict[str, Any] = {}
    if AUDIT_LOG_PATH.exists():
        try:
            data = json.loads(AUDIT_LOG_PATH.read_text(encoding="utf-8"))
        except Exception:
            data = {}
    data[hospital_id] = entry
    AUDIT_LOG_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def print_db_summary() -> dict[str, Any]:
    conn = sqlite3.connect(str(DB_PATH))
    try:
        total_h = conn.execute("SELECT COUNT(*) FROM hospitals").fetchone()[0]
        total_d = conn.execute("SELECT COUNT(*) FROM doctors").fetchone()[0]
        sched_d = conn.execute(
            "SELECT COUNT(*) FROM doctors WHERE consultation_schedule_json IS NOT NULL OR consultation_days IS NOT NULL OR consultation_timings IS NOT NULL"
        ).fetchone()[0]
        hosp_with_d = conn.execute(
            "SELECT COUNT(DISTINCT hospital_id) FROM doctors"
        ).fetchone()[0]
        zero_h = total_h - hosp_with_d
        summary = {
            "total_hospitals": int(total_h),
            "total_doctors": int(total_d),
            "hospitals_with_doctors": int(hosp_with_d),
            "hospitals_without_doctors": int(zero_h),
            "doctors_with_schedules": int(sched_d),
        }
        print(json.dumps(summary, indent=2))
        return summary
    finally:
        conn.close()


if __name__ == "__main__":
    print_db_summary()
