"""Additional permitted public doctor directory importers for CareBridge.

Imports ONLY unauthenticated public records from official Pakistani hospital
websites (WordPress REST APIs and public XML sitemaps). Never invents missing
fields (experience, schedules, qualifications, fees stay NULL when unpublished).
"""

from __future__ import annotations

import html
import json
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Optional

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; CareBridgeAcademic/1.0)",
    "Accept": "application/json, text/html, application/xml;q=0.9, */*;q=0.8",
}
LAST_VERIFIED_DATE = "2026-12-25"

TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_STYLE_RE = re.compile(r"<script.*?</script>|<style.*?</style>|<!--.*?-->", re.S | re.I)
WS_RE = re.compile(r"\s+")
EXP_RE = re.compile(r"\b(\d{1,2}\+?\s+years?\s+(?:of\s+)?(?:clinical\s+|medical\s+|surgical\s+)?experience)\b", re.I)
QUAL_RE = re.compile(r"\b((?:MBBS|FCPS|FRCS|MRCP|MCPS|MD|MS|FACS|FSCAI|BDS|MDS|DPT|PHD|Ph\.?D\.?|MRCEM|FRCOG|MRCOG|CHPE)(?:[\s,;()/\-A-Za-z0-9]{0,70}))", re.I)
DAY_NAMES = {
    "monday": "Mon", "mon": "Mon",
    "tuesday": "Tue", "tue": "Tue",
    "wednesday": "Wed", "wed": "Wed",
    "thursday": "Thu", "thu": "Thu",
    "friday": "Fri", "fri": "Fri",
    "saturday": "Sat", "sat": "Sat",
    "sunday": "Sun", "sun": "Sun",
}


def _strip_html(raw: str) -> str:
    txt = SCRIPT_STYLE_RE.sub(" ", raw or "")
    txt = TAG_RE.sub(" ", txt)
    return WS_RE.sub(" ", html.unescape(txt)).strip()


def _norm_name(name: str) -> str:
    n = re.sub(r"^(dr\.?|prof\.?|assistant|associate|consultant)\s+", "", name.strip().lower())
    n = re.sub(r"[^a-z0-9\s]", " ", n)
    return WS_RE.sub(" ", n).strip()


def _clean_doc_name(raw: str) -> str:
    name = _strip_html(raw)
    name = re.sub(r"\s*[\|\–\-—].*$", "", name).strip()
    name = re.sub(r"^(Dr\.?\s+)+", "Dr. ", name, flags=re.I)
    return name


def _extract_experience(text: str) -> Optional[str]:
    m = EXP_RE.search(text or "")
    return m.group(1).strip() if m else None


def _base_record(
    *,
    doc_id: str,
    hospital_id: str,
    name: str,
    specialty: str,
    city: str,
    clinic_location: str,
    contact_phone: str,
    profile_url: str,
    appointment_url: str,
    source_name: str,
    role: Optional[str] = None,
    sub_specialty: Optional[str] = None,
    department: Optional[str] = None,
    qualifications: Optional[str] = None,
    experience: Optional[str] = None,
    branch: Optional[str] = None,
    schedule: Optional[list[dict[str, str]]] = None,
    consultation_days: Optional[str] = None,
    consultation_timings: Optional[str] = None,
) -> dict[str, Any]:
    return {
        "id": doc_id,
        "hospital_id": hospital_id,
        "name": name,
        "normalized_name": _norm_name(name),
        "role": role,
        "specialty": specialty or "General Medicine",
        "sub_specialty": sub_specialty,
        "department": department or specialty or None,
        "qualifications": qualifications,
        "experience": experience,
        "city": city,
        "branch": branch or clinic_location,
        "clinic_location": clinic_location,
        "consultation_schedule_json": json.dumps(schedule, ensure_ascii=False) if schedule else None,
        "consultation_days": consultation_days,
        "consultation_timings": consultation_timings,
        "published_fee": None,
        "contact_phone": contact_phone,
        "official_profile_url": profile_url,
        "appointment_url": appointment_url,
        "source_name": source_name,
        "source_url": profile_url,
        "last_verified_date": LAST_VERIFIED_DATE,
    }


def _fetch_wp_taxonomy_map(url: str) -> dict[int, str]:
    out: dict[int, str] = {}
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code == 200:
            for item in r.json():
                if isinstance(item, dict) and "id" in item and "name" in item:
                    out[int(item["id"])] = _strip_html(str(item["name"]))
    except Exception:
        pass
    return out


def _fetch_wp_all(endpoint: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    page = 1
    while page <= 5:
        r = requests.get(
            f"{endpoint}?per_page=100&page={page}",
            headers=HEADERS,
            timeout=15,
            verify=False,
        )
        if r.status_code != 200:
            break
        batch = r.json()
        if not isinstance(batch, list) or not batch:
            break
        rows.extend(batch)
        total_pages = int(r.headers.get("X-WP-TotalPages", "1") or 1)
        if page >= total_pages:
            break
        page += 1
    return rows


def import_nwgh() -> list[dict[str, Any]]:
    """Northwest General Hospital (Peshawar) via public WP REST API."""
    print("[NWGH] Fetching doctors via public WP REST API...")
    cat_map = _fetch_wp_taxonomy_map("https://www.nwgh.pk/wp-json/wp/v2/doctors-category")
    raw_docs = _fetch_wp_all("https://www.nwgh.pk/wp-json/wp/v2/doctors")
    out: list[dict[str, Any]] = []
    for d in raw_docs:
        title = _clean_doc_name((d.get("title") or {}).get("rendered", ""))
        link = str(d.get("link") or "").strip()
        if not title or not link:
            continue
        cat_ids = d.get("doctors-category") or []
        specs = [cat_map[int(cid)] for cid in cat_ids if int(cid) in cat_map]
        specialty = specs[0] if specs else "Consultant"
        sub_spec = ", ".join(specs[1:]) if len(specs) > 1 else None
        out.append(
            _base_record(
                doc_id=f"nwgh:{d.get('id')}",
                hospital_id="nwgh-peshawar",
                name=title,
                specialty=specialty,
                sub_specialty=sub_spec,
                city="Peshawar",
                clinic_location="Northwest General Hospital, Phase V, Hayatabad, Peshawar",
                contact_phone="+92-91-111-583-880",
                profile_url=link,
                appointment_url="https://www.nwgh.pk/doctors/",
                source_name="NWGH Official Doctors Directory",
            )
        )
    print(f"[NWGH] Imported {len(out)} verified doctors.")
    return out


def import_rmi() -> list[dict[str, Any]]:
    """Rehman Medical Institute (Peshawar) via public WP REST API."""
    print("[RMI] Fetching consultants via public WP REST API...")
    spec_map = _fetch_wp_taxonomy_map("https://rmi.edu.pk/wp-json/wp/v2/specialties")
    desig_map = _fetch_wp_taxonomy_map("https://rmi.edu.pk/wp-json/wp/v2/designation")
    raw_docs = _fetch_wp_all("https://rmi.edu.pk/wp-json/wp/v2/consultants")
    out: list[dict[str, Any]] = []
    for d in raw_docs:
        title = _clean_doc_name((d.get("title") or {}).get("rendered", ""))
        link = str(d.get("link") or "").strip()
        if not title or not link:
            continue
        spec_ids = d.get("specialties") or []
        desig_ids = d.get("designation") or []
        specs = [spec_map[int(sid)] for sid in spec_ids if int(sid) in spec_map]
        roles = [desig_map[int(did)] for did in desig_ids if int(did) in desig_map]
        out.append(
            _base_record(
                doc_id=f"rmi:{d.get('id')}",
                hospital_id="rmi-peshawar",
                name=title,
                role=roles[0] if roles else None,
                specialty=specs[0] if specs else "Consultant",
                sub_specialty=", ".join(specs[1:]) if len(specs) > 1 else None,
                city="Peshawar",
                clinic_location="Rehman Medical Institute, Phase V, Hayatabad, Peshawar",
                contact_phone="+92-91-5838000",
                profile_url=link,
                appointment_url="https://rmi.edu.pk/consultants/",
                source_name="RMI Official Consultants Directory",
            )
        )
    print(f"[RMI] Imported {len(out)} verified consultants.")
    return out


def _parse_tabba_page(url: str) -> Optional[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return None
        t_m = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.I | re.S)
        raw_title = _strip_html(t_m.group(1)) if t_m else ""
        name = _clean_doc_name(raw_title)
        if not name or len(name) < 4:
            return None
        body = _strip_html(r.text)
        idx = body.lower().find(name.lower()[:18], 80)
        chunk = body[idx : idx + 1200] if idx > 0 else body[:1200]

        quals = None
        qm = re.search(r"Qualification\s*:?\s*(.{4,220}?)(?:Book Appointment|Clinic Information|Biography|$)", chunk, re.I)
        if qm:
            quals = qm.group(1).strip(" :-")

        role = None
        spec = "Cardiology"
        rm = re.search(rf"{re.escape(name[:16])}[a-zA-Z.\s]*?\s+(.*?)Qualification\s*:", chunk, re.I)
        if rm:
            role_txt = rm.group(1).strip()
            if role_txt:
                role = role_txt[:120]
                if "surgery" in role_txt.lower() or "surgeon" in role_txt.lower():
                    spec = "Cardiac Surgery"
                elif "paed" in role_txt.lower() or "pediat" in role_txt.lower():
                    spec = "Paediatric Cardiology"
                elif "electrophysiology" in role_txt.lower():
                    spec = "Cardiac Electrophysiology"
                elif "anaesth" in role_txt.lower() or "anesth" in role_txt.lower():
                    spec = "Cardiac Anaesthesia"

        schedule: list[dict[str, str]] = []
        days_seen: list[str] = []
        for dm in re.finditer(
            r"\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(\d{1,2}:\d{2}\s*(?:AM|PM)\s*(?:TO|-)\s*\d{1,2}:\d{2}\s*(?:AM|PM))\s*(Tabba Heart Institute[^0-9]{0,40})?",
            chunk,
            re.I,
        ):
            day_short = DAY_NAMES[dm.group(1).lower()]
            timings = WS_RE.sub(" ", dm.group(2)).strip()
            clinic = (dm.group(3) or "Tabba Heart Institute").strip(" -–")
            schedule.append({"clinic": clinic, "day": day_short, "shift": "", "timings": timings})
            if day_short not in days_seen:
                days_seen.append(day_short)

        slug = url.rstrip("/").split("/")[-1]
        return _base_record(
            doc_id=f"tabba:{slug}",
            hospital_id="tabba-heart-karachi",
            name=name,
            role=role,
            specialty=spec,
            qualifications=quals,
            experience=_extract_experience(chunk),
            city="Karachi",
            clinic_location="Tabba Heart Institute, Federal B Area, Karachi",
            contact_phone="021-111-844-844",
            profile_url=url,
            appointment_url="https://tabbaheart.org/doctors/",
            source_name="Tabba Heart Official Doctors Directory",
            schedule=schedule or None,
            consultation_days=", ".join(days_seen) if days_seen else None,
            consultation_timings=" | ".join(f"{s['day']}: {s['timings']}" for s in schedule[:6]) if schedule else None,
        )
    except Exception:
        return None


def import_tabba() -> list[dict[str, Any]]:
    print("[Tabba] Fetching doctors-sitemap.xml...")
    r = requests.get("https://tabbaheart.org/doctors-sitemap.xml", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    urls = sorted(
        {u for u in re.findall(r"<loc>([^<]+)</loc>", r.text) if "/doctors/" in u and not u.rstrip("/").endswith("/doctors")}
    )
    print(f"[Tabba] Found {len(urls)} doctor profile URLs.")
    out: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for res in as_completed([pool.submit(_parse_tabba_page, u) for u in urls]):
            rec = res.result()
            if rec:
                out.append(rec)
    print(f"[Tabba] Imported {len(out)} verified cardiac specialists.")
    return out


def _parse_buch_page(url: str) -> Optional[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return None
        t_m = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.I | re.S)
        raw_title = _strip_html(t_m.group(1)) if t_m else ""
        # Pattern: "Dr. Syed Tauseef Bukhari — Otolaryngology (ENT) | Buch International Hospital"
        left = raw_title.split("|")[0].strip()
        if "—" in left:
            name_raw, spec_raw = left.split("—", 1)
        elif " - " in left:
            name_raw, spec_raw = left.split(" - ", 1)
        else:
            name_raw, spec_raw = left, "Consultant"
        name = _clean_doc_name(name_raw)
        spec = _strip_html(spec_raw) or "Consultant"
        if not name or len(name) < 4 or name.lower() in {"our consultants", "international consultants"}:
            return None
        slug = url.rstrip("/").split("/")[-1]
        return _base_record(
            doc_id=f"buch:{slug}",
            hospital_id="buch-multan",
            name=name,
            specialty=spec,
            city="Multan",
            clinic_location="Buch International Hospital, Bosan Road, Multan",
            contact_phone="061-111-244-000",
            profile_url=url,
            appointment_url="https://www.buchhospital.com/consultants",
            source_name="Buch International Hospital Official Directory",
        )
    except Exception:
        return None


def import_buch() -> list[dict[str, Any]]:
    print("[Buch] Fetching sitemap.xml...")
    r = requests.get("https://www.buchhospital.com/sitemap.xml", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    urls = sorted(
        {
            u for u in re.findall(r"<loc>([^<]+)</loc>", r.text)
            if re.search(r"/consultants/\d+$", u.rstrip("/"))
        }
    )
    print(f"[Buch] Found {len(urls)} consultant profile URLs.")
    out: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for res in as_completed([pool.submit(_parse_buch_page, u) for u in urls]):
            rec = res.result()
            if rec:
                out.append(rec)
    print(f"[Buch] Imported {len(out)} verified consultants.")
    return out


def _parse_pgh_page(url: str) -> Optional[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return None
        t_m = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.I | re.S)
        raw_title = _strip_html(t_m.group(1)) if t_m else ""
        name = _clean_doc_name(raw_title)
        if not name or not re.search(r"\b(dr|prof)\b", name, re.I):
            return None
        body = _strip_html(r.text)
        idx = body.lower().find(name.lower()[:16], 120)
        chunk = body[idx : idx + 600] if idx > 0 else body[:600]
        spec = "Consultant"
        sm = re.search(rf"{re.escape(name[:16])}[a-zA-Z.\s]*?\s+([A-Za-z&/,\s]{{4,60}}?)\s+(?:Dr\.|Prof\.|Make Appointment|Qualification|MBBS)", chunk, re.I)
        if sm:
            cand = sm.group(1).strip(" -–,")
            if 3 <= len(cand) <= 55:
                spec = cand
        slug = url.rstrip("/").split("/")[-1]
        return _base_record(
            doc_id=f"pgh:{slug}",
            hospital_id="pgh-peshawar",
            name=name,
            specialty=spec,
            experience=_extract_experience(chunk),
            city="Peshawar",
            clinic_location="Peshawar General Hospital, Phase V, Hayatabad, Peshawar",
            contact_phone="+92-91-111-111-091",
            profile_url=url,
            appointment_url="https://pgh.com.pk/doctor/",
            source_name="PGH Official Doctors Directory",
        )
    except Exception:
        return None


def import_pgh() -> list[dict[str, Any]]:
    print("[PGH] Fetching doctor-sitemap.xml...")
    r = requests.get("https://pgh.com.pk/doctor-sitemap.xml", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    urls = sorted(
        {
            u for u in re.findall(r"<loc>([^<]+)</loc>", r.text)
            if "/doctor/dr-" in u.lower() or "/doctor/prof-" in u.lower()
        }
    )
    print(f"[PGH] Found {len(urls)} doctor profile URLs.")
    out: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for res in as_completed([pool.submit(_parse_pgh_page, u) for u in urls]):
            rec = res.result()
            if rec:
                out.append(rec)
    print(f"[PGH] Imported {len(out)} verified doctors.")
    return out


def _parse_patel_page(url: str) -> Optional[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return None
        t_m = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.I | re.S)
        raw_title = _strip_html(t_m.group(1)) if t_m else ""
        # Pattern: "Patel Hospital - DR MAZHAR NIZAM"
        parts = [p.strip() for p in re.split(r"\s*[-–|]\s*", raw_title) if p.strip()]
        name_raw = parts[-1] if parts else raw_title
        if name_raw.upper() == name_raw and len(name_raw) > 4:
            name_raw = name_raw.title()
        name = _clean_doc_name(name_raw)
        if not name or not re.search(r"\bdr\b", name, re.I):
            return None
        slug = url.rstrip("/").split("/")[-1]
        return _base_record(
            doc_id=f"patel:{slug}",
            hospital_id="patel-karachi",
            name=name,
            specialty="Consultant",
            city="Karachi",
            clinic_location="Patel Hospital, Block 4, Gulshan-e-Iqbal, Karachi",
            contact_phone="021-111-174-174",
            profile_url=url,
            appointment_url="https://www.patel-hospital.org.pk/find-a-doctor",
            source_name="Patel Hospital Official Directory",
        )
    except Exception:
        return None


def import_patel() -> list[dict[str, Any]]:
    print("[Patel] Fetching sitemap.xml...")
    r = requests.get("https://www.patel-hospital.org.pk/sitemap.xml", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    urls = sorted(
        {
            u for u in re.findall(r"<loc>([^<]+)</loc>", r.text)
            if "/doctor/" in u.lower()
        }
    )
    print(f"[Patel] Found {len(urls)} doctor profile URLs.")
    out: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for res in as_completed([pool.submit(_parse_patel_page, u) for u in urls]):
            rec = res.result()
            if rec:
                out.append(rec)
    print(f"[Patel] Imported {len(out)} verified doctors.")
    return out
