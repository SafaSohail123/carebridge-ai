"""Batch 1 importer — Priority Sindh & Karachi hospitals.

Hospitals covered:
1. nmc-karachi             (National Medical Centre — full DoctorTiming schedule table)
2. mmi-karachi             (Memon Medical Institute — /find-a-doctor/ with schedules & fees)
3. ziauddin-clifton-karachi (Dr. Ziauddin Hospital — public API with campuses & schedules)
4. south-city-karachi      (South City Hospital — official consultant pages from sitemap)
5. nicvd-karachi           (NICVD — /Faculty + /opd-schedule table)
6. dow-ojha-karachi        (Dow University Hospital Ojha — clinical hospital faculty only)
"""

from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Optional

import requests
import urllib3

from enrich_missing_doctors import (
    clean_text,
    is_demo_or_invalid_name,
    make_doc,
    normalize_name,
    print_db_summary,
    record_audit_entry,
    update_hospital_urls,
    upsert_hospital_doctors,
)

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; CareBridgeAcademic/1.0)",
    "Accept": "application/json, text/html, application/xml;q=0.9, */*;q=0.8",
}

ZIAUDDIN_BRANCH_MAP = {
    "zcrs": "Boat Basin Clinic",
    "kemari": "Keamari Campus",
    "nazimabad": "North Nazimabad Campus",
    "sukkar": "Sukkur Campus",
    "slt clifton": "SLT Clifton",
    "psychology clifton": "Psychology Clifton",
    "clifton": "Clifton Campus",
}


def _slugify(val: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", val.strip().lower()).strip("-")[:60]


def _format_nmc_name(raw: str) -> str:
    txt = clean_text(raw)
    # NMC lists names as "ABDUL NAVEED KHAN, DR."
    if "," in txt:
        parts = [p.strip() for p in txt.split(",", 1)]
        if parts[1].lower().startswith("dr") or "prof" in parts[1].lower():
            prefix = "Prof. Dr." if "prof" in parts[1].lower() else "Dr."
            rest = parts[0].title()
            return f"{prefix} {rest}"
    return txt.title() if txt.isupper() else txt


def import_nmc() -> list[dict[str, Any]]:
    url = "http://portal.nmc.net.pk/labportal/DoctorTiming/Index"
    print("[NMC] Fetching official DoctorTiming table...")
    r = requests.get(url, headers=HEADERS, timeout=25, verify=False)
    r.raise_for_status()
    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S | re.I)

    docs: list[dict[str, Any]] = []
    # Pair detail modal rows (contain "Degree:") with primary table rows
    i = 0
    while i < len(rows):
        row_html = rows[i]
        row_txt = clean_text(row_html)
        if not row_txt or ("doctor name" in row_txt.lower() and "specialization" in row_txt.lower()):
            i += 1
            continue
        if "Degree:" in row_txt:
            # Parse rich detail block
            name_m = re.search(r"([A-Z][A-Z.\-'\s]+,\s*(?:PROF\.?\s*)?DR\.?)", row_txt)
            deg_m = re.search(r"Degree:\s*(.*?)\s*Specialization:", row_txt, re.I)
            spec_m = re.search(r"Specialization:\s*(.*?)\s*Available Days:", row_txt, re.I)
            days_m = re.search(r"Available Days:\s*(.*?)\s*Timings:", row_txt, re.I)
            time_m = re.search(r"Timings:\s*(.*?)\s*(?:Enter Your WhatsApp|$)", row_txt, re.I)
            if name_m:
                name = _format_nmc_name(name_m.group(1))
                quals = clean_text(deg_m.group(1)) if deg_m else None
                spec = clean_text(spec_m.group(1)).title() if spec_m else "Consultant"
                days = clean_text(days_m.group(1)) if days_m else ""
                timings = clean_text(time_m.group(1)) if time_m else ""
                slots = [{"clinic": "NMC OPD", "day": days, "shift": "", "timings": timings}] if (days or timings) else []
                docs.append(
                    make_doc(
                        doc_id=f"nmc:{_slugify(name)}",
                        hospital_id="nmc-karachi",
                        name=name,
                        specialty=spec,
                        qualifications=quals or None,
                        city="Karachi",
                        branch="National Medical Centre (DHA Phase I)",
                        clinic_location="National Medical Centre, Main Korangi Road, DHA Phase I, Karachi",
                        schedule_slots=slots,
                        contact_phone="+92-21-35380000",
                        official_profile_url=url,
                        appointment_url="https://nmc.net.pk/opd-services/",
                        source_name="NMC Official Doctor Timings Portal",
                        source_url=url,
                    )
                )
            i += 1
            continue

        # Fallback: standard 4-column table row
        tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", row_html, re.S | re.I)]
        tds = [t for t in tds if t]
        if len(tds) >= 4 and ("dr." in tds[0].lower() or "dr " in tds[0].lower()):
            name = _format_nmc_name(tds[0])
            spec = tds[1].title()
            days, timings = tds[2], tds[3]
            slots = [{"clinic": "NMC OPD", "day": days, "shift": "", "timings": timings}] if (days or timings) else []
            docs.append(
                make_doc(
                    doc_id=f"nmc:{_slugify(name)}",
                    hospital_id="nmc-karachi",
                    name=name,
                    specialty=spec,
                    city="Karachi",
                    branch="National Medical Centre (DHA Phase I)",
                    clinic_location="National Medical Centre, Main Korangi Road, DHA Phase I, Karachi",
                    schedule_slots=slots,
                    contact_phone="+92-21-35380000",
                    official_profile_url=url,
                    appointment_url="https://nmc.net.pk/opd-services/",
                    source_name="NMC Official Doctor Timings Portal",
                    source_url=url,
                )
            )
        i += 1

    print(f"[NMC] Parsed {len(docs)} raw rows.")
    return docs


def import_mmi() -> list[dict[str, Any]]:
    url = "https://mmi.edu.pk/find-a-doctor/"
    print("[MMI] Fetching official /find-a-doctor/ directory...")
    r = requests.get(url, headers=HEADERS, timeout=25, verify=False)
    r.raise_for_status()
    page = r.text

    # Also build slug -> profile URL map from WP REST API (all 110 entries)
    wp_map: dict[str, str] = {}
    for pg in range(1, 4):
        try:
            rw = requests.get(
                f"https://mmi.edu.pk/wp-json/wp/v2/member?per_page=100&page={pg}",
                headers=HEADERS,
                timeout=15,
                verify=False,
            )
            if rw.status_code != 200:
                break
            arr = rw.json()
            if not isinstance(arr, list) or not arr:
                break
            for item in arr:
                t = clean_text((item.get("title") or {}).get("rendered", ""))
                lnk = str(item.get("link") or "").strip()
                if t and lnk:
                    wp_map[normalize_name(t)] = lnk
            if pg >= int(rw.headers.get("X-WP-TotalPages", "1") or 1):
                break
        except Exception:
            break

    # Split cards on book-appointment?d_id= anchor blocks
    blocks = re.split(r'(?=<a[^>]+href="https://mmi\.edu\.pk/book-appointment\?d_id=)', page)
    docs: list[dict[str, Any]] = []
    for blk in blocks[1:]:
        appt_m = re.search(r'href="(https://mmi\.edu\.pk/book-appointment\?d_id=(\d+))"', blk)
        if not appt_m:
            continue
        appt_url, d_id = appt_m.group(1), appt_m.group(2)
        name_m = re.search(r"<h5[^>]*>(.*?)</h5>", blk, re.S | re.I)
        name = clean_text(name_m.group(1)) if name_m else ""
        if not name or is_demo_or_invalid_name(name):
            continue

        spec_m = re.search(r'class="[^"]*doc-specialty-name[^"]*"[^>]*>(.*?)</div>', blk, re.S | re.I)
        spec_raw = clean_text(spec_m.group(1)) if spec_m else "Consultant"
        spec_parts = [p.strip() for p in spec_raw.split(",") if p.strip()]
        specialty = spec_parts[-1] if spec_parts else "Consultant"
        dept = spec_parts[0] if len(spec_parts) > 1 else specialty

        deg_m = re.search(r'class="[^"]*degree[^"]*"[^>]*>(.*?)</div>\s*</div>', blk, re.S | re.I)
        quals = clean_text(deg_m.group(1)) if deg_m else None

        fee = None
        fee_m = re.search(r'>Fees</div>\s*<div[^>]*>\s*Rs\.?\s*([0-9][0-9,]{2,6})\s*</div>', blk, re.S | re.I)
        if fee_m:
            fee = f"PKR {fee_m.group(1)}"

        # Timings columns
        slots: list[dict[str, str]] = []
        for tcol in re.findall(r"class=['\"]timings-col[^'\"]*['\"][^>]*>(.*?)</div>\s*</div>\s*</div>", blk, re.S | re.I):
            tm = re.search(r"<div>\s*<div>(.*?)</div>\s*<div[^>]*class=['\"]f12['\"][^>]*>(.*?)</div>", tcol, re.S | re.I)
            if tm:
                t_str = clean_text(tm.group(1))
                d_str = clean_text(tm.group(2)).strip("() ")
                if t_str or d_str:
                    slots.append({"clinic": "MMI Hospital OPD", "day": d_str, "shift": "", "timings": t_str})

        profile_url = wp_map.get(normalize_name(name), appt_url)
        docs.append(
            make_doc(
                doc_id=f"mmi:{d_id}",
                hospital_id="mmi-karachi",
                name=name,
                specialty=specialty,
                department=dept,
                qualifications=quals,
                published_fee=fee,
                city="Karachi",
                branch="Memon Medical Institute Hospital (Safoora Chowrangi)",
                clinic_location="Hyder Buksh Gabol Road, KDA Scheme 33, Safoora Chowrangi, Karachi",
                schedule_slots=slots,
                contact_phone="021-111-664-664",
                official_profile_url=profile_url,
                appointment_url=appt_url,
                source_name="MMI Official Find a Doctor Directory",
                source_url=url,
            )
        )

    print(f"[MMI] Parsed {len(docs)} doctors.")
    return docs


def import_ziauddin() -> list[dict[str, Any]]:
    print("[Ziauddin] Fetching public doctors JSON API...")
    r = requests.post(
        "https://www.ziauddinhospital.com/proxy-doctor-api.php",
        data={
            "api_url": "https://screen.ziauddinhospital.com/newzh/frontend/web/index.php?r=apinew/apinew/doctorsinfo",
            "showotherinfo": 1,
        },
        headers=HEADERS,
        timeout=25,
        verify=False,
    )
    r.raise_for_status()
    j = r.json()
    raw_docs = j.get("docs") or {}
    items = raw_docs if isinstance(raw_docs, list) else list(raw_docs.values())

    docs: list[dict[str, Any]] = []
    for entry in items:
        info = entry.get("info") if isinstance(entry, dict) else None
        if not isinstance(info, dict):
            continue
        name = clean_text(info.get("doctor_name"))
        if not name or is_demo_or_invalid_name(name):
            continue

        spec = clean_text(info.get("speciality_english")) or "Consultant"
        edu = clean_text(info.get("education")) or None
        is_hod = info.get("is_hod") in (1, "1", True, "true")
        role = "Head of Department" if is_hod else "Consultant"

        loc_dict = info.get("location") if isinstance(info.get("location"), dict) else {}
        branches: list[str] = []
        slots: list[dict[str, str]] = []
        cities: list[str] = []
        for loc_val in loc_dict.values():
            if not isinstance(loc_val, dict):
                continue
            raw_loc = clean_text(loc_val.get("location_name")).lower()
            pretty_branch = ZIAUDDIN_BRANCH_MAP.get(raw_loc, raw_loc.title() if raw_loc else "Clifton Campus")
            if pretty_branch not in branches:
                branches.append(pretty_branch)
            cities.append("Sukkur" if "sukkur" in pretty_branch.lower() else "Karachi")
            for sc in loc_val.get("schedule") or []:
                if not isinstance(sc, dict):
                    continue
                d_txt = clean_text(sc.get("day"))
                t_from = clean_text(sc.get("from"))
                t_to = clean_text(sc.get("to"))
                t_txt = f"{t_from} - {t_to}" if (t_from and t_to) else (t_from or t_to)
                if d_txt or t_txt:
                    slots.append({"clinic": pretty_branch, "day": d_txt, "shift": "", "timings": t_txt})

        branch_str = "; ".join(branches) if branches else "Clifton Campus"
        city = "Sukkur" if (cities and all(c == "Sukkur" for c in cities)) else "Karachi"
        clinic_loc = f"Dr. Ziauddin Hospital ({branch_str}), {city}"

        docs.append(
            make_doc(
                doc_id=f"ziauddin:{_slugify(name)}",
                hospital_id="ziauddin-clifton-karachi",
                name=name,
                role=role,
                specialty=spec,
                qualifications=edu,
                city=city,
                branch=branch_str,
                clinic_location=clinic_loc,
                schedule_slots=slots,
                contact_phone="021-111-942-942",
                official_profile_url="https://www.ziauddinhospital.com/for-patients/new-find-a-doctor/",
                appointment_url="https://www.ziauddinhospital.com/make-an-appointment/",
                source_name="Dr. Ziauddin Hospital Official Find a Doctor API",
                source_url="https://www.ziauddinhospital.com/for-patients/new-find-a-doctor/",
            )
        )

    print(f"[Ziauddin] Parsed {len(docs)} doctors across campuses.")
    return docs


def _parse_southcity_page(url: str) -> Optional[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return None
        title_m = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.S | re.I)
        raw_title = clean_text(title_m.group(1)) if title_m else ""
        name = raw_title.split("|")[0].split("–")[0].split("—")[0].strip()
        # Filter out Q&A blog posts
        if any(bad in name.lower() for bad in ("answers", "questions", "interview", "video", "about")):
            return None
        if not re.match(r"^(?:Prof\.?\s*)?Dr\.?\s*[A-Z]", name, re.I):
            return None
        name = re.sub(r"^Dr\.([A-Za-z])", r"Dr. \1", name)

        # Infer specialty from URL segment
        parts = [p for p in url.replace("https://southcityhospital.org/", "").strip("/").split("/") if p]
        spec = "Consultant"
        if len(parts) >= 2 and not parts[0].startswith("dr-"):
            raw_spec = parts[-2].replace("__trashed", "").replace("-", " ").title()
            if raw_spec.lower() not in ("about us", "surgeons", "treatments specialties", "doctors"):
                spec = raw_spec

        # Look for qualifications & timings inside entry-content
        content_m = re.search(r'class="[^"]*entry-content[^"]*"[^>]*>(.*?)</article>', r.text, re.S | re.I)
        body = clean_text(content_m.group(1)) if content_m else clean_text(r.text)
        qual_m = re.search(r"\b((?:MBBS|FCPS|FRCS|MRCP|MCPS|MD|MS|FACS|BDS|FRCOG|MRCOG)[^.\n]{0,160})", body)
        quals = clean_text(qual_m.group(1)) if qual_m else None

        slots: list[dict[str, str]] = []
        time_m = re.search(
            r"((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-zA-Z,\s&\-–]{1,40}\d{1,2}[:.]\d{2}\s*(?:AM|PM)\s*(?:to|\-|–)\s*\d{1,2}[:.]\d{2}\s*(?:AM|PM))",
            body,
            re.I,
        )
        if time_m:
            slots.append({"clinic": "South City Hospital OPD", "day": time_m.group(1), "shift": "", "timings": time_m.group(1)})

        return make_doc(
            doc_id=f"southcity:{_slugify(name)}",
            hospital_id="south-city-karachi",
            name=name,
            specialty=spec,
            qualifications=quals,
            city="Karachi",
            branch="Clifton Campus",
            clinic_location="South City Hospital, St-1, Shahrah-e-Firdousi, Block-3, Clifton, Karachi",
            schedule_slots=slots,
            contact_phone="+92 21 111 724 000",
            official_profile_url=url,
            appointment_url="https://southcityhospital.org/treatments-specialties/",
            source_name="South City Hospital Official Consultant Pages",
            source_url=url,
        )
    except Exception:
        return None


def import_south_city() -> list[dict[str, Any]]:
    print("[SouthCity] Reading page-sitemap.xml...")
    r = requests.get("https://southcityhospital.org/page-sitemap.xml", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    locs = re.findall(r"<loc>(.*?)</loc>", r.text, re.I)
    urls = sorted(
        set(
            u
            for u in locs
            if re.search(r"/dr-[a-z0-9\-]+/?$", u, re.I)
            and "__trashed" not in u.lower()
            and "answers-your-questions" not in u.lower()
        )
    )
    print(f"[SouthCity] Found {len(urls)} candidate consultant pages.")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_parse_southcity_page, u) for u in urls]
        for fut in as_completed(futs):
            rec = fut.result()
            if rec:
                docs.append(rec)
    print(f"[SouthCity] Parsed {len(docs)} verified consultant pages.")
    return docs


def import_nicvd() -> list[dict[str, Any]]:
    print("[NICVD] Fetching official /Faculty page...")
    url = "https://nicvd.org/Faculty"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    page = r.text

    # Extract faculty cards: <h4/h5/h6/strong> name followed by role
    docs: list[dict[str, Any]] = []
    pattern = re.compile(
        r"<(?:h[2-6]|strong|b)[^>]*>\s*((?:PROF(?:ESSOR)?\.?|DR\.?)\s+[A-Za-z][A-Za-z.\-'\s\(\)]{2,65})\s*</(?:h[2-6]|strong|b)>(?:\s*</[^>]+>){0,4}\s*(?:<(?:p|span|div|h[3-6]|small)[^>]*>\s*([^<]{3,60})\s*</(?:p|span|div|h[3-6]|small)>)?",
        re.I | re.S,
    )
    for m in pattern.finditer(page):
        raw_name = clean_text(m.group(1))
        role_raw = clean_text(m.group(2)) if m.group(2) else None
        # Strip trailing "(Executive Director)" into role
        role = role_raw
        paren_m = re.search(r"\(([^)]+)\)", raw_name)
        if paren_m:
            extra_role = clean_text(paren_m.group(1))
            raw_name = re.sub(r"\s*\([^)]+\)", "", raw_name).strip()
            role = f"{extra_role}" if not role else f"{role}, {extra_role}"
        if raw_name.isupper():
            raw_name = raw_name.title()
        raw_name = re.sub(r"^Professor\b", "Prof.", raw_name, flags=re.I)
        if is_demo_or_invalid_name(raw_name):
            continue
        docs.append(
            make_doc(
                doc_id=f"nicvd:{_slugify(raw_name)}",
                hospital_id="nicvd-karachi",
                name=raw_name,
                role=role if role and len(role) <= 60 else "Faculty",
                specialty="Cardiology",
                department="Cardiovascular Diseases",
                city="Karachi",
                branch="NICVD Main Campus (Rafiqui H.J. Shaheed Road)",
                clinic_location="National Institute of Cardiovascular Diseases, Rafiqui H.J. Shaheed Road, Karachi",
                contact_phone="+92-21-99201271",
                official_profile_url=url,
                appointment_url="https://nicvd.org/opd-schedule",
                source_name="NICVD Official Faculty Directory",
                source_url=url,
            )
        )

    print(f"[NICVD] Parsed {len(docs)} faculty records.")
    return docs


def import_duhs_ojha() -> tuple[list[dict[str, Any]], str]:
    """Import ONLY verified Dow University Hospital (Ojha) clinical faculty via ACF address/dept."""
    print("[DUHS/Ojha] Checking clinical hospital faculty across DUHS WP REST API...")
    docs: list[dict[str, Any]] = []
    seen = 0
    hospital_matched = 0
    for pg in range(1, 16):
        r = requests.get(
            f"https://www.duhs.edu.pk/wp-json/wp/v2/faculty?per_page=100&page={pg}",
            headers=HEADERS,
            timeout=20,
            verify=False,
        )
        if r.status_code != 200:
            break
        batch = r.json()
        if not isinstance(batch, list) or not batch:
            break
        for item in batch:
            seen += 1
            acf = item.get("acf") if isinstance(item.get("acf"), dict) else {}
            title = clean_text((item.get("title") or {}).get("rendered", ""))
            link = str(item.get("link") or "").strip()
            addr = clean_text(acf.get("address") or "")
            desig = clean_text(acf.get("designation") or "")
            dept = clean_text(acf.get("department") or acf.get("institute") or "")
            quals = clean_text(acf.get("qualifications") or "")
            exp = clean_text(acf.get("experience") or "")
            if not title or is_demo_or_invalid_name(title):
                continue
            # Require explicit Dow University Hospital / Ojha clinical affiliation AND medical prefix
            combined = f"{addr} {desig} {dept}".lower()
            is_clinical_hosp = (
                "dow university hospital" in combined
                or "ojha campus" in combined
                or "ojha" in combined
            )
            is_physician = (
                title.lower().startswith(("dr.", "dr ", "prof.", "prof "))
                or "mbbs" in quals.lower()
                or "fcps" in quals.lower()
                or "bds" in quals.lower()
            )
            if is_clinical_hosp and is_physician:
                hospital_matched += 1
                spec = dept if dept and len(dept) <= 80 else "Clinical Medicine"
                docs.append(
                    make_doc(
                        doc_id=f"duhs:{item.get('id')}",
                        hospital_id="dow-ojha-karachi",
                        name=title,
                        role=desig or None,
                        specialty=spec,
                        department=dept or None,
                        qualifications=quals or None,
                        experience=exp or None,
                        city="Karachi",
                        branch="Dow University Hospital (Ojha Campus)",
                        clinic_location=addr or "Dow University Hospital, Suparco Road, Ojha Campus, Karachi",
                        contact_phone="+92-21-99261497",
                        official_profile_url=link,
                        appointment_url="https://www.duhs.edu.pk",
                        source_name="DUHS Official Faculty Directory (Ojha Hospital filter)",
                        source_url=link,
                    )
                )
        total_pages = int(r.headers.get("X-WP-TotalPages", "1") or 1)
        if pg >= total_pages:
            break
    note = f"Scanned {seen} DUHS faculty entries; matched {hospital_matched} clinical doctors explicitly affiliated with Dow University Hospital / Ojha Campus."
    print(f"[DUHS/Ojha] {note}")
    return docs, note


def run_batch1() -> None:
    print("=== BATCH 1: PRIORITY SINDH & KARACHI HOSPITALS ===")

    # 1. NMC
    try:
        nmc_docs = import_nmc()
        stats = upsert_hospital_doctors(
            "nmc-karachi",
            nmc_docs,
            doctors_directory_url="http://portal.nmc.net.pk/labportal/DoctorTiming/Index",
            appointment_url="https://nmc.net.pk/opd-services/",
        )
        print("  -> NMC upsert:", stats)
        record_audit_entry("nmc-karachi", {"status": "imported", "batch": 1, "stats": stats, "source": "http://portal.nmc.net.pk/labportal/DoctorTiming/Index"})
    except Exception as e:
        print(f"  -> NMC ERROR: {e}")
        record_audit_entry("nmc-karachi", {"status": "error", "batch": 1, "reason": str(e)})

    # 2. MMI
    try:
        mmi_docs = import_mmi()
        stats = upsert_hospital_doctors(
            "mmi-karachi",
            mmi_docs,
            doctors_directory_url="https://mmi.edu.pk/find-a-doctor/",
            appointment_url="https://mmi.edu.pk/find-a-doctor/",
        )
        print("  -> MMI upsert:", stats)
        record_audit_entry("mmi-karachi", {"status": "imported", "batch": 1, "stats": stats, "source": "https://mmi.edu.pk/find-a-doctor/"})
    except Exception as e:
        print(f"  -> MMI ERROR: {e}")
        record_audit_entry("mmi-karachi", {"status": "error", "batch": 1, "reason": str(e)})

    # 3. Dr. Ziauddin Hospital
    try:
        z_docs = import_ziauddin()
        stats = upsert_hospital_doctors(
            "ziauddin-clifton-karachi",
            z_docs,
            doctors_directory_url="https://www.ziauddinhospital.com/for-patients/new-find-a-doctor/",
            appointment_url="https://www.ziauddinhospital.com/make-an-appointment/",
        )
        print("  -> Ziauddin upsert:", stats)
        record_audit_entry("ziauddin-clifton-karachi", {"status": "imported", "batch": 1, "stats": stats, "source": "https://www.ziauddinhospital.com/for-patients/new-find-a-doctor/"})
    except Exception as e:
        print(f"  -> Ziauddin ERROR: {e}")
        record_audit_entry("ziauddin-clifton-karachi", {"status": "error", "batch": 1, "reason": str(e)})

    # 4. South City Hospital
    try:
        sc_docs = import_south_city()
        stats = upsert_hospital_doctors(
            "south-city-karachi",
            sc_docs,
            doctors_directory_url="https://southcityhospital.org/treatments-specialties/",
        )
        print("  -> South City upsert:", stats)
        record_audit_entry("south-city-karachi", {"status": "imported", "batch": 1, "stats": stats, "source": "https://southcityhospital.org/page-sitemap.xml"})
    except Exception as e:
        print(f"  -> South City ERROR: {e}")
        record_audit_entry("south-city-karachi", {"status": "error", "batch": 1, "reason": str(e)})

    # 5. NICVD
    try:
        nicvd_docs = import_nicvd()
        stats = upsert_hospital_doctors(
            "nicvd-karachi",
            nicvd_docs,
            doctors_directory_url="https://nicvd.org/Faculty",
            appointment_url="https://nicvd.org/opd-schedule",
        )
        print("  -> NICVD upsert:", stats)
        record_audit_entry("nicvd-karachi", {"status": "imported", "batch": 1, "stats": stats, "source": "https://nicvd.org/Faculty"})
    except Exception as e:
        print(f"  -> NICVD ERROR: {e}")
        record_audit_entry("nicvd-karachi", {"status": "error", "batch": 1, "reason": str(e)})

    # 6. Dow University Hospital (Ojha)
    try:
        duhs_docs, note = import_duhs_ojha()
        if duhs_docs:
            stats = upsert_hospital_doctors(
                "dow-ojha-karachi",
                duhs_docs,
                doctors_directory_url="https://www.duhs.edu.pk",
            )
            print("  -> DUHS/Ojha upsert:", stats)
            record_audit_entry("dow-ojha-karachi", {"status": "imported", "batch": 1, "note": note, "stats": stats, "source": "https://www.duhs.edu.pk/wp-json/wp/v2/faculty"})
        else:
            update_hospital_urls("dow-ojha-karachi", doctors_directory_url="https://www.duhs.edu.pk")
            record_audit_entry("dow-ojha-karachi", {"status": "unavailable", "batch": 1, "reason": note})
    except Exception as e:
        print(f"  -> DUHS/Ojha ERROR: {e}")
        record_audit_entry("dow-ojha-karachi", {"status": "error", "batch": 1, "reason": str(e)})

    print("\n=== DB SUMMARY AFTER BATCH 1 ===")
    print_db_summary()


if __name__ == "__main__":
    run_batch1()
