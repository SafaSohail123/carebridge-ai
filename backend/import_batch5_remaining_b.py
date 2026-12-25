"""Batch B importer — Remaining 14 hospitals (Part 2: PIMS, Nishtar Multan, Services Lahore + Final Audit).

Imports ONLY verified clinical doctors from official hospital / explicitly affiliated
teaching-hospital clinical department pages:
1. pims-islamabad  (https://www.pims.gov.pk/department-*.php — 27 clinical departments)
2. nishtar-multan  (https://nmu.edu.pk/ — clinical department pages of Nishtar Hospital)
3. services-lahore (https://sims.edu.pk/clinical-sciences/ — Services Hospital clinical depts)
Plus polite re-verification & audit logging of the remaining 8 hospitals.
"""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import requests
import urllib3

from enrich_missing_doctors import (
    clean_text,
    is_demo_or_invalid_name,
    make_doc,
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

PIMS_ADMIN_PAGES = {
    "department-it-hmis.php",
    "department-medical-record-statistics.php",
    "department-purchase.php",
}

NMU_NON_CLINICAL_SLUGS = (
    "it-department",
    "department-of-medical-education",
    "human-resource",
    "purchase-department",
    "m-r-department",
    "bio-medical",
    "pharmacy-department",
    "anatomy",
    "physiology",
    "biochemistry",
    "pharmacology",
    "forensic",
    "community-medicine",
    "nursing",
    "library",
    "hostel",
    "transport",
    "accounts",
    "admin",
    "examination",
    "admission",
    "student",
)

NON_PHYSICIAN_ROLES = (
    "clerk",
    "computer",
    "head nurse",
    "staff nurse",
    "charge nurse",
    "nursing",
    "ward boy",
    "technician",
    "technologist",
    "dispenser",
    "accountant",
    "storekeeper",
    "sweeper",
    "driver",
    "guard",
    "receptionist",
    "librarian",
    "data entry",
    "stenographer",
    "assistant director",
    "director finance",
    "system administrator",
)


def _slugify(val: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", val.strip().lower()).strip("-")[:60]


def _ensure_dr_prefix(name: str) -> str:
    c = clean_text(name)
    if not c:
        return ""
    if re.match(r"^(?:Prof\.?|Professor|Dr\.?|Brig\.?|Col\.?|Maj\.?|Lt\.?)\b", c, re.I):
        return re.sub(r"^Prof\s+Dr\b\.?", "Prof. Dr.", c, flags=re.I)
    return f"Dr. {c}"


# ---------------------------------------------------------------------------
# 1. PIMS Islamabad (27 clinical department-*.php pages)
# ---------------------------------------------------------------------------
def _prettify_pims_dept(fname: str) -> str:
    stem = fname.replace("department-", "").replace(".php", "").replace("-", " ").title()
    return re.sub(r"\b(Ent|Omfs|Icu)\b", lambda m: m.group(1).upper(), stem)


def _fetch_pims_dept(fname: str) -> list[dict[str, Any]]:
    url = f"https://www.pims.gov.pk/{fname}"
    try:
        r = requests.get(url, headers=HEADERS, timeout=15, verify=False)
        if r.status_code != 200:
            return []
        dept = _prettify_pims_dept(fname)
        docs: list[dict[str, Any]] = []

        # 1) HOD leadership card (#hod-heading)
        hod_m = re.search(r'id="hod-heading"[^>]*>(.*?)</h[2-5]>\s*(?:<p[^>]*>(.*?)</p>)?', r.text, re.S | re.I)
        if hod_m:
            hname = clean_text(hod_m.group(1))
            hrole = clean_text(hod_m.group(2) or "") or "Head of Department"
            if hname and re.match(r"^(?:Prof\.?\s*)?Dr\.?\s+[A-Z]", hname, re.I) and not is_demo_or_invalid_name(hname):
                docs.append(
                    make_doc(
                        doc_id=f"pims:{_slugify(hname)}",
                        hospital_id="pims-islamabad",
                        name=_ensure_dr_prefix(hname),
                        role=hrole[:90],
                        specialty=dept,
                        department=dept,
                        city="Islamabad",
                        branch="Pakistan Institute of Medical Sciences (G-8/3)",
                        clinic_location="Ibn-e-Sina Road, Sector G-8/3, Islamabad",
                        contact_phone="+92-51-9261170",
                        official_profile_url=url,
                        appointment_url="https://www.pims.gov.pk/islamabad-hospital-departments.php",
                        source_name=f"PIMS Official Department Page ({dept})",
                        source_url=url,
                    )
                )

        # 2) Faculty table rows
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S | re.I):
            tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
            tds = [t for t in tds if t]
            if not tds:
                continue
            dr_idx = next(
                (i for i, t in enumerate(tds) if re.match(r"^(?:Prof\.?\s*)?Dr\.?\s+[A-Z]", t, re.I)),
                None,
            )
            if dr_idx is None:
                continue
            name = _ensure_dr_prefix(tds[dr_idx])
            if is_demo_or_invalid_name(name):
                continue
            role = tds[dr_idx + 1] if dr_idx + 1 < len(tds) else "Clinical Faculty"
            quals = tds[dr_idx + 2] if dr_idx + 2 < len(tds) else None
            if any(bad in role.lower() for bad in NON_PHYSICIAN_ROLES):
                continue
            docs.append(
                make_doc(
                    doc_id=f"pims:{_slugify(name)}",
                    hospital_id="pims-islamabad",
                    name=name,
                    role=role[:90] or "Clinical Faculty",
                    specialty=dept,
                    department=dept,
                    qualifications=quals[:260] if quals else None,
                    city="Islamabad",
                    branch="Pakistan Institute of Medical Sciences (G-8/3)",
                    clinic_location="Ibn-e-Sina Road, Sector G-8/3, Islamabad",
                    contact_phone="+92-51-9261170",
                    official_profile_url=url,
                    appointment_url="https://www.pims.gov.pk/islamabad-hospital-departments.php",
                    source_name=f"PIMS Official Department Page ({dept})",
                    source_url=url,
                )
            )
        return docs
    except Exception:
        return []


def import_pims() -> list[dict[str, Any]]:
    print("[PIMS] Discovering all clinical department-*.php pages...")
    depts: set[str] = set()
    for idx_page in (
        "islamabad-hospital-departments.php",
        "cardiac-centre-departments.php",
        "childrens-hospital-departments.php",
    ):
        try:
            r = requests.get(f"https://www.pims.gov.pk/{idx_page}", headers=HEADERS, timeout=15, verify=False)
            if r.status_code == 200:
                depts.update(re.findall(r'href=["\'](department-[^"\']+\.php)["\']', r.text, re.I))
        except Exception:
            continue
    clinical = sorted(d for d in depts if d.lower() not in PIMS_ADMIN_PAGES)
    print(f"[PIMS] Found {len(clinical)} clinical department pages.")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(_fetch_pims_dept, clinical):
            docs.extend(batch)
    print(f"[PIMS] Parsed {len(docs)} clinical doctors.")
    return docs


# ---------------------------------------------------------------------------
# 2. Nishtar Hospital, Multan (nmu.edu.pk clinical department pages)
# ---------------------------------------------------------------------------
def _prettify_nmu_dept(url: str) -> str:
    slug = url.rstrip("/").split("/")[-1]
    slug = re.sub(r"-department$", "", slug, flags=re.I)
    slug = slug.replace("e-n-t", "ENT").replace("icu-pain-management", "ICU & Pain Management")
    slug = slug.replace("medicine-allied-medicine", "Internal Medicine").replace("surgery-allied-surgery", "General Surgery")
    slug = slug.replace("oncology-cancer", "Oncology")
    txt = slug.replace("-", " ").title()
    return re.sub(r"\b(Ent|Icu|Opd)\b", lambda m: m.group(1).upper(), txt) or "Clinical Medicine"


def _fetch_nmu_dept(url: str) -> list[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=15, verify=False)
        if r.status_code != 200:
            return []
        dept = _prettify_nmu_dept(url)
        docs: list[dict[str, Any]] = []

        # 1) HTML table rows (Name | Qualification | Post Held)
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S | re.I):
            tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
            tds = [t for t in tds if t]
            if not tds:
                continue
            dr_idx = next(
                (i for i, t in enumerate(tds) if re.match(r"^(?:Prof\.?\s*)?Dr\.?\s+[A-Z]", t, re.I)),
                None,
            )
            if dr_idx is None:
                continue
            raw_name = tds[dr_idx]
            role = "Clinical Faculty"
            if "(hod)" in raw_name.lower():
                role = "Head of Department"
                raw_name = re.sub(r"\s*\(HOD\)", "", raw_name, flags=re.I).strip()
            name = _ensure_dr_prefix(raw_name)
            if is_demo_or_invalid_name(name):
                continue

            quals = None
            for extra in tds[dr_idx + 1 :]:
                if any(q in extra.upper() for q in ("MBBS", "FCPS", "FRCS", "MRCP", "MCPS", "MD", "MS", "BDS", "FRCP")):
                    quals = extra[:260]
                elif len(extra) <= 80 and role in ("Clinical Faculty", "Head of Department"):
                    role = f"{extra} (HOD)" if role == "Head of Department" and "hod" not in extra.lower() else extra

            if any(bad in role.lower() for bad in NON_PHYSICIAN_ROLES):
                continue
            docs.append(
                make_doc(
                    doc_id=f"nishtar:{_slugify(name)}",
                    hospital_id="nishtar-multan",
                    name=name,
                    role=role[:90],
                    specialty=dept,
                    department=dept,
                    qualifications=quals,
                    city="Multan",
                    branch="Nishtar Hospital, Multan",
                    clinic_location="Nishtar Road, Multan, Punjab",
                    contact_phone="+92-61-9200231",
                    official_profile_url=url,
                    appointment_url="https://nmu.edu.pk/",
                    source_name=f"NMU / Nishtar Hospital Clinical Department ({dept})",
                    source_url=url,
                )
            )

        # 2) Heading/paragraph doctor cards if table had 0 rows (e.g. ENT / Cardiology)
        if not docs:
            for m in re.finditer(
                r"<(?:h[2-6]|strong|b)[^>]*>\s*((?:Prof\.?\s*)?Dr\.?\s+[A-Z][A-Za-z.\-'\s]{3,55})\s*</(?:h[2-6]|strong|b)>",
                r.text,
                re.I,
            ):
                raw_name = clean_text(m.group(1))
                # Exclude narrative sentences
                if len(raw_name.split()) > 6 or any(w in raw_name.lower() for w in ("was ", "joined ", "is ", "department", "hospital", "university")):
                    continue
                name = _ensure_dr_prefix(raw_name)
                if is_demo_or_invalid_name(name):
                    continue
                docs.append(
                    make_doc(
                        doc_id=f"nishtar:{_slugify(name)}",
                        hospital_id="nishtar-multan",
                        name=name,
                        role="Clinical Faculty",
                        specialty=dept,
                        department=dept,
                        city="Multan",
                        branch="Nishtar Hospital, Multan",
                        clinic_location="Nishtar Road, Multan, Punjab",
                        contact_phone="+92-61-9200231",
                        official_profile_url=url,
                        appointment_url="https://nmu.edu.pk/",
                        source_name=f"NMU / Nishtar Hospital Clinical Department ({dept})",
                        source_url=url,
                    )
                )
        return docs
    except Exception:
        return []


def import_nishtar() -> list[dict[str, Any]]:
    print("[Nishtar] Reading nmu.edu.pk clinical department pages from sitemap...")
    r = requests.get("https://nmu.edu.pk/wp-sitemap-posts-page-1.xml", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    locs = re.findall(r"<loc>(.*?)</loc>", r.text, re.I)
    clinical_keywords = (
        "medicine",
        "surgery",
        "anesthesia",
        "icu",
        "cardiology",
        "dermatology",
        "e-n-t",
        "ent-",
        "gastroenterology",
        "nephrology",
        "neurosurgery",
        "neurology",
        "oncology",
        "orthop",
        "paed",
        "pediat",
        "gynae",
        "obstet",
        "urology",
        "ophth",
        "eye",
        "psychiat",
        "pulmon",
        "radiol",
        "plastic",
        "burn",
        "dentistry",
    )
    clinical_urls = sorted(
        set(
            u
            for u in locs
            if any(ck in u.lower() for ck in clinical_keywords)
            and not any(nc in u.lower() for nc in NMU_NON_CLINICAL_SLUGS)
        )
    )
    print(f"[Nishtar] Found {len(clinical_urls)} clinical department pages.")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(_fetch_nmu_dept, clinical_urls):
            docs.extend(batch)
    print(f"[Nishtar] Parsed {len(docs)} clinical doctors.")
    return docs


# ---------------------------------------------------------------------------
# 3. Services Hospital, Lahore (sims.edu.pk clinical departments)
# ---------------------------------------------------------------------------
def _prettify_sims_dept(url: str) -> str:
    slug = url.rstrip("/").split("/")[-1]
    slug = re.sub(r"^department-of-", "", slug, flags=re.I)
    slug = re.sub(r"-department$", "", slug, flags=re.I)
    slug = re.sub(r"-\d+$", "", slug)
    slug = slug.replace("gasteroenterology", "gastroenterology").replace("peadiatrics", "paediatrics").replace("peads", "paediatric")
    txt = slug.replace("-", " ").title()
    return re.sub(r"\b(Ent|Icu)\b", lambda m: m.group(1).upper(), txt) or "Clinical Medicine"


def _fetch_sims_dept(url: str) -> list[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=15, verify=False)
        if r.status_code != 200:
            return []
        dept = _prettify_sims_dept(url)
        docs: list[dict[str, Any]] = []

        # Pattern 1: <h6><strong>Role : </strong>Prof Dr Name</h6> or <h6>Role : Dr Name</h6>
        for hm in re.finditer(r"<h[3-6][^>]*>(.*?)</h[3-6]>", r.text, re.S | re.I):
            txt = clean_text(hm.group(1))
            if not txt or len(txt) > 130:
                continue
            m_pair = re.match(
                r"^(Professor|Associate Professor|Assistant Professor|Senior Registrar|Head of Department|Consultant|Medical Officer|HOD)\s*[:\-–]\s*((?:Prof\.?\s*)?Dr\.?\s+[A-Z][A-Za-z.\-'\s]{2,55})$",
                txt,
                re.I,
            )
            if m_pair:
                role = clean_text(m_pair.group(1))
                name = _ensure_dr_prefix(m_pair.group(2))
                if not is_demo_or_invalid_name(name):
                    docs.append(
                        make_doc(
                            doc_id=f"services-lhr:{_slugify(name)}",
                            hospital_id="services-lahore",
                            name=name,
                            role=role,
                            specialty=dept,
                            department=dept,
                            city="Lahore",
                            branch="Services Hospital, Lahore",
                            clinic_location="Ghaus-ul-Azam (Jail) Road, Shadman, Lahore",
                            contact_phone="+92-42-99203402",
                            official_profile_url=url,
                            appointment_url="https://sims.edu.pk/clinical-sciences/",
                            source_name=f"SIMS / Services Hospital Clinical Department ({dept})",
                            source_url=url,
                        )
                    )
                continue
            # Standalone Dr./Prof. heading
            m_only = re.match(r"^((?:Prof\.?\s*)?Dr\.?\s+[A-Z][A-Za-z.\-'\s]{3,55})$", txt, re.I)
            if m_only and len(txt.split()) <= 6:
                name = _ensure_dr_prefix(m_only.group(1))
                if not is_demo_or_invalid_name(name):
                    docs.append(
                        make_doc(
                            doc_id=f"services-lhr:{_slugify(name)}",
                            hospital_id="services-lahore",
                            name=name,
                            role="Clinical Faculty",
                            specialty=dept,
                            department=dept,
                            city="Lahore",
                            branch="Services Hospital, Lahore",
                            clinic_location="Ghaus-ul-Azam (Jail) Road, Shadman, Lahore",
                            contact_phone="+92-42-99203402",
                            official_profile_url=url,
                            appointment_url="https://sims.edu.pk/clinical-sciences/",
                            source_name=f"SIMS / Services Hospital Clinical Department ({dept})",
                            source_url=url,
                        )
                    )

        # Pattern 2: Table rows with Dr./Prof.
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S | re.I):
            tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
            tds = [t for t in tds if t]
            dr_idx = next(
                (i for i, t in enumerate(tds) if re.match(r"^(?:Prof\.?\s*)?Dr\.?\s+[A-Z]", t, re.I)),
                None,
            )
            if dr_idx is None:
                continue
            name = _ensure_dr_prefix(tds[dr_idx])
            if is_demo_or_invalid_name(name):
                continue
            role = "Clinical Faculty"
            quals = None
            for extra in tds[dr_idx + 1 :]:
                if any(q in extra.upper() for q in ("MBBS", "FCPS", "FRCS", "MRCP", "MCPS", "MD", "MS", "BDS")):
                    quals = extra[:260]
                elif len(extra) <= 80 and role == "Clinical Faculty":
                    role = extra
            if any(bad in role.lower() for bad in NON_PHYSICIAN_ROLES):
                continue
            docs.append(
                make_doc(
                    doc_id=f"services-lhr:{_slugify(name)}",
                    hospital_id="services-lahore",
                    name=name,
                    role=role[:90],
                    specialty=dept,
                    department=dept,
                    qualifications=quals,
                    city="Lahore",
                    branch="Services Hospital, Lahore",
                    clinic_location="Ghaus-ul-Azam (Jail) Road, Shadman, Lahore",
                    contact_phone="+92-42-99203402",
                    official_profile_url=url,
                    appointment_url="https://sims.edu.pk/clinical-sciences/",
                    source_name=f"SIMS / Services Hospital Clinical Department ({dept})",
                    source_url=url,
                )
            )
        return docs
    except Exception:
        return []


def import_services_lahore() -> list[dict[str, Any]]:
    print("[Services/SIMS] Discovering clinical departments from sims.edu.pk/clinical-sciences/...")
    r = requests.get("https://sims.edu.pk/clinical-sciences/", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    raw_links = set(re.findall(r'href=["\'](https?://sims\.edu\.pk/[a-z0-9\-]+/)["\']', r.text, re.I))
    clinical_urls = sorted(
        u
        for u in raw_links
        if any(
            k in u.lower()
            for k in (
                "department-of-",
                "-department/",
                "diabetes-management",
                "cardiology",
                "pulmonology",
                "dermatology",
                "anaesthesia",
            )
        )
        and not any(
            nc in u.lower()
            for nc in ("anatomy", "physiology", "biochemistry", "pharmacology", "forensic", "community-medicine", "pathology", "medical-education")
        )
    )
    print(f"[Services/SIMS] Found {len(clinical_urls)} clinical department pages.")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(_fetch_sims_dept, clinical_urls):
            docs.extend(batch)
    print(f"[Services/SIMS] Parsed {len(docs)} clinical doctors.")
    return docs


# ---------------------------------------------------------------------------
# 4. Polite re-checks for Indus Korangi & DUHS Civil Hospital clinical affiliations
# ---------------------------------------------------------------------------
def check_indus_korangi() -> tuple[list[dict[str, Any]], str]:
    url = "https://indushospital.org.pk/doctor-category/korangi-campus/"
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return [], f"Official Korangi doctor category URL ({url}) returned HTTP {r.status_code} (origin server unavailable)."
        return [], f"Returned HTTP 200 (len={len(r.text)}) — inspect needed."
    except Exception as exc:
        return [], f"Official Korangi doctor category URL ({url}) failed with {type(exc).__name__}: {str(exc)[:80]}"


def check_duhs_civil_hospital() -> list[dict[str, Any]]:
    """Scan all DUHS faculty pages ONLY for explicit 'Civil Hospital Karachi' clinical affiliations."""
    print("[CHK/DUHS] Checking DUHS faculty API for explicit Civil Hospital Karachi clinical affiliations...")
    docs: list[dict[str, Any]] = []
    for pg in range(1, 16):
        try:
            r = requests.get(
                f"https://www.duhs.edu.pk/wp-json/wp/v2/faculty?per_page=100&page={pg}",
                headers=HEADERS,
                timeout=15,
                verify=False,
            )
            if r.status_code != 200:
                break
            batch = r.json()
            if not isinstance(batch, list) or not batch:
                break
            for item in batch:
                acf = item.get("acf") if isinstance(item.get("acf"), dict) else {}
                office = clean_text(acf.get("office") or "")
                desig = clean_text(acf.get("Designation") or "")
                quals = clean_text(acf.get("qualifications") or "")
                name = clean_text(acf.get("Name") or (item.get("title") or {}).get("rendered", ""))
                link = str(item.get("link") or "").strip()
                comb = f"{office} {desig}".lower()
                if "civil hospital" in comb and (
                    name.lower().startswith(("dr.", "dr ", "prof.", "prof "))
                    or any(q in quals.lower() for q in ("mbbs", "fcps", "bds", "frcs", "mrcp"))
                ):
                    dept = None
                    dm = re.search(r"Department\s+of\s+([A-Za-z &/\-]+)", office + " " + desig, re.I)
                    if dm:
                        dept = clean_text(dm.group(1))
                    if dept and any(bc in dept.lower() for bc in ("anatomy", "physiology", "biochemistry", "pharmacology", "forensic", "community medicine", "nursing")):
                        continue
                    docs.append(
                        make_doc(
                            doc_id=f"chk-duhs:{item.get('id')}",
                            hospital_id="chk-karachi",
                            name=_ensure_dr_prefix(name),
                            role=desig[:90] or "Clinical Faculty",
                            specialty=dept or "Clinical Medicine",
                            department=dept,
                            qualifications=quals or None,
                            city="Karachi",
                            branch="Dr. Ruth K. M. Pfau Civil Hospital Karachi",
                            clinic_location=office[:180] or "Mission Road, New Labour Colony, Nanakwara, Karachi",
                            contact_phone="+92-21-99215740",
                            official_profile_url=link,
                            appointment_url="https://www.chk.gov.pk/",
                            source_name="DUHS Official Faculty Directory (Civil Hospital Karachi clinical filter)",
                            source_url=link,
                        )
                    )
            if pg >= int(r.headers.get("X-WP-TotalPages", "1") or 1):
                break
        except Exception:
            break
    print(f"[CHK/DUHS] Matched {len(docs)} explicit Civil Hospital Karachi clinical doctors.")
    return docs


def run_batch_b() -> None:
    print("=== BATCH B: PIMS, NISHTAR MULTAN, SERVICES LAHORE + REMAINING AUDIT ===")
    jobs = [
        ("pims-islamabad", import_pims, "https://www.pims.gov.pk/islamabad-hospital-departments.php", "https://www.pims.gov.pk/islamabad-hospital-departments.php"),
        ("nishtar-multan", import_nishtar, "https://nmu.edu.pk/", "https://nmu.edu.pk/"),
        ("services-lahore", import_services_lahore, "https://sims.edu.pk/clinical-sciences/", "https://sims.edu.pk/clinical-sciences/"),
    ]
    for hid, fn, dir_url, appt_url in jobs:
        try:
            docs = fn()
            if docs:
                stats = upsert_hospital_doctors(hid, docs, doctors_directory_url=dir_url, appointment_url=appt_url)
                print(f"  -> {hid}: {stats}")
                record_audit_entry(hid, {"status": "imported", "batch": "4B", "stats": stats, "source": dir_url})
            else:
                record_audit_entry(hid, {"status": "empty", "batch": "4B", "reason": "No clinical doctor records parsed.", "source": dir_url})
        except Exception as exc:
            print(f"  -> {hid} ERROR: {exc}")
            record_audit_entry(hid, {"status": "error", "batch": "4B", "reason": str(exc), "source": dir_url})

    # Civil Hospital Karachi via DUHS explicit clinical filter
    chk_docs = check_duhs_civil_hospital()
    if chk_docs:
        st_chk = upsert_hospital_doctors("chk-karachi", chk_docs, doctors_directory_url="https://www.chk.gov.pk/")
        print("  -> chk-karachi (via DUHS explicit CHK clinical filter):", st_chk)
        record_audit_entry("chk-karachi", {"status": "imported", "batch": "4B", "stats": st_chk, "source": "https://www.duhs.edu.pk/wp-json/wp/v2/faculty (explicit Civil Hospital Karachi affiliation)"})
    else:
        record_audit_entry(
            "chk-karachi",
            {
                "status": "unavailable",
                "batch": "4B",
                "reason": "chk.gov.pk/doctors.php lists administrative executives (MS, AMS, Director Finance, System Administrator); CHK department pages list 0 doctors; DUHS faculty API contains no explicit 'Civil Hospital' clinical office entries.",
                "source": "https://www.chk.gov.pk/doctors.php",
            },
        )

    # Re-check Indus Korangi
    _, indus_reason = check_indus_korangi()
    record_audit_entry("indus-karachi", {"status": "unavailable", "batch": "4B", "reason": indus_reason, "source": "https://indushospital.org.pk/doctor-category/korangi-campus/"})

    # Update final audit reasons for confirmed unavailable / restricted / demo-only hospitals
    final_unavailable = {
        "dhq-mirpur": {
            "source": "https://dhqmirpur.gok.pk/our-doctors/",
            "reason": "Verified /our-doctors/ contains only 6 WordPress theme placeholder names (Dr. Aimee Devlin, Dr. Jorge Carnival, Dr. Sno White, Dr. Oviya Ben, Dr. Grom Frog, Dr. Jerry Deo); /our-departments/ lists 0 doctors. Intentionally excluded to avoid fake data.",
        },
        "jpmc-karachi": {
            "source": "https://www.jpmc.edu.pk/",
            "reason": "Official website redirects automated HTTP requests to a JS anti-bot browser-check challenge (access restriction strictly respected).",
        },
        "isra-hyderabad": {
            "source": "https://isra.edu.pk/campuses/hyderabad",
            "reason": "Official campus page provides an institutional overview only; no public hospital consultant directory or active hospital subdomain exists.",
        },
        "luh-hyderabad": {
            "source": "https://www.luh.gos.pk/",
            "reason": "Official website mentions provincial leadership only; /opd contains no individual doctor listings, departments.html returns HTTP 404, and LUMHS does not publish a hospital consultant directory.",
        },
        "siut-sukkur": {
            "source": "https://siut.org/about-us/our-hospitals",
            "reason": "Official SIUT hospitals page gives facility overview only; SIUT's Heads of Departments directory lists main Karachi leadership without a separate Sukkur consultant roster.",
        },
        "sandeman-quetta": {
            "source": "https://health.balochistan.gov.pk/",
            "reason": "Linked Balochistan Health Department portal covers provincial health ministry leadership and administration, not a Sandeman Provincial Hospital clinical consultant directory.",
        },
    }
    for hid, info in final_unavailable.items():
        update_hospital_urls(hid, doctors_directory_url=info["source"])
        record_audit_entry(hid, {"status": "unavailable", "batch": "4B", **info})

    print("\n=== DB SUMMARY AFTER BATCH B ===")
    print_db_summary()


if __name__ == "__main__":
    run_batch_b()
