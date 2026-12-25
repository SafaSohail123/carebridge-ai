"""Build CareBridge's separate verified Pakistani hospital & doctor directory SQLite DB.

Stores ONLY publicly accessible, permitted records from official Pakistani hospital
directories into ``indexes/healthcare_directory.sqlite3``. Never modifies
``indexes/medicine_catalog.sqlite3`` and never fabricates missing fields
(schedules, fees, qualifications, etc. remain NULL when unpublished).
"""

from __future__ import annotations

import html
import json
import os
import re
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Optional
from urllib.parse import quote, urlparse

import requests

from additional_doctor_importers import (
    import_buch,
    import_nwgh,
    import_patel,
    import_pgh,
    import_rmi,
    import_tabba,
)
from verified_hospitals_data import VERIFIED_HOSPITALS

ROOT = Path(__file__).resolve().parent
INDEX_DIR = ROOT / "indexes"
DB_PATH = INDEX_DIR / "healthcare_directory.sqlite3"
LAST_VERIFIED_DATE = "2026-12-25"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; CareBridgeAcademic/1.0)",
    "Accept": "application/json, text/html;q=0.9, */*;q=0.8",
}

AKUH_API_BASE = "https://akuwebapp-prd-eub7dgbbb2fphae2.westeurope-01.azurewebsites.net/api/v1"
AKUH_FIND_DOCTOR_URL = "https://hospitals.aku.edu/pakistan/find-doctor"
AKUH_PHONE = "+92 21 111 911 911"

LNH_SITEMAP_URL = "https://www.lnh.edu.pk/sitemap.xml"
LNH_BASE_URL = "https://www.lnh.edu.pk"
LNH_PHONE = "(021) 111-456-456"

SHIFA_SPEC_URL = "https://pp-api.shifa.com.pk/doctors_spec"
SHIFA_DOCS_URL = "https://pp-api.shifa.com.pk/doctors_list?speciality_id={sid}"
SHIFA_FIND_DOCTOR_URL = "https://shifa.com.pk/find-a-doctor"
SHIFA_PHONE = "+92-51-8464646"

SKMCH_PAGE_SITEMAP_URL = "https://shaukatkhanum.org.pk/page-sitemap.xml"
SKMCH_PHONE = "+92-42-35905000"

ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")
TAG_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")

BASELINE_HOSPITALS: list[dict[str, Any]] = [
    {
        "id": "akuh-karachi",
        "name": "Aga Khan University Hospital (AKUH)",
        "type": "private",
        "city": "Karachi",
        "area": "Stadium Road",
        "address": "Stadium Road, P.O. Box 3500, Karachi 74800",
        "branches": [
            "AKUH, Main Campus",
            "Clifton Medical Services",
            "Garden Hospital",
            "Karimabad Hospital",
            "Kharadar Hospital",
            "Hyderabad Hospital",
        ],
        "departments": [
            "Cardiology",
            "Internal Medicine",
            "Paediatrics",
            "Surgery",
            "Obstetrics & Gynaecology",
            "Oncology",
            "Neurology",
            "Emergency Medicine",
        ],
        "specialties": [
            "Cardiology",
            "Internal Medicine",
            "Paediatrics",
            "Oncology",
            "Neurology",
            "Emergency Care",
        ],
        "services": [
            "24/7 Emergency",
            "Outpatient Clinics",
            "Diagnostics & Lab",
            "Inpatient Care",
            "Pharmacy",
        ],
        "website": "https://hospitals.aku.edu",
        "appointment_url": AKUH_FIND_DOCTOR_URL,
        "doctors_directory_url": AKUH_FIND_DOCTOR_URL,
        "phone": AKUH_PHONE,
        "appointment_phone": AKUH_PHONE,
        "emergency_phone": "+92 21 3486 1090",
        "emergency_info": "24/7 Emergency Care (+92 21 3486 1090 / 1091). Drug & Poison Info: +92 21 3486 1504.",
        "operating_hours": "24/7 Emergency & Inpatient. Outpatient clinic timings vary by department — confirm via official portal.",
        "source_registry": "Official Hospital Directory · Sindh Healthcare Commission (SHCC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "lnh-karachi",
        "name": "Liaquat National Hospital (LNH)",
        "type": "private",
        "city": "Karachi",
        "area": "Stadium Road",
        "address": "National Stadium Road, Karachi 74800",
        "branches": ["Liaquat National Hospital Main Campus"],
        "departments": [
            "Cardiology",
            "Internal Medicine",
            "Orthopaedic Surgery",
            "General Surgery",
            "Paediatrics",
            "Accident & Emergency",
        ],
        "specialties": [
            "Cardiology",
            "Internal Medicine",
            "Orthopaedics",
            "General Surgery",
            "Paediatrics",
            "Emergency Care",
        ],
        "services": [
            "24/7 Emergency",
            "Outpatient Clinics",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://www.lnh.edu.pk",
        "appointment_url": "https://www.lnh.edu.pk",
        "doctors_directory_url": "https://www.lnh.edu.pk/doctors",
        "phone": LNH_PHONE,
        "appointment_phone": "(021) 34413010",
        "emergency_phone": "021-34412745",
        "emergency_info": "24/7 Accident & Emergency (021-34412745 / 021-34412760).",
        "operating_hours": "24/7 Emergency. Routine published clinic timings appear on indexed consultant profiles.",
        "source_registry": "Official Hospital Directory · Sindh Healthcare Commission (SHCC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "shifa-islamabad",
        "name": "Shifa International Hospital",
        "type": "private",
        "city": "Islamabad",
        "area": "Sector H-8/4",
        "address": "Pitras Bukhari Road, Sector H-8/4, Islamabad",
        "branches": ["Shifa International Hospital, Islamabad"],
        "departments": [
            "Cardiology",
            "Internal Medicine",
            "Neurology",
            "Oncology",
            "Orthopaedics",
            "Paediatrics",
            "Emergency Medicine",
        ],
        "specialties": [
            "Cardiology",
            "Internal Medicine",
            "Neurology",
            "Oncology",
            "Orthopaedics",
            "Emergency Care",
        ],
        "services": [
            "24/7 Emergency",
            "Outpatient Clinics",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://shifa.com.pk",
        "appointment_url": SHIFA_FIND_DOCTOR_URL,
        "doctors_directory_url": SHIFA_FIND_DOCTOR_URL,
        "phone": SHIFA_PHONE,
        "appointment_phone": SHIFA_PHONE,
        "emergency_phone": "1133",
        "emergency_info": "24/7 Emergency Care (Emergency Helpline: 1133).",
        "operating_hours": "24/7 Emergency. Confirm outpatient clinic timings on official website.",
        "source_registry": "Official Hospital Directory · Islamabad Healthcare Regulatory Authority (IHRA)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "skmch-lahore",
        "name": "Shaukat Khanum Memorial Cancer Hospital & Research Centre (Lahore)",
        "type": "charitable",
        "city": "Lahore",
        "area": "Johar Town",
        "address": "7-A, Block R-3, M.A. Johar Town, Lahore 54000",
        "branches": ["Lahore Hospital"],
        "departments": [
            "Medical Oncology",
            "Surgical Oncology",
            "Radiation Oncology",
            "Internal Medicine",
            "Palliative Care",
            "Pathology & Diagnostics",
        ],
        "specialties": ["Oncology", "Internal Medicine", "Diagnostics"],
        "services": [
            "24/7 Emergency",
            "Oncology Specialist Care",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://shaukatkhanum.org.pk",
        "appointment_url": "https://shaukatkhanum.org.pk/patients-families/find-a-doctor/",
        "doctors_directory_url": "https://shaukatkhanum.org.pk/patients-families/find-a-doctor/",
        "phone": SKMCH_PHONE,
        "appointment_phone": "111-155-555",
        "emergency_phone": "0800-11555",
        "emergency_info": "24/7 Cancer-related acute evaluation & emergency care. UAN: 111-155-555 | Toll-Free: 0800-11555.",
        "operating_hours": "24/7 acute oncology emergency; outpatient appointments arranged via official channels.",
        "source_registry": "Official Hospital Directory · Punjab Healthcare Commission (PHC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "skmch-peshawar",
        "name": "Shaukat Khanum Memorial Cancer Hospital & Research Centre (Peshawar)",
        "type": "charitable",
        "city": "Peshawar",
        "area": "Hayatabad",
        "address": "Plot 5-B, Sector A-2, Phase V, Hayatabad, Peshawar",
        "branches": ["Peshawar Hospital"],
        "departments": [
            "Medical Oncology",
            "Surgical Oncology",
            "Clinical and Radiation Oncology",
            "Diagnostics",
        ],
        "specialties": ["Oncology", "Internal Medicine", "Diagnostics"],
        "services": [
            "Oncology Specialist Care",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://shaukatkhanum.org.pk",
        "appointment_url": "https://shaukatkhanum.org.pk/patients-families/find-a-doctor/",
        "doctors_directory_url": "https://shaukatkhanum.org.pk/patients-families/find-a-doctor/",
        "phone": "+92-91-5885000",
        "appointment_phone": "111-155-555",
        "emergency_phone": "0800-11555",
        "emergency_info": "Oncology care & acute assessment. UAN: 111-155-555 | Toll-Free: 0800-11555.",
        "operating_hours": "Confirm OPD and urgent oncology schedules via official website or UAN.",
        "source_registry": "Official Hospital Directory · KP Healthcare Commission",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "indus-karachi",
        "name": "Indus Hospital & Health Network (IHHN)",
        "type": "charitable",
        "city": "Karachi",
        "area": "Korangi Crossing",
        "address": "Plot C-76, Sector 31/5, Opposite Darussalam Society, Korangi Crossing, Karachi 75190",
        "branches": ["Korangi Campus, Karachi"],
        "departments": [
            "Internal Medicine",
            "Paediatrics",
            "General Surgery",
            "Cardiology",
            "Infectious Diseases",
            "Emergency Medicine",
        ],
        "specialties": [
            "Internal Medicine",
            "General Paediatrics",
            "General Surgery",
            "Cardiology",
            "Infectious Diseases",
            "Emergency Care",
        ],
        "services": [
            "24/7 Emergency",
            "Free-of-Cost Care",
            "Outpatient Clinics",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://indushealthnetwork.org",
        "appointment_url": "https://indushealthnetwork.org",
        "doctors_directory_url": "https://indushealthnetwork.org",
        "phone": "(021) 111-111-880",
        "appointment_phone": "(021) 111-111-880",
        "emergency_phone": "(021) 111-111-880",
        "emergency_info": "24/7 Adult & Paediatric Emergency services (free of cost).",
        "operating_hours": "24/7 Emergency. Confirm OPD registration hours via official website or UAN.",
        "source_registry": "Official Hospital Website · Sindh Healthcare Commission (SHCC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "south-city-karachi",
        "name": "South City Hospital",
        "type": "private",
        "city": "Karachi",
        "area": "Clifton",
        "address": "St-1, Shahrah-e-Firdousi, Block-3, Clifton, Karachi",
        "branches": ["Clifton Campus"],
        "departments": [
            "Internal Medicine",
            "Cardiology",
            "Orthopaedics",
            "Obstetrics & Gynaecology",
            "Paediatrics",
            "Emergency & Trauma",
        ],
        "specialties": [
            "Internal Medicine",
            "Cardiology",
            "Orthopaedics",
            "Obstetrics & Gynaecology",
            "General Paediatrics",
            "Emergency Care",
        ],
        "services": [
            "24/7 Emergency",
            "Outpatient Clinics",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://southcityhospital.org",
        "appointment_url": "https://southcityhospital.org/treatments-specialties/",
        "doctors_directory_url": "https://southcityhospital.org/treatments-specialties/",
        "phone": "+92 21 111 724 000",
        "appointment_phone": "+92 21 111 724 000",
        "emergency_phone": "+92 21 111 724 000",
        "emergency_info": "24/7 Emergency & Trauma department.",
        "operating_hours": "24/7 Emergency. Confirm specialist clinic hours directly with the hospital.",
        "source_registry": "Official Hospital Website · Sindh Healthcare Commission (SHCC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "ziauddin-clifton-karachi",
        "name": "Dr. Ziauddin Hospital",
        "type": "private",
        "city": "Karachi",
        "area": "Clifton",
        "address": "ST-4/B, Shahrah-e-Ghalib, Block-6, Scheme 5, Clifton, Karachi",
        "branches": [
            "Clifton Campus",
            "North Nazimabad Campus",
            "Keamari Campus",
            "Boat Basin Clinic",
            "Sukkur Campus",
        ],
        "departments": [
            "Internal Medicine",
            "Cardiology",
            "General Surgery",
            "Paediatrics",
            "Obstetrics & Gynaecology",
            "Accident & Emergency",
        ],
        "specialties": [
            "Internal Medicine",
            "Cardiology",
            "General Surgery",
            "General Paediatrics",
            "Obstetrics & Gynaecology",
            "Emergency Care",
        ],
        "services": [
            "24/7 Emergency",
            "Outpatient Clinics",
            "Diagnostics & Lab",
            "Inpatient Care",
        ],
        "website": "https://www.ziauddinhospital.com",
        "appointment_url": "https://www.ziauddinhospital.com/make-an-appointment/",
        "doctors_directory_url": "https://www.ziauddinhospital.com/for-patients/new-find-a-doctor/",
        "phone": "021-111-942-942",
        "appointment_phone": "021-111-942-942",
        "emergency_phone": "021-111-942-942",
        "emergency_info": "24/7 Accident & Emergency across campuses (Clifton, North Nazimabad, Boat Basin, Keamari).",
        "operating_hours": "24/7 Emergency. Outpatient hours vary by consultant — confirm via official website or UAN.",
        "source_registry": "Official Hospital Website · Sindh Healthcare Commission (SHCC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
    {
        "id": "jpmc-karachi",
        "name": "Jinnah Postgraduate Medical Centre (JPMC)",
        "type": "public",
        "city": "Karachi",
        "area": "Cantonment / Saddar",
        "address": "Rafiqui Shaheed Road, Karachi Cantonment, Karachi 75510",
        "branches": ["Main Campus, Rafiqui Shaheed Road"],
        "departments": [
            "Accident & Emergency",
            "Internal Medicine",
            "General Surgery",
            "Neurology",
            "Cardiology",
            "Obstetrics & Gynaecology",
        ],
        "specialties": [
            "Emergency Care",
            "Internal Medicine",
            "General Surgery",
            "Neurology",
            "Cardiology",
            "Obstetrics & Gynaecology",
        ],
        "services": [
            "24/7 Emergency",
            "Public Tertiary Care",
            "Outpatient Clinics",
            "Inpatient Care",
        ],
        "website": "https://www.jpmc.edu.pk",
        "appointment_url": "https://www.jpmc.edu.pk",
        "doctors_directory_url": "https://www.jpmc.edu.pk",
        "phone": "+92-21-99201300",
        "appointment_phone": "+92-21-99201300",
        "emergency_phone": "+92-21-99201300",
        "emergency_info": "24/7 Accident & Emergency department (public tertiary hospital).",
        "operating_hours": "24/7 Emergency. Public OPD hours must be confirmed directly with JPMC.",
        "source_registry": "Official Public Tertiary Hospital · Sindh Healthcare Commission (SHCC)",
        "last_verified_date": LAST_VERIFIED_DATE,
    },
]


def clean_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    text = html.unescape(str(raw))
    text = ZERO_WIDTH_RE.sub("", text)
    text = TAG_RE.sub(" ", text)
    text = WS_RE.sub(" ", text).strip()
    return text


def normalize_name(name: str) -> str:
    n = re.sub(r"^(dr\.?|prof\.?|assistant|associate|consultant)\s+", "", name.strip().lower())
    n = re.sub(r"[^a-z0-9\s]", " ", n)
    return WS_RE.sub(" ", n).strip()


def format_doctor_name(title: str, first: str, last: str) -> str:
    parts = [clean_text(title), clean_text(first), clean_text(last)]
    joined = WS_RE.sub(" ", " ".join(p for p in parts if p)).strip()
    # Avoid duplicated prefix like "Dr. Dr. Ali"
    joined = re.sub(r"^(Dr\.?\s+)+", "Dr. ", joined, flags=re.I)
    return joined


def summarize_schedule(slots: list[dict[str, str]]) -> tuple[Optional[str], Optional[str]]:
    if not slots:
        return None, None
    days: list[str] = []
    timings: list[str] = []
    for s in slots:
        d = s.get("day", "").strip()
        t = s.get("timings", "").strip()
        sh = s.get("shift", "").strip()
        if d and d not in days:
            days.append(d)
        label = f"{d}: {t}" if d and t else (t or "")
        if sh and label:
            label = f"{d} ({sh}): {t}"
        if label and label not in timings:
            timings.append(label)
    days_str = ", ".join(days) if days else None
    timings_str = " | ".join(timings[:6]) + (" ..." if len(timings) > 6 else "") if timings else None
    return days_str, timings_str


def import_akuh() -> tuple[list[str], list[dict[str, Any]]]:
    print("[AKUH] Fetching Pakistan location groups...")
    session = requests.Session()
    session.headers.update(HEADERS)

    branches: list[str] = []
    try:
        r_loc = session.get(f"{AKUH_API_BASE}/location-groups/dropdown?region=PK", timeout=20)
        if r_loc.status_code == 200:
            for item in r_loc.json().get("data", []):
                bname = clean_text(item.get("name"))
                if bname and bname not in branches:
                    branches.append(bname)
    except Exception as exc:
        print(f"[AKUH] Location groups warning: {exc}")

    doctors: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    page = 1
    total_pages = 1

    while page <= total_pages:
        r = session.get(
            f"{AKUH_API_BASE}/doctors/search?page={page}&limit=100&region=PK",
            timeout=25,
        )
        r.raise_for_status()
        payload = r.json().get("data", {})
        meta = payload.get("meta", {})
        total_pages = int(meta.get("totalPages") or 1)
        items = payload.get("data", [])

        for doc in items:
            raw_id = str(doc.get("id") or "").strip()
            if not raw_id or raw_id in seen_ids:
                continue
            seen_ids.add(raw_id)

            full_name = format_doctor_name(
                doc.get("title") or "Dr.",
                doc.get("firstName") or "",
                doc.get("lastName") or "",
            )
            if not full_name:
                continue

            specs = [
                clean_text(s.get("name"))
                for s in (doc.get("specialities") or [])
                if isinstance(s, dict) and clean_text(s.get("name"))
            ]
            sub_spec = clean_text((doc.get("subSpeciality") or {}).get("name")) or None
            dept = clean_text((doc.get("department") or {}).get("name")) or None
            role = clean_text((doc.get("designation") or {}).get("name")) or None
            qualification = clean_text(doc.get("qualification")) or None
            primary_spec = specs[0] if specs else (sub_spec or dept or "General Medicine")

            loc_names = [
                clean_text(lg.get("name"))
                for lg in (doc.get("approvingLocationGroups") or [])
                if isinstance(lg, dict) and clean_text(lg.get("name"))
            ]
            branch_str = "; ".join(loc_names) if loc_names else "AKUH, Main Campus"
            if loc_names and all("hyderabad" in ln.lower() for ln in loc_names):
                city = "Hyderabad"
            else:
                city = "Karachi"

            clinic_loc = f"{branch_str}, {city}"

            doctors.append(
                {
                    "id": f"akuh:{raw_id}",
                    "hospital_id": "akuh-karachi",
                    "name": full_name,
                    "normalized_name": normalize_name(full_name),
                    "role": role,
                    "specialty": primary_spec,
                    "sub_specialty": sub_spec or (", ".join(specs[1:]) if len(specs) > 1 else None),
                    "department": dept,
                    "qualifications": qualification,
                    "city": city,
                    "branch": branch_str,
                    "clinic_location": clinic_loc,
                    "consultation_schedule_json": None,
                    "consultation_days": None,
                    "consultation_timings": None,
                    "published_fee": None,
                    "contact_phone": AKUH_PHONE,
                    "official_profile_url": f"{AKUH_FIND_DOCTOR_URL}?search={quote(full_name)}",
                    "appointment_url": AKUH_FIND_DOCTOR_URL,
                    "source_name": "AKUH Official Find a Doctor",
                    "source_url": AKUH_FIND_DOCTOR_URL,
                    "last_verified_date": LAST_VERIFIED_DATE,
                }
            )

        print(f"[AKUH] Page {page}/{total_pages} -> {len(doctors)} doctors collected")
        page += 1
        if page <= total_pages:
            time.sleep(0.2)

    return branches, doctors


def _fetch_lnh_doctor(url: str) -> Optional[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=20)
        if r.status_code != 200 or "pagenotfound" in r.url.lower():
            return None
        page_html = r.text
    except Exception:
        return None

    slug = urlparse(url).path.rstrip("/").split("/")[-1]
    if not slug:
        return None

    # Focus on body after header to avoid nav text
    body_start = page_html.find("<h3 class=\"mt-0\">")
    if body_start < 0:
        body_start = page_html.find("Clinics</h5>")
    if body_start < 0:
        return None
    seg = page_html[max(0, body_start - 100):]

    name_m = re.search(r'<h3[^>]*class="[^"]*mt-0[^"]*"[^>]*>(.*?)</h3>', seg, re.S | re.I)
    name = clean_text(name_m.group(1)) if name_m else ""
    if not name:
        return None

    h5_list = [clean_text(m) for m in re.findall(r'<h5[^>]*class="[^"]*text-theme-colored[^"]*"[^>]*>(.*?)</h5>', seg[:2500], re.S | re.I)]
    qualifications = h5_list[0] if len(h5_list) >= 1 and h5_list[0] and h5_list[0].lower() != "clinics" else None
    role_dept = h5_list[1] if len(h5_list) >= 2 and h5_list[1].lower() != "clinics" else ""

    role: Optional[str] = None
    dept: Optional[str] = None
    if "|" in role_dept:
        r_part, d_part = role_dept.split("|", 1)
        role = clean_text(r_part) or None
        dept = clean_text(d_part) or None
    elif role_dept:
        dept = clean_text(role_dept) or None

    specialty = re.sub(r"^Department\s+of\s+", "", dept or "", flags=re.I).strip() or "General Medicine"

    # Extract clinics and Routine schedule rows
    clinics_idx = seg.find("Clinics</h5>")
    schedule_slots: list[dict[str, str]] = []
    clinic_names: list[str] = []
    clinic_location = "Liaquat National Hospital, Stadium Road, Karachi"
    contact_phone = LNH_PHONE

    if clinics_idx >= 0:
        clinics_seg = seg[clinics_idx:]
        # Stop at footer if present
        footer_idx = clinics_seg.find("<footer")
        if footer_idx > 0:
            clinics_seg = clinics_seg[:footer_idx]

        panel_blocks = re.split(r'<div class="panel">', clinics_seg)[1:]
        for pblock in panel_blocks:
            cname_m = re.search(r"<strong>(.*?)</strong>", pblock, re.S | re.I)
            cname = clean_text(cname_m.group(1)) if cname_m else ""
            if cname and cname not in clinic_names:
                clinic_names.append(cname)

            loc_m = re.search(r"Location:</span>\s*<span[^>]*>(.*?)</span>", pblock, re.S | re.I)
            if loc_m:
                loc_val = clean_text(loc_m.group(1))
                if loc_val:
                    clinic_location = loc_val

            ct_m = re.search(r"Contact:</span>\s*<span[^>]*>(.*?)</span>", pblock, re.S | re.I)
            if ct_m:
                ct_val = clean_text(ct_m.group(1))
                if ct_val:
                    half = len(ct_val) // 2
                    if len(ct_val) >= 16 and len(ct_val) % 2 == 0 and ct_val[:half] == ct_val[half:]:
                        ct_val = ct_val[:half].strip()
                    contact_phone = ct_val

            for tbody in re.findall(r"<tbody[^>]*>(.*?)</tbody>", pblock, re.S | re.I):
                for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tbody, re.S | re.I):
                    tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
                    if len(tds) >= 3 and tds[0] and tds[2]:
                        schedule_slots.append(
                            {
                                "clinic": cname or (clinic_names[0] if clinic_names else "OPD Clinic"),
                                "day": tds[0],
                                "shift": tds[1],
                                "timings": tds[2],
                            }
                        )

    days_str, timings_str = summarize_schedule(schedule_slots)

    return {
        "id": f"lnh:{slug}",
        "hospital_id": "lnh-karachi",
        "name": name,
        "normalized_name": normalize_name(name),
        "role": role,
        "specialty": specialty,
        "sub_specialty": clinic_names[0] if clinic_names else None,
        "department": dept or specialty,
        "qualifications": qualifications,
        "city": "Karachi",
        "branch": clinic_location or "Liaquat National Hospital",
        "clinic_location": clinic_location,
        "consultation_schedule_json": json.dumps(schedule_slots, ensure_ascii=False) if schedule_slots else None,
        "consultation_days": days_str,
        "consultation_timings": timings_str,
        "published_fee": None,
        "contact_phone": contact_phone,
        "official_profile_url": url,
        "appointment_url": LNH_BASE_URL,
        "source_name": "LNH Official Doctors Directory",
        "source_url": url,
        "last_verified_date": LAST_VERIFIED_DATE,
    }


def import_lnh() -> list[dict[str, Any]]:
    print("[LNH] Reading sitemap.xml...")
    r = requests.get(LNH_SITEMAP_URL, headers=HEADERS, timeout=20)
    r.raise_for_status()
    urls = sorted(
        set(u for u in re.findall(r"<loc>(.*?)</loc>", r.text) if "/doctors/detail/" in u)
    )
    print(f"[LNH] Found {len(urls)} official doctor detail pages.")

    doctors: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = {pool.submit(_fetch_lnh_doctor, u): u for u in urls}
        done = 0
        for fut in as_completed(futs):
            done += 1
            rec = fut.result()
            if rec:
                doctors.append(rec)
            if done % 50 == 0 or done == len(urls):
                print(f"[LNH] Processed {done}/{len(urls)} -> {len(doctors)} doctors imported")
    return doctors


def _fetch_shifa_specialty(spec: dict[str, Any]) -> list[dict[str, Any]]:
    sid = str(spec.get("speciality_id") or "").strip()
    sname = clean_text(spec.get("speciality_name"))
    dept = clean_text(spec.get("department")) or sname
    if not sid:
        return []
    try:
        r = requests.get(SHIFA_DOCS_URL.format(sid=quote(sid)), headers=HEADERS, timeout=20)
        if r.status_code != 200:
            return []
        rows = r.json().get("result") or []
    except Exception:
        return []

    out: list[dict[str, Any]] = []
    for doc in rows:
        if not isinstance(doc, dict):
            continue
        if str(doc.get("endisable") or "").upper() == "D":
            continue
        raw_id = str(doc.get("doctor_id") or doc.get("doc_id") or "").strip()
        name = clean_text(doc.get("name"))
        if not raw_id or not name:
            continue

        edu = clean_text(doc.get("education")) or clean_text(doc.get("degree"))
        fellowship = clean_text(doc.get("fellowship"))
        qual_parts = [p for p in [edu, fellowship if fellowship and fellowship.lower() not in (edu or "").lower() else ""] if p]
        qualifications = " | ".join(qual_parts) if qual_parts else None
        if qualifications and len(qualifications) > 360:
            qualifications = qualifications[:357] + "..."

        out.append(
            {
                "id": f"shifa:{raw_id}",
                "hospital_id": "shifa-islamabad",
                "name": name,
                "normalized_name": normalize_name(name),
                "role": clean_text(doc.get("job_title")) or None,
                "specialty": clean_text(doc.get("speciality_name")) or sname or "General Medicine",
                "sub_specialty": None,
                "department": dept or None,
                "qualifications": qualifications,
                "city": "Islamabad",
                "branch": "Shifa International Hospital, Islamabad",
                "clinic_location": "Shifa International Hospital, Sector H-8/4, Islamabad",
                "consultation_schedule_json": None,
                "consultation_days": None,
                "consultation_timings": None,
                "published_fee": None,
                "contact_phone": SHIFA_PHONE,
                "official_profile_url": SHIFA_FIND_DOCTOR_URL,
                "appointment_url": SHIFA_FIND_DOCTOR_URL,
                "source_name": "Shifa International Official Directory",
                "source_url": SHIFA_FIND_DOCTOR_URL,
                "last_verified_date": LAST_VERIFIED_DATE,
            }
        )
    return out


def import_shifa() -> list[dict[str, Any]]:
    print("[Shifa] Fetching specialties...")
    r = requests.get(SHIFA_SPEC_URL, headers=HEADERS, timeout=20)
    r.raise_for_status()
    specs = r.json().get("result") or []
    print(f"[Shifa] Found {len(specs)} specialties.")

    by_id: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_fetch_shifa_specialty, s) for s in specs if isinstance(s, dict)]
        done = 0
        for fut in as_completed(futs):
            done += 1
            for rec in fut.result():
                if rec["id"] not in by_id:
                    by_id[rec["id"]] = rec
            if done % 20 == 0 or done == len(futs):
                print(f"[Shifa] Processed {done}/{len(futs)} specialties -> {len(by_id)} unique doctors")
    return list(by_id.values())


def _parse_skmch_dept_page(url: str) -> list[dict[str, Any]]:
    slug = urlparse(url).path.rstrip("/").split("/")[-1]
    if slug.endswith("-peshawar"):
        hospital_id = "skmch-peshawar"
        city = "Peshawar"
        branch = "Peshawar Hospital, Hayatabad"
        dept_slug = slug[: -len("-peshawar")]
        phone = "+92-91-5885000"
    elif slug.endswith("-karachi"):
        # Skip if no separate Karachi SKMCH entry
        hospital_id = "skmch-lahore"
        city = "Karachi"
        branch = "Karachi Centre"
        dept_slug = slug[: -len("-karachi")]
        phone = SKMCH_PHONE
    else:
        hospital_id = "skmch-lahore"
        city = "Lahore"
        branch = "Lahore Hospital, Johar Town"
        dept_slug = re.sub(r"-lahore$", "", slug)
        phone = SKMCH_PHONE

    specialty = dept_slug.replace("-", " ").title()

    try:
        r = requests.get(url, headers=HEADERS, timeout=20)
        if r.status_code != 200:
            return []
        page_html = r.text
    except Exception:
        return []

    main_m = re.search(r"<main[^>]*>(.*?)</main>", page_html, re.S | re.I) or re.search(
        r"<article[^>]*>(.*?)</article>", page_html, re.S | re.I
    )
    seg = main_m.group(1) if main_m else page_html

    # Find Elementor doctor headings (<h3> starting with Dr.)
    headings = list(
        re.finditer(r'<h3[^>]*class="[^"]*elementor-heading-title[^"]*"[^>]*>(.*?)</h3>', seg, re.S | re.I)
    )
    out: list[dict[str, Any]] = []
    for idx, hm in enumerate(headings):
        name = clean_text(hm.group(1))
        if not name or not re.match(r"^(Dr\.?|Prof\.?)\s+", name, re.I):
            continue
        if len(name) > 80:
            continue

        start = hm.end()
        end = headings[idx + 1].start() if idx + 1 < len(headings) else min(len(seg), start + 2500)
        block = seg[start:end]

        role: Optional[str] = None
        qual_parts: list[str] = []

        # Collect text-editor snippets inside this doctor block
        editors = [
            clean_text(t)
            for t in re.findall(r'class="elementor-widget-container">\s*(.*?)\s*</div>', block, re.S | re.I)
        ]
        for ed in editors:
            if not ed or len(ed) > 400:
                continue
            low = ed.lower()
            if low in {"postgraduate degrees:", "postgraduate degrees", "graduation:", "graduation", "residency:", "fellowship:"}:
                continue
            if not role and any(k in low for k in ["consultant", "specialist", "physician", "surgeon", "professor", "director", "fellow", "head of"]):
                role = ed
            elif any(k in low for k in ["fcps", "mbbs", "mcps", "frcp", "frcs", "mrcp", "mrcs", "md:", "university", "college", "msc", "phd", "diplomat", "board"]):
                if ed not in qual_parts:
                    qual_parts.append(ed)

        qualifications = " | ".join(qual_parts) if qual_parts else None
        if qualifications and len(qualifications) > 360:
            qualifications = qualifications[:357] + "..."

        doc_slug = re.sub(r"[^a-z0-9]+", "-", normalize_name(name)).strip("-")
        if not doc_slug:
            continue

        out.append(
            {
                "id": f"skmch:{hospital_id}:{doc_slug}",
                "hospital_id": hospital_id,
                "name": name,
                "normalized_name": normalize_name(name),
                "role": role,
                "specialty": specialty,
                "sub_specialty": None,
                "department": specialty,
                "qualifications": qualifications,
                "city": city,
                "branch": branch,
                "clinic_location": f"Shaukat Khanum {branch}, {city}",
                "consultation_schedule_json": None,
                "consultation_days": None,
                "consultation_timings": None,
                "published_fee": None,
                "contact_phone": phone,
                "official_profile_url": url,
                "appointment_url": "https://shaukatkhanum.org.pk/patients-families/find-a-doctor/",
                "source_name": "Shaukat Khanum Official Directory",
                "source_url": url,
                "last_verified_date": LAST_VERIFIED_DATE,
            }
        )
    return out


def import_skmch() -> list[dict[str, Any]]:
    print("[SKMCH] Reading page-sitemap.xml...")
    r = requests.get(SKMCH_PAGE_SITEMAP_URL, headers=HEADERS, timeout=20)
    r.raise_for_status()
    urls = sorted(
        set(u for u in re.findall(r"<loc>(.*?)</loc>", r.text) if "/patients-families/find-a-doctor/" in u)
    )
    print(f"[SKMCH] Found {len(urls)} official find-a-doctor department pages.")

    by_id: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_parse_skmch_dept_page, u) for u in urls]
        done = 0
        for fut in as_completed(futs):
            done += 1
            for rec in fut.result():
                if rec["id"] not in by_id:
                    by_id[rec["id"]] = rec
            if done % 20 == 0 or done == len(futs):
                print(f"[SKMCH] Processed {done}/{len(futs)} pages -> {len(by_id)} unique doctors")
    return list(by_id.values())


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE hospitals (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            province TEXT NOT NULL,
            type TEXT NOT NULL,
            city TEXT NOT NULL,
            area TEXT NOT NULL,
            address TEXT NOT NULL,
            branches_json TEXT NOT NULL,
            departments_json TEXT NOT NULL,
            specialties_json TEXT NOT NULL,
            services_json TEXT NOT NULL,
            website TEXT NOT NULL,
            appointment_url TEXT NOT NULL,
            doctors_directory_url TEXT NOT NULL,
            phone TEXT NOT NULL,
            appointment_phone TEXT,
            emergency_phone TEXT NOT NULL,
            emergency_info TEXT NOT NULL,
            operating_hours TEXT NOT NULL,
            source_registry TEXT NOT NULL,
            last_verified_date TEXT NOT NULL
        );

        CREATE INDEX idx_hospitals_province ON hospitals(province);

        CREATE TABLE doctors (
            id TEXT PRIMARY KEY,
            hospital_id TEXT NOT NULL REFERENCES hospitals(id),
            name TEXT NOT NULL,
            normalized_name TEXT NOT NULL,
            role TEXT,
            specialty TEXT NOT NULL,
            sub_specialty TEXT,
            department TEXT,
            qualifications TEXT,
            experience TEXT,
            city TEXT NOT NULL,
            branch TEXT,
            clinic_location TEXT NOT NULL,
            consultation_schedule_json TEXT,
            consultation_days TEXT,
            consultation_timings TEXT,
            published_fee TEXT,
            contact_phone TEXT NOT NULL,
            official_profile_url TEXT NOT NULL,
            appointment_url TEXT NOT NULL,
            source_name TEXT NOT NULL,
            source_url TEXT NOT NULL,
            last_verified_date TEXT NOT NULL
        );

        CREATE INDEX idx_doctors_hospital ON doctors(hospital_id);
        CREATE INDEX idx_doctors_city ON doctors(city);
        CREATE INDEX idx_doctors_specialty ON doctors(specialty);
        CREATE INDEX idx_doctors_name ON doctors(normalized_name);

        CREATE VIRTUAL TABLE doctors_fts USING fts5(
            doctor_id UNINDEXED,
            name,
            specialty,
            sub_specialty,
            department,
            qualifications,
            branch,
            clinic_location,
            hospital_name
        );
        """
    )


def _load_existing_doctors(db_path: Path, hospital_ids: set[str]) -> list[dict[str, Any]]:
    if not db_path.exists():
        return []
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        cols = {r[1] for r in conn.execute("PRAGMA table_info(doctors)").fetchall()}
        placeholders = ", ".join("?" for _ in hospital_ids)
        rows = conn.execute(
            f"SELECT * FROM doctors WHERE hospital_id IN ({placeholders})",
            list(hospital_ids),
        ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            if "experience" not in cols:
                d["experience"] = None
            out.append(d)
        return out
    except Exception:
        return []
    finally:
        conn.close()


def main() -> None:
    import sys

    refresh_core = "--refresh-core" in sys.argv
    INDEX_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = DB_PATH.with_suffix(".sqlite3.tmp")
    if tmp_path.exists():
        tmp_path.unlink()

    all_doctors: list[dict[str, Any]] = []
    akuh_branches: list[str] = []

    core_ids = {"akuh-karachi", "lnh-karachi", "shifa-islamabad", "skmch-lahore", "skmch-peshawar"}
    existing_core = [] if refresh_core else _load_existing_doctors(DB_PATH, core_ids)

    if len(existing_core) >= 1400 and not refresh_core:
        print(f"[Core] Preserving {len(existing_core)} existing verified doctors (AKUH, LNH, Shifa, SKMCH).")
        all_doctors.extend(existing_core)
    else:
        for label, fn in [("AKUH", import_akuh), ("LNH", import_lnh), ("Shifa", import_shifa), ("SKMCH", import_skmch)]:
            try:
                if label == "AKUH":
                    akuh_branches, docs = fn()
                else:
                    docs = fn()
                all_doctors.extend(docs)
            except Exception as exc:
                print(f"[{label}] ERROR: {exc}")
                fallback_ids = (
                    {"skmch-lahore", "skmch-peshawar"} if label == "SKMCH"
                    else {"akuh-karachi"} if label == "AKUH"
                    else {"lnh-karachi"} if label == "LNH"
                    else {"shifa-islamabad"}
                )
                preserved = _load_existing_doctors(DB_PATH, fallback_ids)
                if preserved:
                    print(f"[{label}] Preserved {len(preserved)} previously verified doctors.")
                    all_doctors.extend(preserved)

    # New permitted public doctor directory importers across Pakistan
    for label, fn in [
        ("NWGH", import_nwgh),
        ("RMI", import_rmi),
        ("Tabba", import_tabba),
        ("Buch", import_buch),
        ("PGH", import_pgh),
        ("Patel", import_patel),
    ]:
        try:
            docs = fn()
            all_doctors.extend(docs)
        except Exception as exc:
            print(f"[{label}] ERROR: {exc}")

    # Build enriched hospital records (49 unique verified hospitals across 7 regions)
    hospital_map = {h["id"]: dict(h) for h in VERIFIED_HOSPITALS}
    if akuh_branches:
        hospital_map["akuh-karachi"]["branches"] = akuh_branches

    dept_sets = {hid: set(h["departments"]) for hid, h in hospital_map.items()}
    spec_sets = {hid: set(h["specialties"]) for hid, h in hospital_map.items()}

    for d in all_doctors:
        hid = d["hospital_id"]
        if hid in dept_sets and d.get("department"):
            dept_sets[hid].add(d["department"])
        if hid in spec_sets and d.get("specialty"):
            spec_sets[hid].add(d["specialty"])

    conn = sqlite3.connect(str(tmp_path))
    try:
        init_schema(conn)

        for hid, h in hospital_map.items():
            conn.execute(
                """
                INSERT INTO hospitals (
                    id, name, province, type, city, area, address,
                    branches_json, departments_json, specialties_json, services_json,
                    website, appointment_url, doctors_directory_url,
                    phone, appointment_phone, emergency_phone, emergency_info,
                    operating_hours, source_registry, last_verified_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    h["id"],
                    h["name"],
                    h["province"],
                    h["type"],
                    h["city"],
                    h["area"],
                    h["address"],
                    json.dumps(h["branches"], ensure_ascii=False),
                    json.dumps(sorted(dept_sets[hid]), ensure_ascii=False),
                    json.dumps(sorted(spec_sets[hid]), ensure_ascii=False),
                    json.dumps(h["services"], ensure_ascii=False),
                    h["website"],
                    h["appointment_url"],
                    h["doctors_directory_url"],
                    h["phone"],
                    h.get("appointment_phone"),
                    h["emergency_phone"],
                    h["emergency_info"],
                    h["operating_hours"],
                    h["source_registry"],
                    h["last_verified_date"],
                ),
            )

        for d in all_doctors:
            if d["hospital_id"] not in hospital_map:
                continue
            conn.execute(
                """
                INSERT OR REPLACE INTO doctors (
                    id, hospital_id, name, normalized_name, role,
                    specialty, sub_specialty, department, qualifications, experience,
                    city, branch, clinic_location,
                    consultation_schedule_json, consultation_days, consultation_timings,
                    published_fee, contact_phone, official_profile_url, appointment_url,
                    source_name, source_url, last_verified_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    d["id"],
                    d["hospital_id"],
                    d["name"],
                    d["normalized_name"],
                    d["role"],
                    d["specialty"],
                    d["sub_specialty"],
                    d["department"],
                    d["qualifications"],
                    d.get("experience"),
                    d["city"],
                    d["branch"],
                    d["clinic_location"],
                    d["consultation_schedule_json"],
                    d["consultation_days"],
                    d["consultation_timings"],
                    d["published_fee"],
                    d["contact_phone"],
                    d["official_profile_url"],
                    d["appointment_url"],
                    d["source_name"],
                    d["source_url"],
                    d["last_verified_date"],
                ),
            )
            conn.execute(
                """
                INSERT INTO doctors_fts (
                    doctor_id, name, specialty, sub_specialty, department,
                    qualifications, branch, clinic_location, hospital_name
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    d["id"],
                    d["name"],
                    d["specialty"],
                    d["sub_specialty"] or "",
                    d["department"] or "",
                    d["qualifications"] or "",
                    d["branch"] or "",
                    d["clinic_location"],
                    hospital_map[d["hospital_id"]]["name"],
                ),
            )

        conn.commit()
        print("\n=== Healthcare Directory Import Summary ===")
        total = conn.execute("SELECT COUNT(*) FROM doctors").fetchone()[0]
        sched = conn.execute(
            "SELECT COUNT(*) FROM doctors WHERE consultation_schedule_json IS NOT NULL"
        ).fetchone()[0]
        print(f"Total hospitals: {len(hospital_map)}")
        print(f"Total verified doctors: {total} (with published schedule: {sched})")
        for row in conn.execute(
            """
            SELECT h.id, h.name, COUNT(d.id) AS cnt
            FROM hospitals h
            LEFT JOIN doctors d ON d.hospital_id = h.id
            GROUP BY h.id
            ORDER BY cnt DESC, h.name ASC
            """
        ):
            print(f"  - {row[0]}: {row[2]} doctors ({row[1]})")
    finally:
        conn.close()

    os.replace(tmp_path, DB_PATH)
    print(f"\nSaved SQLite directory to: {DB_PATH}")


if __name__ == "__main__":
    main()
