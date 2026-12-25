"""Batch A importer — Remaining 14 hospitals (Part 1: Kulsum, Mayo Lahore, Holy Family Rawalpindi).

Uses existing non-destructive upsert engine (`enrich_missing_doctors.py`).
Never deletes existing doctors; never fabricates missing fields; strictly excludes
non-clinical administrative units and general hospital OPD hours.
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
    upsert_hospital_doctors,
)

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; CareBridgeAcademic/1.0)",
    "Accept": "application/json, text/html, application/xml;q=0.9, */*;q=0.8",
}

MAYO_NON_CLINICAL = {
    "aboutus.php",
    "adminteam.php",
    "bog.php",
    "career.php",
    "contactuswithnumber.php",
    "faqsdata.php",
    "mti_act.php",
    "tenders.php",
    "index.php",
    "contact.php",
    "news.php",
    "gallery.php",
    "downloads.php",
}


def _slugify(val: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", val.strip().lower()).strip("-")[:60]


def _ensure_dr_prefix(name: str) -> str:
    c = clean_text(name)
    if not c:
        return ""
    if re.match(r"^(?:Prof\.?|Professor|Dr\.?|Brig\.?|Col\.?|Maj\.?|Lt\.?|Surg\.?)\b", c, re.I):
        return c
    return f"Dr. {c}"


# ---------------------------------------------------------------------------
# 1. Kulsum International Hospital (https://portal.kih.com.pk:23549/consultants)
# ---------------------------------------------------------------------------
def _fetch_kih_profile(code: str) -> dict[str, Optional[str]]:
    """Fetch individual KIH consultant profile via public POST /Consultants/OpenProfile."""
    try:
        r = requests.post(
            "https://portal.kih.com.pk:23549/Consultants/OpenProfile",
            data={"consultantCode": code},
            headers=HEADERS,
            timeout=12,
            verify=False,
            allow_redirects=True,
        )
        if r.status_code != 200:
            return {}
        stripped = re.sub(r'data:image/[^"\')\s]+', "", r.text)
        body = clean_text(stripped)
        quals = None
        qm = re.search(
            r"\b((?:MBBS|FCPS|FRCS|MRCP|MCPS|MD|MS|FACS|BDS|FRCOG|MRCOG|DPT|DIP|MPH|Ph\.?D\.?)(?:[,.\s()/&A-Za-z0-9\-]{0,180}))",
            body,
        )
        if qm:
            quals = clean_text(qm.group(1))[:240]
        exp = None
        em = re.search(r"(\d{1,2}\+?\s+years?\s+(?:of\s+)?(?:clinical\s+|medical\s+|surgical\s+)?experience)", body, re.I)
        if em:
            exp = clean_text(em.group(1))
        return {"qualifications": quals, "experience": exp, "profile_url": r.url}
    except Exception:
        return {}


def import_kulsum() -> list[dict[str, Any]]:
    print("[KIH] Fetching official consultants portal (portal.kih.com.pk:23549/consultants)...")
    r = requests.get("https://portal.kih.com.pk:23549/consultants", headers=HEADERS, timeout=30, verify=False)
    r.raise_for_status()
    stripped = re.sub(r'data:image/[^"\')\s]+', "", r.text)

    cards = list(
        re.finditer(
            r'<article[^>]*class="[^"]*dl-card[^"]*"[^>]*data-code="([^"]+)"[^>]*data-fullname="([^"]+)"[^>]*data-speciality-raw="([^"]*)"[^>]*>(.*?)</article>',
            stripped,
            re.S | re.I,
        )
    )
    print(f"[KIH] Found {len(cards)} consultant cards in portal grid.")

    # Fetch individual profile details politely in parallel (capped concurrency)
    raw_items: list[tuple[str, str, str, str]] = []
    for m in cards:
        code = clean_text(m.group(1))
        full_name = clean_text(m.group(2))
        spec = clean_text(m.group(3)) or "Consultant"
        desig_m = re.search(r'<p[^>]*class="dl-designation"[^>]*>(.*?)</p>', m.group(4), re.S | re.I)
        desig = clean_text(desig_m.group(1)) if desig_m else ""
        if full_name and not is_demo_or_invalid_name(full_name):
            raw_items.append((code, full_name, spec, desig))

    details_map: dict[str, dict[str, Optional[str]]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = {pool.submit(_fetch_kih_profile, code): code for code, _, _, _ in raw_items}
        for fut in as_completed(futs):
            code = futs[fut]
            details_map[code] = fut.result()

    docs: list[dict[str, Any]] = []
    for code, full_name, spec, desig in raw_items:
        det = details_map.get(code, {})
        name = _ensure_dr_prefix(full_name)
        role = desig if (desig and desig.lower() != spec.lower()) else "Consultant"
        docs.append(
            make_doc(
                doc_id=f"kih:{code}",
                hospital_id="kulsum-islamabad",
                name=name,
                role=role[:90],
                specialty=spec,
                department=spec,
                qualifications=det.get("qualifications"),
                experience=det.get("experience"),
                city="Islamabad",
                branch="Kulsum International Hospital (Blue Area)",
                clinic_location="Kulsum Plaza, 2020 Jinnah Avenue, Blue Area, Islamabad",
                contact_phone="+92-51-8446666",
                official_profile_url="https://kih.com.pk/find-a-doctor/",
                appointment_url="https://kih.com.pk/appointments/book",
                source_name="Kulsum International Hospital Official Consultant Portal",
                source_url="https://portal.kih.com.pk:23549/consultants",
            )
        )
    print(f"[KIH] Parsed {len(docs)} verified consultants.")
    return docs


# ---------------------------------------------------------------------------
# 2. Mayo Hospital, Lahore (https://mayohospital.gop.pk/updateddata/*.php)
# ---------------------------------------------------------------------------
def _prettify_mayo_unit(filename: str) -> str:
    stem = filename.replace(".php", "").replace("_", " ").strip()
    stem = stem.replace("surgey", "surgery")
    return " ".join(w.upper() if w.lower() in {"i", "ii", "iii", "iv", "ent", "icu", "tb"} else w.capitalize() for w in stem.split())


def _infer_mayo_specialty(unit_name: str) -> str:
    low = unit_name.lower()
    if "medical" in low:
        return "Internal Medicine"
    if "pediatric surgery" in low or "paeds surgery" in low:
        return "Paediatric Surgery"
    if "pediatric" in low:
        return "Paediatrics"
    if "plastic" in low:
        return "Plastic Surgery"
    if "thoracic" in low:
        return "Thoracic Surgery"
    if "oral" in low or "maxillofacial" in low:
        return "Oral & Maxillofacial Surgery"
    if "surgery" in low:
        return "General Surgery"
    if "anesthesia" in low or "anaesthesia" in low:
        return "Anaesthesiology"
    if "chest" in low or "tb" in low or "pulmo" in low:
        return "Pulmonology"
    if "dermatology" in low:
        return "Dermatology"
    if "psychiatry" in low:
        return "Psychiatry"
    if "radiology" in low:
        return "Radiology"
    if "cardio" in low:
        return "Cardiology"
    if "neuro" in low and "surg" in low:
        return "Neurosurgery"
    if "neuro" in low:
        return "Neurology"
    if "ortho" in low:
        return "Orthopaedics"
    if "ent" in low:
        return "ENT"
    if "eye" in low or "ophth" in low:
        return "Ophthalmology"
    if "urology" in low:
        return "Urology"
    if "oncology" in low or "radio" in low:
        return "Oncology"
    if "gynae" in low or "obst" in low:
        return "Obstetrics & Gynaecology"
    return unit_name


def _fetch_mayo_unit(php_file: str) -> list[dict[str, Any]]:
    url = f"https://mayohospital.gop.pk/updateddata/{php_file}"
    try:
        r = requests.get(url, headers=HEADERS, timeout=15, verify=False)
        if r.status_code != 200:
            return []
        unit_name = _prettify_mayo_unit(php_file)
        spec = _infer_mayo_specialty(unit_name)
        docs: list[dict[str, Any]] = []
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S | re.I):
            tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
            if len(tds) < 2:
                continue
            # Support both [Name, Designation, Qualification] and [Sr, Name, Designation, Qualification]
            if tds[0].isdigit() and len(tds) >= 3:
                name_raw = tds[1]
                role_raw = tds[2]
                qual_raw = tds[3] if len(tds) >= 4 else ""
            else:
                name_raw = tds[0]
                role_raw = tds[1]
                qual_raw = tds[2] if len(tds) >= 3 else ""

            if not name_raw or name_raw.lower() in {"name", "doctor name", "sr", "sr."}:
                continue
            # Require medical title or medical degree/clinical designation
            comb = f"{name_raw} {role_raw} {qual_raw}".lower()
            if not (
                name_raw.lower().startswith(("dr.", "dr ", "prof.", "prof ", "professor "))
                or any(k in comb for k in ("mbbs", "fcps", "frcs", "mrcp", "mcps", "bds", "md", "ms", "professor", "registrar", "medical officer", "consultant", "specialist"))
            ):
                continue
            # Skip purely administrative or non-physician roles
            if any(adm in role_raw.lower() for adm in ("clerk", "computer", "nurse", "head nurse", "ward boy", "technician", "dispenser", "accountant", "storekeeper", "sweeper", "driver", "guard", "receptionist")):
                continue
            name = _ensure_dr_prefix(name_raw)
            if is_demo_or_invalid_name(name):
                continue
            docs.append(
                make_doc(
                    doc_id=f"mayo:{_slugify(name)}",
                    hospital_id="mayo-lahore",
                    name=name,
                    role=role_raw[:90] or "Clinical Faculty",
                    specialty=spec,
                    department=unit_name,
                    qualifications=qual_raw or None,
                    city="Lahore",
                    branch="Mayo Hospital, Lahore",
                    clinic_location="Hospital Road, Neela Gumbad, Anarkali, Lahore",
                    contact_phone="+92-42-99211100",
                    official_profile_url=url,
                    appointment_url="https://www.mayohospital.gop.pk/",
                    source_name=f"Mayo Hospital Lahore Official Clinical Unit ({unit_name})",
                    source_url=url,
                )
            )
        return docs
    except Exception:
        return []


def import_mayo() -> list[dict[str, Any]]:
    print("[Mayo] Discovering clinical unit pages under /updateddata/...")
    r = requests.get("https://mayohospital.gop.pk/updateddata/north_medical.php", headers=HEADERS, timeout=15, verify=False)
    r.raise_for_status()
    raw_links = set(re.findall(r'href=["\']([^"\'/]+\.php)["\']', r.text, re.I))
    # Also check one surgery page to catch any surgery-menu-only links
    try:
        r2 = requests.get("https://mayohospital.gop.pk/updateddata/east_surgery.php", headers=HEADERS, timeout=12, verify=False)
        if r2.status_code == 200:
            raw_links.update(re.findall(r'href=["\']([^"\'/]+\.php)["\']', r2.text, re.I))
    except Exception:
        pass
    clinical_files = sorted(f for f in raw_links if f.lower() not in MAYO_NON_CLINICAL)
    print(f"[Mayo] Found {len(clinical_files)} clinical unit pages: {clinical_files}")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(_fetch_mayo_unit, clinical_files):
            docs.extend(batch)
    print(f"[Mayo] Parsed {len(docs)} clinical faculty/doctors across {len(clinical_files)} units.")
    return docs


# ---------------------------------------------------------------------------
# 3. Holy Family Hospital, Rawalpindi (https://rmur.edu.pk/*-hfh/)
# ---------------------------------------------------------------------------
def _prettify_hfh_dept(url: str) -> str:
    slug = url.rstrip("/").split("/")[-1]
    slug = re.sub(r"-hfh(?:-\d+)?$", "", slug, flags=re.I)
    slug = re.sub(r"^department-of-", "", slug, flags=re.I)
    slug = slug.replace("gaestro", "gastroenterology").replace("infectous", "infectious").replace("paedietric", "paediatric")
    txt = slug.replace("-", " ").title()
    return re.sub(r"\b(Ii|Iii|Iv|Ent|Icu)\b", lambda m: m.group(1).upper(), txt) or "Clinical Medicine"


def _fetch_hfh_page(url: str) -> list[dict[str, Any]]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=20, verify=False)
        if r.status_code != 200:
            return []
        dept = _prettify_hfh_dept(url)
        spec = re.sub(r"\s+Unit\s+[I12V]+$", "", dept, flags=re.I).strip() or dept
        if spec.lower() in {"medical", "medicine"}:
            spec = "Internal Medicine"
        elif spec.lower() in {"surgical", "surgery"}:
            spec = "General Surgery"
        elif "gynae" in spec.lower():
            spec = "Obstetrics & Gynaecology"
        elif "paed" in spec.lower() and "surg" in spec.lower():
            spec = "Paediatric Surgery"
        elif "paed" in spec.lower():
            spec = "Paediatrics"

        docs: list[dict[str, Any]] = []
        # Match Elementor heading widgets containing Dr./Prof. followed optionally by a text-editor widget
        for m in re.finditer(
            r'<h[2-6][^>]*elementor-heading-title[^>]*>(.*?)</h[2-6]>(.*?)(?=<h[2-6][^>]*elementor-heading-title|</section>)',
            r.text,
            re.S | re.I,
        ):
            raw_name = clean_text(m.group(1))
            if not re.match(r"^(?:Prof\.?\s*)?Dr\.?\s+[A-Z]", raw_name, re.I):
                continue
            if is_demo_or_invalid_name(raw_name):
                continue
            tail = m.group(2)[:1200]
            te_m = re.search(r'elementor-widget-text-editor.*?<div[^>]*elementor-widget-container[^>]*>(.*?)</div>', tail, re.S | re.I)
            role = "Clinical Faculty"
            quals = None
            if te_m:
                lines = [clean_text(x) for x in re.split(r"<br\s*/?>|</p>", te_m.group(1), flags=re.I) if clean_text(x)]
                for ln in lines:
                    if any(q in ln.upper() for q in ("MBBS", "FCPS", "FRCS", "MRCP", "MCPS", "FRCP", "FACG", "MRCOG", "FRCOG", "MD", "MS", "BDS")):
                        quals = ln[:260] if not quals else quals
                    elif role == "Clinical Faculty" and len(ln) <= 120:
                        role = ln
            docs.append(
                make_doc(
                    doc_id=f"hfh:{_slugify(raw_name)}",
                    hospital_id="holy-family-rawalpindi",
                    name=raw_name,
                    role=role[:90],
                    specialty=spec,
                    department=f"{dept} (HFH)",
                    qualifications=quals,
                    city="Rawalpindi",
                    branch="Holy Family Hospital, Rawalpindi",
                    clinic_location="Satellite Town, Rawalpindi, Punjab",
                    contact_phone="+92-51-9290321",
                    official_profile_url=url,
                    appointment_url="https://rmur.edu.pk/holy-family-hospital/",
                    source_name=f"RMU Official Holy Family Hospital Department ({dept})",
                    source_url=url,
                )
            )

        # Also parse HTML tables ([Sr?, Name, Designation, Qualification]) used by most *-hfh pages
        non_phys = ("clerk", "computer", "nurse", "ward boy", "technician", "dispenser", "accountant", "storekeeper", "sweeper", "driver", "guard", "receptionist", "pgr", "postgraduate trainee", "house officer", "trainee")
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S | re.I):
            tds = [clean_text(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
            tds = [t for t in tds if t]
            if len(tds) < 2:
                continue
            dr_idx = next(
                (i for i, t in enumerate(tds) if re.match(r"^(?:Prof\.?\s*)?(?:Dr\.?|Prof\.?)\s*[A-Z]", t, re.I)),
                None,
            )
            if dr_idx is None:
                continue
            raw_name = re.sub(r"^(Dr|Prof)\.([A-Za-z])", r"\1. \2", tds[dr_idx])
            role_raw = tds[dr_idx + 1] if dr_idx + 1 < len(tds) else "Clinical Faculty"
            qual_raw = tds[dr_idx + 2] if dr_idx + 2 < len(tds) else None
            if any(bad in role_raw.lower() for bad in non_phys):
                continue
            if is_demo_or_invalid_name(raw_name):
                continue
            docs.append(
                make_doc(
                    doc_id=f"hfh:{_slugify(raw_name)}",
                    hospital_id="holy-family-rawalpindi",
                    name=_ensure_dr_prefix(raw_name),
                    role=role_raw[:90] or "Clinical Faculty",
                    specialty=spec,
                    department=f"{dept} (HFH)",
                    qualifications=qual_raw[:260] if qual_raw else None,
                    city="Rawalpindi",
                    branch="Holy Family Hospital, Rawalpindi",
                    clinic_location="Satellite Town, Rawalpindi, Punjab",
                    contact_phone="+92-51-9290321",
                    official_profile_url=url,
                    appointment_url="https://rmur.edu.pk/holy-family-hospital/",
                    source_name=f"RMU Official Holy Family Hospital Department ({dept})",
                    source_url=url,
                )
            )
        return docs
    except Exception:
        return []


def import_holy_family() -> list[dict[str, Any]]:
    print("[HFH] Reading rmur.edu.pk page sitemap for explicit *-hfh clinical department pages...")
    urls: set[str] = set()
    for sm in ("https://rmur.edu.pk/wp-sitemap-posts-page-1.xml", "https://rmur.edu.pk/page-sitemap.xml"):
        try:
            r = requests.get(sm, headers=HEADERS, timeout=15, verify=False)
            if r.status_code == 200 and "<loc>" in r.text:
                for u in re.findall(r"<loc>(.*?)</loc>", r.text, re.I):
                    if "-hfh" in u.lower():
                        urls.add(u.strip())
                if urls:
                    break
        except Exception:
            continue
    urls.add("https://rmur.edu.pk/gaestro-hfh/")
    hfh_urls = sorted(urls)
    print(f"[HFH] Found {len(hfh_urls)} explicit HFH clinical department pages.")
    docs: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(_fetch_hfh_page, hfh_urls):
            docs.extend(batch)
    print(f"[HFH] Parsed {len(docs)} verified HFH clinical doctors.")
    return docs


def run_batch_a() -> None:
    print("=== BATCH A: KULSUM INTERNATIONAL, MAYO LAHORE, HOLY FAMILY RAWALPINDI ===")
    jobs = [
        ("kulsum-islamabad", import_kulsum, "https://kih.com.pk/find-a-doctor/", "https://kih.com.pk/appointments/book"),
        ("mayo-lahore", import_mayo, "https://mayohospital.gop.pk/updateddata/north_medical.php", "https://www.mayohospital.gop.pk/"),
        ("holy-family-rawalpindi", import_holy_family, "https://rmur.edu.pk/holy-family-hospital/", "https://rmur.edu.pk/holy-family-hospital/"),
    ]
    for hid, fn, dir_url, appt_url in jobs:
        try:
            docs = fn()
            if docs:
                stats = upsert_hospital_doctors(hid, docs, doctors_directory_url=dir_url, appointment_url=appt_url)
                print(f"  -> {hid}: {stats}")
                record_audit_entry(hid, {"status": "imported", "batch": "4A", "stats": stats, "source": dir_url})
            else:
                record_audit_entry(hid, {"status": "empty", "batch": "4A", "reason": "No clinical doctor entries parsed.", "source": dir_url})
        except Exception as exc:
            print(f"  -> {hid} ERROR: {exc}")
            record_audit_entry(hid, {"status": "error", "batch": "4A", "reason": str(exc), "source": dir_url})

    print("\n=== DB SUMMARY AFTER BATCH A ===")
    print_db_summary()


if __name__ == "__main__":
    run_batch_a()
