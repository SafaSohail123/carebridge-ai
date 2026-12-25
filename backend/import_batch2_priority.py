"""Batch 2 importer — Priority Punjab, Islamabad & Balochistan hospitals.

Hospitals covered:
1. maroof-islamabad         (Maroof International Hospital — public API :3007/api/v1)
2. hameed-latif-lahore      (Hameed Latif Hospital — /hlh-doctors/ 172 consultants)
3. ittefaq-lahore           (Ittefaq Hospital — consultant.php + visitingconsultant.php)
4. aziz-fatimah-faisalabad  (Aziz Fatimah Hospital — /department/*/dr-* official pages)
5. ali-medical-islamabad    (Ali Medical Centre — /our-doctors/ cards)
6. qih-islamabad            (Quaid-e-Azam International Hospital — 42 department pages)
7. smbzan-icq-quetta        (SMBZAN Institute of Cardiology — /about/doctors/ + /opdsch/)
8. pims-islamabad           (PIMS — check department pages; audit honestly if none)
9. kulsum-islamabad         (Kulsum International Hospital — audit honestly)
"""

from __future__ import annotations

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


def _slugify(val: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", val.strip().lower()).strip("-")[:60]


def import_maroof() -> list[dict[str, Any]]:
    print("[Maroof] Fetching public API /website/doctor?noPagination=1...")
    url = "https://in.maroof.com.pk:3007/api/v1/website/doctor?noPagination=1"
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    payload = r.json()
    items = payload if isinstance(payload, list) else (payload.get("data") or payload.get("doctors") or [])
    docs: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        name = clean_text(item.get("name") or item.get("doctorName") or item.get("fullName"))
        if not name or is_demo_or_invalid_name(name):
            continue
        doc_id = str(item.get("id") or _slugify(name))
        spec = clean_text(item.get("speciality") or item.get("specialist") or item.get("department") or "Consultant")
        if isinstance(item.get("speciality"), dict):
            spec = clean_text(item["speciality"].get("name") or "Consultant")
        quals = clean_text(item.get("eduTagLine") or item.get("education") or item.get("qualification") or item.get("qualifications")) or None
        exp = clean_text(item.get("experience")) or None
        # Check optional timings/schedule fields
        slots: list[dict[str, str]] = []
        raw_sched = item.get("schedule") or item.get("timings") or item.get("opdTimings")
        if isinstance(raw_sched, list):
            for sc in raw_sched:
                if isinstance(sc, dict):
                    d_txt = clean_text(sc.get("day") or sc.get("days"))
                    t_txt = clean_text(sc.get("time") or sc.get("timing") or sc.get("timings"))
                    if d_txt or t_txt:
                        slots.append({"clinic": "Maroof OPD", "day": d_txt, "shift": "", "timings": t_txt})
        elif isinstance(raw_sched, str) and raw_sched.strip():
            slots.append({"clinic": "Maroof OPD", "day": "", "shift": "", "timings": clean_text(raw_sched)})

        fee = clean_text(str(item.get("fee"))) if item.get("fee") else None
        if fee and fee.isdigit():
            fee = f"PKR {fee}"

        docs.append(
            make_doc(
                doc_id=f"maroof:{doc_id}",
                hospital_id="maroof-islamabad",
                name=name,
                specialty=spec,
                qualifications=quals,
                experience=exp,
                published_fee=fee,
                city="Islamabad",
                branch="Maroof International Hospital (F-10 Markaz)",
                clinic_location="10th Avenue, F-10 Markaz, Islamabad",
                schedule_slots=slots,
                contact_phone="+92-51-111-644-911",
                official_profile_url=f"https://maroof.com.pk/doctor/{doc_id}",
                appointment_url="https://maroof.com.pk/our-doctors",
                source_name="Maroof International Hospital Official API",
                source_url="https://maroof.com.pk/our-doctors",
            )
        )
    print(f"[Maroof] Parsed {len(docs)} doctors.")
    return docs


def import_hameed_latif() -> list[dict[str, Any]]:
    print("[HLH] Fetching /hlh-doctors/ directory...")
    url = "https://www.hameedlatifhospital.com/hlh-doctors/"
    r = requests.get(url, headers=HEADERS, timeout=25, verify=False)
    r.raise_for_status()
    page = r.text

    # Build slug -> title/specialty/details from gallery cards
    docs: list[dict[str, Any]] = []
    # Match each gallery item-box that holds a PROFILE link to /doctors/<slug>/
    for m in re.finditer(
        r'<a[^>]+title="([^"]+)"[^>]+href="(https://www\.hameedlatifhospital\.com/doctors/([^/"]+)/)"[^>]*>PROFILE</a>',
        page,
        re.I,
    ):
        name = clean_text(m.group(1))
        link = m.group(2)
        slug = m.group(3)
        if not name or is_demo_or_invalid_name(name):
            continue
        # Look backwards up to 1400 chars for specialty & qualification in card
        start = max(0, m.start() - 1400)
        ctx = page[start : m.start()]
        # Last <p> or <h4> or category class in ctx
        ps = [clean_text(p) for p in re.findall(r"<p[^>]*>(.*?)</p>", ctx, re.S | re.I)]
        spec = "Consultant"
        quals = None
        for p in reversed(ps):
            if not p or len(p) > 120:
                continue
            if any(q in p.upper() for q in ("MBBS", "FCPS", "FRCS", "MRCP", "MCPS", "BDS", "MD", "MS")):
                if not quals:
                    quals = p
            elif spec == "Consultant" and len(p) >= 4:
                spec = p
        docs.append(
            make_doc(
                doc_id=f"hlh:{slug}",
                hospital_id="hameed-latif-lahore",
                name=name,
                specialty=spec,
                qualifications=quals,
                city="Lahore",
                branch="Hameed Latif Hospital (Garden Town)",
                clinic_location="14-Abu Bakar Block, New Garden Town, Lahore",
                contact_phone="+92-42-111-000-043",
                official_profile_url=link,
                appointment_url="https://www.hameedlatifhospital.com/hlh-doctors/",
                source_name="Hameed Latif Hospital Official Doctors Directory",
                source_url=url,
            )
        )
    print(f"[HLH] Parsed {len(docs)} doctors.")
    return docs


def _parse_ittefaq_page(url: str, role_label: str) -> list[dict[str, Any]]:
    r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    page = r.text
    docs: list[dict[str, Any]] = []

    # Track current specialty heading (<h3 class="...title...">)
    tokens = re.split(r'(<h3[^>]*>.*?</h3>)', page, flags=re.S | re.I)
    cur_spec = "Consultant"
    for tok in tokens:
        if tok.lower().startswith("<h3"):
            heading = clean_text(tok)
            if heading and len(heading) < 80 and "ittefaq" not in heading.lower():
                cur_spec = heading
            continue
        for card in re.findall(r'<div[^>]*class="[^"]*col-sm-[346][^"]*"[^>]*>(.*?)</div>', tok, re.S | re.I):
            h4_m = re.search(r"<h4[^>]*>(.*?)</h4>", card, re.S | re.I)
            if not h4_m:
                continue
            name = clean_text(h4_m.group(1))
            if not name or is_demo_or_invalid_name(name):
                continue
            p_m = re.search(r"<p[^>]*>(.*?)</p>", card, re.S | re.I)
            p_lines = [clean_text(x) for x in re.split(r"<br\s*/?>", p_m.group(1), flags=re.I) if clean_text(x)] if p_m else []
            quals = None
            role = role_label
            spec = cur_spec
            if p_lines:
                first = p_lines[0]
                if any(q in first.upper() for q in ("MBBS", "FCPS", "FRCS", "MRCP", "MCPS", "DTCD", "MD", "MS", "BDS", "DGO", "DCH", "FACS")):
                    quals = first
                    if len(p_lines) > 1:
                        role = "; ".join(p_lines[1:3])[:120]
                else:
                    role = "; ".join(p_lines[:2])[:120]
            docs.append(
                make_doc(
                    doc_id=f"ittefaq:{_slugify(name)}",
                    hospital_id="ittefaq-lahore",
                    name=name,
                    role=role,
                    specialty=spec,
                    department=cur_spec,
                    qualifications=quals,
                    city="Lahore",
                    branch="Ittefaq Hospital (Model Town)",
                    clinic_location="Near H-Block, Model Town, Lahore",
                    contact_phone="+92-42-111-770-000",
                    official_profile_url=url,
                    appointment_url="https://www.ittefaqhospital.com/consultant.php",
                    source_name="Ittefaq Hospital Official Consultants Directory",
                    source_url=url,
                )
            )
    return docs


def import_ittefaq() -> list[dict[str, Any]]:
    print("[Ittefaq] Fetching consultant.php & visitingconsultant.php...")
    d1 = _parse_ittefaq_page("https://www.ittefaqhospital.com/consultant.php", "Consultant")
    d2 = _parse_ittefaq_page("https://www.ittefaqhospital.com/visitingconsultant.php", "Visiting Consultant")
    print(f"[Ittefaq] Parsed {len(d1)} regular + {len(d2)} visiting consultants.")
    return d1 + d2


def import_aziz_fatimah() -> list[dict[str, Any]]:
    print("[AFH] Extracting doctor links from official navigation menu...")
    r = requests.get("https://afh.com.pk/", headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    links = sorted(
        set(
            re.findall(
                r'href="(https://afh\.com\.pk/department/([^/"]+)/([^/"]+)/)"[^>]*>([^<]+)</a>',
                r.text,
                re.I,
            )
        )
    )
    docs: list[dict[str, Any]] = []
    for url, dept_slug, doc_slug, raw_name in links:
        name = clean_text(raw_name)
        if not name or ("dr" not in name.lower() and "prof" not in name.lower()):
            continue
        if is_demo_or_invalid_name(name):
            continue
        spec = dept_slug.replace("-", " ").title()
        docs.append(
            make_doc(
                doc_id=f"afh:{doc_slug}",
                hospital_id="aziz-fatimah-faisalabad",
                name=name,
                specialty=spec,
                department=spec,
                city="Faisalabad",
                branch="Aziz Fatimah Hospital (Gulistan Colony)",
                clinic_location="Main Sheikhupura Road, Gulistan Colony No. 2, Faisalabad",
                contact_phone="+92-41-8784905",
                official_profile_url=url,
                appointment_url="https://afh.com.pk/",
                source_name="Aziz Fatimah Hospital Official Directory",
                source_url=url,
            )
        )
    print(f"[AFH] Parsed {len(docs)} doctors.")
    return docs


def import_ali_medical() -> list[dict[str, Any]]:
    print("[AliMedical] Fetching /our-doctors/ cards...")
    url = "https://alimedical.org/our-doctors/"
    r = requests.get(url, headers=HEADERS, timeout=25, verify=False)
    r.raise_for_status()
    page = r.text
    docs: list[dict[str, Any]] = []
    for m in re.finditer(
        r'<a[^>]+itemprop="url"[^>]+href="(https://alimedical\.org/team-member/([^/"]+)/)"[^>]*>(.*?)</a>\s*</h5>(?:\s*<small[^>]*>(.*?)</(?:p|small)>)?',
        page,
        re.S | re.I,
    ):
        link, slug, raw_name, raw_spec = m.group(1), m.group(2), m.group(3), m.group(4) or ""
        name = clean_text(raw_name)
        if is_demo_or_invalid_name(name):
            continue
        spec = clean_text(raw_spec) or "Consultant"
        spec_clean = re.sub(r"^Consultant\s+", "", spec, flags=re.I).strip() or spec
        # Check optional commented qualification right after
        seg = page[m.end() : m.end() + 300]
        qm = re.search(r"mkdf-team-position[^>]*>(.*?)</h6>", seg, re.S | re.I)
        quals = clean_text(qm.group(1)) if qm else None
        docs.append(
            make_doc(
                doc_id=f"alimedical:{slug}",
                hospital_id="ali-medical-islamabad",
                name=name,
                specialty=spec_clean,
                department=spec_clean,
                qualifications=quals or None,
                city="Islamabad",
                branch="Ali Medical Centre (F-8 Markaz)",
                clinic_location="Kohistan Road, F-8 Markaz, Islamabad",
                contact_phone="+92-51-8090200",
                official_profile_url=link,
                appointment_url=url,
                source_name="Ali Medical Centre Official Doctors Directory",
                source_url=url,
            )
        )
    print(f"[AliMedical] Parsed {len(docs)} doctors.")
    return docs


def _fetch_qih_dept(dept_path: str) -> list[dict[str, Any]]:
    url = f"https://www.qih.com.pk{dept_path}"
    try:
        r = requests.get(url, headers=HEADERS, timeout=15, verify=False)
        if r.status_code != 200:
            return []
        # Department heading
        h_m = re.search(r"<h[1-3][^>]*class=\"[^\"]*(?:title|heading)[^\"]*\"[^>]*>(.*?)</h[1-3]>", r.text, re.S | re.I)
        dept = clean_text(h_m.group(1)) if h_m else "Consultant"
        if dept.lower() in ("consultant", "consultants", "departments", "qih"):
            t_m = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.S | re.I)
            dept = clean_text(t_m.group(1)).split("|")[0].split("-")[0].strip() if t_m else "Consultant"
        if len(dept) > 70:
            dept = "Consultant"

        out: list[dict[str, Any]] = []
        for lm in re.finditer(
            r'href="(https://www\.qih\.com\.pk/consultant/consultants/([^/"]+))"[^>]*>(.*?)</a>',
            r.text,
            re.S | re.I,
        ):
            link, slug, raw_name = lm.group(1), lm.group(2), lm.group(3)
            name = clean_text(raw_name)
            name = re.sub(r"^Dr\.\s*Prof\.?\s*", "Prof. Dr. ", name, flags=re.I)
            if is_demo_or_invalid_name(name):
                continue
            out.append(
                make_doc(
                    doc_id=f"qih:{slug}",
                    hospital_id="qih-islamabad",
                    name=name,
                    specialty=dept,
                    department=dept,
                    city="Islamabad",
                    branch="Quaid-e-Azam International Hospital (G-8/3)",
                    clinic_location="Near Golra Mor, Peshawar Road, Sector G-8/3, Islamabad",
                    contact_phone="+92-51-8449100",
                    official_profile_url=link,
                    appointment_url="https://www.qih.com.pk/consultant",
                    source_name="QIH Official Consultants Directory",
                    source_url=url,
                )
            )
        return out
    except Exception:
        return []


def import_qih() -> list[dict[str, Any]]:
    print("[QIH] Fetching 42 department pages from /consultant...")
    r = requests.get("https://www.qih.com.pk/consultant", headers=HEADERS, timeout=20, verify=False)
    r.raise_for_status()
    depts = sorted(set(re.findall(r"/consultant/departments/\d+", r.text)))
    print(f"[QIH] Found {len(depts)} departments.")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(_fetch_qih_dept, d) for d in depts]
        for fut in as_completed(futs):
            docs.extend(fut.result())
    print(f"[QIH] Parsed {len(docs)} consultant entries.")
    return docs


def import_smbzan() -> list[dict[str, Any]]:
    print("[SMBZAN] Fetching /about/doctors/ & /opdsch/...")
    rd = requests.get("https://smbzanicq.gob.pk/about/doctors/", headers=HEADERS, timeout=20, verify=False)
    rd.raise_for_status()
    by_norm: dict[str, dict[str, Any]] = {}

    for m in re.finditer(
        r'bt_bb_headline_superheadline">(.*?)</span>.*?<span><u>(.*?)</u></span>.*?bt_bb_headline_subheadline">(.*?)</div>',
        rd.text,
        re.S | re.I,
    ):
        role = clean_text(m.group(1))
        name = clean_text(m.group(2))
        spec = clean_text(m.group(3)) or "Cardiology"
        if not name or is_demo_or_invalid_name(name):
            continue
        by_norm[normalize_name(name)] = {
            "name": name,
            "role": role or "Consultant",
            "specialty": spec,
            "slots": [],
        }

    # Merge Monday–Saturday OPD schedule table
    ro = requests.get("https://smbzanicq.gob.pk/opdsch/", headers=HEADERS, timeout=20, verify=False)
    if ro.status_code == 200:
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", ro.text, re.S | re.I):
            tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)
            if len(tds) < 2:
                continue
            day_txt = clean_text(tds[0])
            if not any(d in day_txt.lower() for d in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday")):
                continue
            for idx, td_html in enumerate(tds[1:], start=1):
                clinic_label = f"OPD-{idx}"
                for pm in re.findall(r"<p[^>]*>(.*?)</p>", td_html, re.S | re.I):
                    p_txt = clean_text(pm)
                    if not p_txt or "dr." not in p_txt.lower():
                        continue
                    nm_m = re.match(r"((?:Prof\.?\s*)?Dr\.?\s*[A-Za-z.\-'\s]+?)(?:\s*\(([^)]*)\)|$)", p_txt)
                    if not nm_m:
                        continue
                    name = clean_text(nm_m.group(1))
                    role_spec = clean_text(nm_m.group(2) or "")
                    if not name or is_demo_or_invalid_name(name):
                        continue
                    nkey = normalize_name(name)
                    if nkey not in by_norm:
                        spec = "Cardiac Surgery" if "surg" in role_spec.lower() else "Cardiology"
                        by_norm[nkey] = {"name": name, "role": role_spec or "Consultant", "specialty": spec, "slots": []}
                    by_norm[nkey]["slots"].append({"clinic": clinic_label, "day": day_txt, "shift": "Morning OPD", "timings": "Check hospital OPD timing"})

    docs = [
        make_doc(
            doc_id=f"smbzan:{_slugify(v['name'])}",
            hospital_id="smbzan-icq-quetta",
            name=v["name"],
            role=v["role"],
            specialty=v["specialty"],
            department=v["specialty"],
            city="Quetta",
            branch="SMBZAN Institute of Cardiology, Quetta",
            clinic_location="Eastern Bypass, Quetta, Balochistan",
            schedule_slots=v["slots"],
            contact_phone="+92-81-9211622",
            official_profile_url="https://smbzanicq.gob.pk/about/doctors/",
            appointment_url="https://smbzanicq.gob.pk/opdsch/",
            source_name="SMBZAN ICQ Official Doctors & OPD Schedule",
            source_url="https://smbzanicq.gob.pk/about/doctors/",
        )
        for v in by_norm.values()
    ]
    print(f"[SMBZAN] Parsed {len(docs)} doctors ({sum(1 for d in docs if d['consultation_schedule_json'])} with OPD days).")
    return docs


def run_batch2() -> None:
    print("=== BATCH 2: PRIORITY PUNJAB, ISLAMABAD & BALOCHISTAN HOSPITALS ===")

    jobs = [
        ("maroof-islamabad", import_maroof, "https://maroof.com.pk/our-doctors", "https://maroof.com.pk/our-doctors"),
        ("hameed-latif-lahore", import_hameed_latif, "https://www.hameedlatifhospital.com/hlh-doctors/", "https://www.hameedlatifhospital.com/hlh-doctors/"),
        ("ittefaq-lahore", import_ittefaq, "https://www.ittefaqhospital.com/consultant.php", "https://www.ittefaqhospital.com/consultant.php"),
        ("aziz-fatimah-faisalabad", import_aziz_fatimah, "https://afh.com.pk/", "https://afh.com.pk/"),
        ("ali-medical-islamabad", import_ali_medical, "https://alimedical.org/our-doctors/", "https://alimedical.org/our-doctors/"),
        ("qih-islamabad", import_qih, "https://www.qih.com.pk/consultant", "https://www.qih.com.pk/consultant"),
        ("smbzan-icq-quetta", import_smbzan, "https://smbzanicq.gob.pk/about/doctors/", "https://smbzanicq.gob.pk/opdsch/"),
    ]

    for hid, fn, dir_url, appt_url in jobs:
        try:
            docs = fn()
            if docs:
                stats = upsert_hospital_doctors(hid, docs, doctors_directory_url=dir_url, appointment_url=appt_url)
                print(f"  -> {hid} upsert:", stats)
                record_audit_entry(hid, {"status": "imported", "batch": 2, "stats": stats, "source": dir_url})
            else:
                record_audit_entry(hid, {"status": "empty", "batch": 2, "reason": "No doctor entries parsed from official page.", "source": dir_url})
        except Exception as exc:
            print(f"  -> {hid} ERROR: {exc}")
            record_audit_entry(hid, {"status": "error", "batch": 2, "reason": str(exc), "source": dir_url})

    # Audit PIMS & Kulsum honestly
    record_audit_entry(
        "pims-islamabad",
        {
            "status": "unavailable",
            "batch": 2,
            "reason": "Official government website (pims.gov.pk) publishes department/service pages and tenders, but no structured individual doctor directory.",
            "source": "https://www.pims.gov.pk/",
        },
    )
    record_audit_entry(
        "kulsum-islamabad",
        {
            "status": "unavailable",
            "batch": 2,
            "reason": "Official website (kih.com.pk) publishes departments and management team pages only; no individual consultant directory is exposed in HTML, sitemap, or public API.",
            "source": "https://kih.com.pk/",
        },
    )

    print("\n=== DB SUMMARY AFTER BATCH 2 ===")
    print_db_summary()


if __name__ == "__main__":
    run_batch2()
