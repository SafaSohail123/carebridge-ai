"""Batch 3 importer — Remaining zero-doctor hospitals + Maroof/Ittefaq extras.

Imports ONLY real, publicly accessible doctors from official hospital websites.
Skips WordPress theme demo placeholders, administrative-only staff, and deceased
"(Late)" entries. Records factual audit reasons for every hospital kept at 0.
"""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Optional

import requests
import urllib3

from enrich_missing_doctors import (
    clean_text,
    enrich_existing_schedules,
    is_demo_or_invalid_name,
    make_doc,
    normalize_name,
    print_db_summary,
    record_audit_entry,
    upsert_hospital_doctors,
)

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; CareBridgeAcademic/1.0)",
    "Accept": "application/json, text/html, application/xml;q=0.9, */*;q=0.8",
}


def _slugify(val: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", val.strip().lower()).strip("-")[:60]


def enrich_maroof_taleeb() -> None:
    print("[Maroof+] Enriching fees & experience via /taleeb/doctor...")
    try:
        r = requests.get("https://in.maroof.com.pk:3007/api/v1/taleeb/doctor", headers=HEADERS, timeout=20, verify=False)
        if r.status_code != 200:
            return
        rows = (((r.json() or {}).get("data") or {}).get("doctors") or {}).get("data") or []
        by_norm: dict[str, dict[str, Any]] = {}
        for item in rows:
            nm = clean_text(item.get("NAME") or "")
            if not nm:
                continue
            fee = f"PKR {int(item['FEE']):,}" if item.get("FEE") else None
            exp = f"{item['EXPERIENCE']} years" if item.get("EXPERIENCE") else None
            by_norm[normalize_name(nm)] = {"fee": fee, "exp": exp, "spec": clean_text(item.get("SPECIALITY") or "")}

        # Match existing maroof doctors via SQLite
        import sqlite3
        from enrich_missing_doctors import DB_PATH

        conn = sqlite3.connect(str(DB_PATH))
        conn.row_factory = sqlite3.Row
        existing = conn.execute("SELECT id, normalized_name FROM doctors WHERE hospital_id = 'maroof-islamabad'").fetchall()
        conn.close()
        updates = []
        for ex in existing:
            hit = by_norm.get(ex["normalized_name"])
            if hit:
                updates.append({"id": ex["id"], "published_fee": hit["fee"], "experience": hit["exp"]})
        stats = enrich_existing_schedules("maroof-islamabad", updates)
        print("  -> Maroof+ fee/experience updates:", stats)
    except Exception as exc:
        print(f"  -> Maroof+ ERROR: {exc}")


def import_ittefaq_visiting() -> None:
    print("[Ittefaq+] Parsing visitingconsultant.php...")
    url = "https://www.ittefaqhospital.com/visitingconsultant.php"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    tokens = re.split(r'(<h3[^>]*>.*?</h3>)', r.text, flags=re.S | re.I)
    cur_spec = "Consultant"
    docs: list[dict[str, Any]] = []
    for tok in tokens:
        if tok.lower().startswith("<h3"):
            h = clean_text(tok)
            if h and len(h) < 70 and "ittefaq" not in h.lower():
                cur_spec = h
            continue
        for m in re.finditer(r"<h4[^>]*>(.*?)</h4>\s*(?:<p[^>]*>(.*?)</p>)?", tok, re.S | re.I):
            name = clean_text(m.group(1))
            sub = clean_text(m.group(2) or "")
            if not name or is_demo_or_invalid_name(name):
                continue
            spec = sub if (sub and len(sub) < 60) else cur_spec
            docs.append(
                make_doc(
                    doc_id=f"ittefaq-vis:{_slugify(name)}",
                    hospital_id="ittefaq-lahore",
                    name=name,
                    role="Visiting Consultant",
                    specialty=spec,
                    department=cur_spec,
                    city="Lahore",
                    branch="Ittefaq Hospital (Model Town)",
                    clinic_location="Near H-Block, Model Town, Lahore",
                    contact_phone="+92-42-111-770-000",
                    official_profile_url=url,
                    appointment_url="https://www.ittefaqhospital.com/visitingconsultant.php",
                    source_name="Ittefaq Hospital Official Visiting Consultants",
                    source_url=url,
                )
            )
    stats = upsert_hospital_doctors("ittefaq-lahore", docs)
    print("  -> Ittefaq+ visiting upsert:", stats)


def import_doctors_hospital_lahore() -> list[dict[str, Any]]:
    url = "https://doctorshospital.com.pk/our-doctor/"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<a[^>]+href="(https://doctorshospital\.com\.pk/personnel/([^/"]+)/)"[^>]*>\s*([^<]{4,90})\s*</a>\s*</div>\s*<div[^>]*gdlr-core-personnel-list-info-wrap[^>]*>\s*<div[^>]*gdlr-core-personnel-list-position[^>]*>(.*?)</div>',
        r.text,
        re.S | re.I,
    ):
        link, slug, raw_name, raw_pos = m.group(1), m.group(2), m.group(3), m.group(4)
        name = clean_text(raw_name)
        pos = clean_text(raw_pos)
        if "board member" in pos.lower():
            continue
        if is_demo_or_invalid_name(name):
            continue
        spec = re.sub(r"^Consultant\s+", "", pos, flags=re.I).strip() or pos or "Consultant"
        docs.append(
            make_doc(
                doc_id=f"dhl:{slug}",
                hospital_id="doctors-hospital-lahore",
                name=name,
                role=pos or "Consultant",
                specialty=spec,
                department=spec,
                city="Lahore",
                branch="Doctors Hospital & Medical Centre (Johar Town)",
                clinic_location="152-G/1 Canal Bank, Johar Town, Lahore",
                contact_phone="+92-42-111-223-377",
                official_profile_url=link,
                appointment_url=url,
                source_name="Doctors Hospital Lahore Official Directory",
                source_url=url,
            )
        )
    return docs


def import_nhmc() -> list[dict[str, Any]]:
    url = "https://nationalhospital.org/Doctors"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<h4[^>]*class="item-title"[^>]*>\s*<a[^>]+href="(/Doctors/Details/(\d+))"[^>]*>(.*?)</a>\s*</h4>\s*<p[^>]*class="designation"[^>]*>(.*?)</p>(?:\s*<div[^>]*class="item-degree"[^>]*>(.*?)</div>)?',
        r.text,
        re.S | re.I,
    ):
        rel, d_id, raw_name, raw_spec, raw_deg = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5) or ""
        name = clean_text(raw_name)
        if "(late)" in name.lower():
            continue
        if is_demo_or_invalid_name(name):
            continue
        spec = clean_text(raw_spec) or "Consultant"
        quals = clean_text(raw_deg) or None
        full_url = f"https://nationalhospital.org{rel}"
        docs.append(
            make_doc(
                doc_id=f"nhmc:{d_id}",
                hospital_id="nhmc-lahore",
                name=name,
                specialty=spec,
                department=spec,
                qualifications=quals,
                city="Lahore",
                branch="National Hospital & Medical Centre (DHA Phase 1)",
                clinic_location="132/3, L-Block, DHA Phase 1, Lahore",
                contact_phone="+92-42-111-171-819",
                official_profile_url=full_url,
                appointment_url=url,
                source_name="NHMC Lahore Official Doctors Directory",
                source_url=url,
            )
        )
    return docs


def _fetch_hmc_detail(d_id: str) -> Optional[dict[str, Any]]:
    url = f"https://www.hmckp.gov.pk/Doctor_Detail/{d_id}"
    try:
        r = requests.get(url, headers=HEADERS, timeout=12, verify=False)
        if r.status_code != 200:
            return None
        m = re.search(r"<h3>\s*((?:Prof\.?\s*)?Dr\.?\s*[^<]{3,80})</h3>\s*(?:<span>(.*?)</span>)?\s*(?:<p>(.*?)</p>)?", r.text, re.S | re.I)
        if not m:
            return None
        name = clean_text(m.group(1))
        role = clean_text(m.group(2) or m.group(3) or "") or "Faculty"
        if is_demo_or_invalid_name(name):
            return None
        # Department if present
        dept_m = re.search(r'Department\s*:?\s*</(?:dt|strong|span|b)>\s*<(?:dd|span|p)[^>]*>(.*?)</', r.text, re.S | re.I)
        spec = clean_text(dept_m.group(1)) if dept_m else "Clinical Medicine"
        if len(spec) > 60:
            spec = "Clinical Medicine"
        return make_doc(
            doc_id=f"hmc:{d_id}",
            hospital_id="hmc-peshawar",
            name=name,
            role=role[:80],
            specialty=spec,
            department=spec,
            city="Peshawar",
            branch="Hayatabad Medical Complex (Phase IV)",
            clinic_location="Phase IV, Hayatabad, Peshawar",
            contact_phone="+92-91-9217140",
            official_profile_url=url,
            appointment_url="https://www.hmckp.gov.pk/",
            source_name="HMC Peshawar Official Doctor Profiles",
            source_url=url,
        )
    except Exception:
        return None


def import_hmc() -> list[dict[str, Any]]:
    r = requests.get("https://www.hmckp.gov.pk/", headers=HEADERS, timeout=15, verify=False)
    ids = sorted(set(re.findall(r"/Doctor_Detail/(\d+)", r.text)))
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for res in pool.map(_fetch_hmc_detail, ids):
            if res:
                docs.append(res)
    return docs


def import_kth() -> list[dict[str, Any]]:
    rs = requests.get("https://kth.edu.pk/wp-sitemap-posts-thsn-team-member-1.xml", headers=HEADERS, timeout=15, verify=False)
    urls = re.findall(r"<loc>(.*?)</loc>", rs.text, re.I)
    docs: list[dict[str, Any]] = []
    for u in urls:
        try:
            r = requests.get(u, headers=HEADERS, timeout=12, verify=False)
            if r.status_code != 200:
                continue
            tm = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.S | re.I)
            name = clean_text(tm.group(1)).split("–")[0].split("-")[0].strip() if tm else ""
            if is_demo_or_invalid_name(name):
                continue
            name = re.sub(r"^Dr([A-Za-z])", r"Dr. \1", name)
            slug = u.rstrip("/").split("/")[-1]
            # Look for role/department in main body
            body = clean_text(r.text)
            role_m = re.search(r"(Professor|Associate Professor|Assistant Professor|Consultant|Medical Director|Hospital Director|HOD)", body, re.I)
            role = role_m.group(1) if role_m else "Faculty"
            docs.append(
                make_doc(
                    doc_id=f"kth:{slug}",
                    hospital_id="kth-peshawar",
                    name=name,
                    role=role,
                    specialty="Clinical Medicine",
                    city="Peshawar",
                    branch="Khyber Teaching Hospital (University Road)",
                    clinic_location="University Road, Peshawar",
                    contact_phone="+92-91-9224400",
                    official_profile_url=u,
                    appointment_url="https://kth.edu.pk/opd-list/",
                    source_name="KTH Peshawar Official Team Directory",
                    source_url=u,
                )
            )
        except Exception:
            continue
    return docs


def import_nich() -> list[dict[str, Any]]:
    """ONLY real clinical faculty from /faculty/ (NEVER medilink_doctor demo CPT)."""
    url = "https://nich.edu.pk/faculty/"
    r = requests.get(url, headers=HEADERS, timeout=25, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<h5[^>]*elementor-heading-title[^>]*>(.*?)</h5>.*?<p>\s*Designation:\s*(.*?)</p>\s*<p>\s*Department:\s*(.*?)</p>',
        r.text,
        re.S | re.I,
    ):
        name = clean_text(m.group(1))
        role = clean_text(m.group(2))
        dept = clean_text(m.group(3)) or "Paediatrics"
        if is_demo_or_invalid_name(name):
            continue
        docs.append(
            make_doc(
                doc_id=f"nich:{_slugify(name)}",
                hospital_id="nich-karachi",
                name=name,
                role=role or "Faculty",
                specialty=dept,
                department=dept,
                city="Karachi",
                branch="National Institute of Child Health (Rafiqui Shaheed Road)",
                clinic_location="Rafiqui H.J. Shaheed Road, Karachi",
                contact_phone="+92-21-99201261",
                official_profile_url=url,
                appointment_url="https://nich.edu.pk/specialized-clinic-schedule/",
                source_name="NICH Official Clinical Faculty Directory",
                source_url=url,
            )
        )
    return docs


def import_siut() -> list[dict[str, Any]]:
    url = "https://siut.org/our-team/head-of-departments"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<h3[^>]*dept-card-title[^>]*>(.*?)</h3>\s*<p[^>]*dept-card-desc[^>]*>(.*?)</p>',
        r.text,
        re.S | re.I,
    ):
        name = clean_text(m.group(1))
        desc = clean_text(m.group(2))
        if is_demo_or_invalid_name(name):
            continue
        spec = "Urology & Nephrology"
        sm = re.search(r"Head of\s+(.+)$", desc, re.I)
        if sm:
            spec = clean_text(sm.group(1))
        docs.append(
            make_doc(
                doc_id=f"siut:{_slugify(name)}",
                hospital_id="siut-karachi",
                name=name,
                role=desc or "Head of Department",
                specialty=spec,
                department=spec,
                city="Karachi",
                branch="SIUT Main Complex (Civil Hospital Road)",
                clinic_location="Dewan Farooq Medical Complex, Civil Hospital Road, Karachi",
                contact_phone="+92-21-99215752",
                official_profile_url=url,
                appointment_url="https://siut.org",
                source_name="SIUT Official Heads of Departments",
                source_url=url,
            )
        )
    return docs


def import_mth() -> list[dict[str, Any]]:
    url = "https://mth.org.pk/our-team"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'alt="((?:Prof\.?\s*)?Dr\.?\s*[^"]+)"[^>]*>.*?href="(https://mth\.org\.pk/our-team-detail/([^/"]+))"',
        r.text,
        re.S | re.I,
    ):
        name = clean_text(m.group(1))
        link = m.group(2)
        slug = m.group(3)
        if is_demo_or_invalid_name(name):
            continue
        docs.append(
            make_doc(
                doc_id=f"mth:{slug}",
                hospital_id="mth-faisalabad",
                name=name,
                specialty="Consultant",
                city="Faisalabad",
                branch="Madinah Teaching Hospital (Sargodha Road)",
                clinic_location="Sargodha Road, Faisalabad",
                contact_phone="+92-41-8869861",
                official_profile_url=link,
                appointment_url=url,
                source_name="Madinah Teaching Hospital Official Team Directory",
                source_url=url,
            )
        )
    return docs


def import_ssgth() -> list[dict[str, Any]]:
    url = "https://ssgth.gov.pk/our-team/"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<h4[^>]*desc_wrappper_title[^>]*>(.*?)</h4>\s*<p[^>]*subtitle[^>]*>(.*?)</p>.*?<div[^>]*class="desc"[^>]*>(.*?)</div>',
        r.text,
        re.S | re.I,
    ):
        name = clean_text(m.group(1))
        role = clean_text(m.group(2))
        spec = clean_text(m.group(3)) or "Clinical Medicine"
        if is_demo_or_invalid_name(name):
            continue
        docs.append(
            make_doc(
                doc_id=f"ssgth:{_slugify(name)}",
                hospital_id="ssgth-gilgit",
                name=name,
                role=role or "HOD",
                specialty=spec,
                department=spec,
                city="Gilgit",
                branch="SSGTH Gilgit",
                clinic_location="Hospital Road, Gilgit",
                contact_phone="+92-5811-920253",
                official_profile_url=url,
                appointment_url=url,
                source_name="SSGTH Official Heads of Departments",
                source_url=url,
            )
        )
    return docs


def import_bmch() -> list[dict[str, Any]]:
    docs: list[dict[str, Any]] = []
    # Check up to 10 pages of faculty archive
    for pg in range(1, 10):
        url = f"https://bmc.edu.pk/?post_type=faculty&paged={pg}" if pg > 1 else "https://bmc.edu.pk/?post_type=faculty"
        r = requests.get(url, headers=HEADERS, timeout=15, verify=False)
        if r.status_code != 200:
            break
        matches = list(
            re.finditer(
                r'<span[^>]*person__dept[^>]*>(.*?)</span>\s*<h3>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>\s*</h3>\s*(?:<p[^>]*person__rank[^>]*>(.*?)</p>)?\s*(?:<p[^>]*person__edu[^>]*>(.*?)</p>)?',
                r.text,
                re.S | re.I,
            )
        )
        if not matches:
            break
        for m in matches:
            dept = clean_text(m.group(1)) or "Clinical Medicine"
            link = m.group(2)
            name = clean_text(m.group(3))
            role = clean_text(m.group(4) or "") or "Faculty"
            edu = clean_text(m.group(5) or "") or None
            if is_demo_or_invalid_name(name):
                continue
            if any(bc in dept.lower() for bc in ("anatomy", "physiology", "biochemistry", "pharmacology", "forensic", "community medicine", "behavioral")):
                continue
            docs.append(
                make_doc(
                    doc_id=f"bmch:{_slugify(name)}",
                    hospital_id="bmch-quetta",
                    name=name,
                    role=role,
                    specialty=dept,
                    department=dept,
                    qualifications=edu,
                    city="Quetta",
                    branch="Bolan Medical Complex Hospital",
                    clinic_location="Brewery Road, Quetta, Balochistan",
                    contact_phone="+92-81-9213075",
                    official_profile_url=link,
                    appointment_url="https://bmc.edu.pk/?post_type=faculty",
                    source_name="BMC/BMCH Quetta Official Faculty Directory",
                    source_url=url,
                )
            )
        if f"paged={pg + 1}" not in r.text and f"page/{pg + 1}" not in r.text:
            break
    return docs


def import_jinnah_lahore() -> list[dict[str, Any]]:
    url = "https://aimc.edu.pk/faculty/"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<span[^>]*class="sub-text"[^>]*>(.*?)</span>\s*</div>\s*</div>\s*<div[^>]*wpb_text_column[^>]*>(.*?)</div>\s*</div>',
        r.text,
        re.S | re.I,
    ):
        name = clean_text(m.group(1))
        if is_demo_or_invalid_name(name) or not ("dr" in name.lower() or "prof" in name.lower()):
            continue
        ps = [clean_text(p) for p in re.findall(r"<p[^>]*>(.*?)</p>", m.group(2), re.S | re.I)]
        quals = ps[0] if ps and any(q in ps[0].upper() for q in ("MBBS", "FCPS", "FRCS", "MRCP", "MCPS", "MD", "MS")) else None
        role_txt = ps[1] if (quals and len(ps) > 1) else (ps[0] if not quals and ps else "Faculty")
        if role_txt and any(bc in role_txt.lower() for bc in ("anatomy", "physiology", "biochemistry", "pharmacology", "forensic", "community medicine")):
            continue
        spec = re.sub(r".*?Head of\s+", "", role_txt, flags=re.I).strip() or "Clinical Medicine"
        docs.append(
            make_doc(
                doc_id=f"jinnah-lhr:{_slugify(name)}",
                hospital_id="jinnah-lahore",
                name=name,
                role=role_txt[:90] or "Faculty",
                specialty=spec[:70],
                department=spec[:70],
                qualifications=quals,
                city="Lahore",
                branch="Jinnah Hospital / AIMC, Lahore",
                clinic_location="Usmani Road, Faisal Town, Lahore",
                contact_phone="+92-42-99231400",
                official_profile_url=url,
                appointment_url="https://aimc.edu.pk/opds/",
                source_name="AIMC / Jinnah Hospital Official Faculty Directory",
                source_url=url,
            )
        )
    return docs


def import_memon_hyd() -> list[dict[str, Any]]:
    base = "http://www.memoncharitablehospitalhyd.com/"
    r = requests.get(base, headers=HEADERS, timeout=15, verify=False)
    pages = sorted(set(re.findall(r'href="(speciality-[^"]+\.html)"', r.text, re.I)))
    docs: list[dict[str, Any]] = []
    for pg in pages:
        url = base + pg
        spec = pg.replace("speciality-", "").replace(".html", "").replace("-", " ").title()
        try:
            rp = requests.get(url, headers=HEADERS, timeout=12, verify=False)
            for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", rp.text, re.S | re.I):
                tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)
                if len(tds) < 4:
                    continue
                # Find td with Dr. name
                clean_tds = [clean_text(td) for td in tds]
                dr_idx = next((i for i, t in enumerate(clean_tds) if "dr." in t.lower() or "dr " in t.lower()), None)
                if dr_idx is None:
                    continue
                name = clean_tds[dr_idx]
                if is_demo_or_invalid_name(name):
                    continue
                day_txt = clean_tds[dr_idx + 1] if dr_idx + 1 < len(clean_tds) else ""
                time_txt = clean_tds[dr_idx + 2] if dr_idx + 2 < len(clean_tds) else ""
                slots = [{"clinic": f"{spec} OPD", "day": day_txt, "shift": "", "timings": time_txt}] if (day_txt or time_txt) else []
                docs.append(
                    make_doc(
                        doc_id=f"mch-hyd:{_slugify(name)}",
                        hospital_id="memon-charitable-hyderabad",
                        name=name,
                        specialty=spec,
                        department=spec,
                        city="Hyderabad",
                        branch="Memon Charitable Hospital, Hyderabad",
                        clinic_location="Memon Charitable Hospital, Hyderabad, Sindh",
                        schedule_slots=slots,
                        contact_phone="+92-22-2783496",
                        official_profile_url=url,
                        appointment_url=url,
                        source_name="Memon Charitable Hospital Hyderabad Official Directory",
                        source_url=url,
                    )
                )
        except Exception:
            continue
    return docs


def run_batch3() -> None:
    print("=== BATCH 3: REMAINING HOSPITALS + EXTRAS ===")
    enrich_maroof_taleeb()
    try:
        import_ittefaq_visiting()
    except Exception as exc:
        print(f"  -> Ittefaq+ ERROR: {exc}")

    jobs = [
        ("doctors-hospital-lahore", import_doctors_hospital_lahore, "https://doctorshospital.com.pk/our-doctor/", "https://doctorshospital.com.pk/our-doctor/"),
        ("nhmc-lahore", import_nhmc, "https://nationalhospital.org/Doctors", "https://nationalhospital.org/Doctors"),
        ("hmc-peshawar", import_hmc, "https://www.hmckp.gov.pk/", "https://www.hmckp.gov.pk/"),
        ("kth-peshawar", import_kth, "https://kth.edu.pk/opd-list/", "https://kth.edu.pk/opd-list/"),
        ("nich-karachi", import_nich, "https://nich.edu.pk/faculty/", "https://nich.edu.pk/specialized-clinic-schedule/"),
        ("siut-karachi", import_siut, "https://siut.org/our-team/head-of-departments", "https://siut.org"),
        ("mth-faisalabad", import_mth, "https://mth.org.pk/our-team", "https://mth.org.pk/our-team"),
        ("ssgth-gilgit", import_ssgth, "https://ssgth.gov.pk/our-team/", "https://ssgth.gov.pk/our-team/"),
        ("bmch-quetta", import_bmch, "https://bmc.edu.pk/?post_type=faculty", "https://bmc.edu.pk/?post_type=faculty"),
        ("jinnah-lahore", import_jinnah_lahore, "https://aimc.edu.pk/faculty/", "https://aimc.edu.pk/opds/"),
        ("memon-charitable-hyderabad", import_memon_hyd, "http://www.memoncharitablehospitalhyd.com/", "http://www.memoncharitablehospitalhyd.com/"),
    ]

    for hid, fn, dir_url, appt_url in jobs:
        try:
            docs = fn()
            if docs:
                stats = upsert_hospital_doctors(hid, docs, doctors_directory_url=dir_url, appointment_url=appt_url)
                print(f"  -> {hid}: {stats}")
                record_audit_entry(hid, {"status": "imported", "batch": 3, "stats": stats, "source": dir_url})
            else:
                record_audit_entry(hid, {"status": "empty", "batch": 3, "reason": "No clinical doctor records parsed.", "source": dir_url})
        except Exception as exc:
            print(f"  -> {hid} ERROR: {exc}")
            record_audit_entry(hid, {"status": "error", "batch": 3, "reason": str(exc), "source": dir_url})

    # Record factual reasons for remaining hospitals kept honestly at 0
    honest_zeros = {
        "jpmc-karachi": "Website redirects automated requests to a JS anti-bot browser-check challenge (respecting access restriction).",
        "indus-karachi": "Official domain indushospital.org.pk returned HTTP 502 Bad Gateway and indushealthnetwork.org closed the connection during audit.",
        "dhq-mirpur": "WordPress team CPT (zozo_team_member) contains unedited theme demo placeholder names (e.g., Dr. Jorge Carnival, Dr. Aimee Devlin) — intentionally excluded to avoid fake data.",
        "chk-karachi": "Official doctors.php lists administrative executives (Medical Superintendent, AMS, Director Finance, System Administrator) rather than a public clinical consultant OPD directory.",
        "holy-family-rawalpindi": "RMUR faculty directory (rmur.edu.pk/faculty/) lists university-wide faculty without attributing individual doctors to Holy Family Hospital vs Benazir Bhutto / DHQ Rawalpindi.",
        "isra-hyderabad": "Official university portal does not publish a structured hospital consultant directory.",
        "luh-hyderabad": "Official provincial hospital website publishes general OPD overview pages without an individual consultant directory.",
        "mayo-lahore": "Official hospital portal does not expose an individual doctor directory or public API.",
        "nishtar-multan": "Official university website (nmu.edu.pk) publishes notices/PDFs rather than a structured hospital consultant directory.",
        "sandeman-quetta": "Linked provincial health department portal (health.balochistan.gov.pk) covers provincial administration/BHMIS team, not hospital consultants.",
        "services-lahore": "Official provincial hospital website does not publish an individual doctor directory.",
        "siut-sukkur": "Shares siut.org domain which lists main Karachi Heads of Departments only; Sukkur satellite campus consultant listings are not separately published.",
    }
    for hid, reason in honest_zeros.items():
        record_audit_entry(hid, {"status": "unavailable", "batch": 3, "reason": reason})

    print("\n=== DB SUMMARY AFTER BATCH 3 ===")
    print_db_summary()


if __name__ == "__main__":
    run_batch3()
