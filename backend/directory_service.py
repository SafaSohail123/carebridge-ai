"""Query layer for CareBridge's separate verified hospital & doctor SQLite database.

Reads from ``indexes/healthcare_directory.sqlite3``. Never touches the medicine
catalog database (``indexes/medicine_catalog.sqlite3``).
"""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any, Optional

from runtime_paths import get_directory_db_path, open_sqlite_readonly

ROOT = Path(__file__).resolve().parent
DIRECTORY_DB_PATH = ROOT / "indexes" / "healthcare_directory.sqlite3"

# Derived strictly from verified Pakistani cities already in healthcare_directory.sqlite3.
CITY_TO_PROVINCE: dict[str, str] = {
    "karachi": "Sindh",
    "hyderabad": "Sindh",
    "sukkur": "Sindh",
    "lahore": "Punjab",
    "faisalabad": "Punjab",
    "multan": "Punjab",
    "rawalpindi": "Punjab",
    "islamabad": "Islamabad Capital Territory",
    "peshawar": "Khyber Pakhtunkhwa",
    "quetta": "Balochistan",
    "gilgit": "Gilgit-Baltistan",
    "mirpur": "Azad Jammu & Kashmir",
}
DAY_ORDER: list[str] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
_DAY_LOOKUP: dict[str, str] = {d.lower(): d for d in DAY_ORDER}


def _province_for_city(city: str) -> Optional[str]:
    return CITY_TO_PROVINCE.get(city.strip().lower())


def _cities_for_province(province: str, all_cities: list[str]) -> list[str]:
    target = province.strip().lower()
    return [c for c in all_cities if (_province_for_city(c) or "").lower() == target]


def _normalize_day_token(raw: str) -> str:
    cleaned = raw.strip().lower()
    if cleaned in _DAY_LOOKUP:
        return _DAY_LOOKUP[cleaned]
    if len(cleaned) >= 3 and cleaned[:3] in _DAY_LOOKUP:
        return _DAY_LOOKUP[cleaned[:3]]
    return raw.strip()


def _resolve_directory_db_path() -> Path:
    return get_directory_db_path()


def _connect() -> sqlite3.Connection:
    target = _resolve_directory_db_path()
    if not target.exists():
        raise FileNotFoundError(
            "Healthcare directory database not found. Run backend/import_healthcare_directory.py first."
        )
    return open_sqlite_readonly(target)


def _parse_json_list(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        return [str(x) for x in val if x] if isinstance(val, list) else []
    except json.JSONDecodeError:
        return []


def _parse_schedule(raw: Optional[str]) -> list[dict[str, str]]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        if not isinstance(val, list):
            return []
        return [
            {
                "clinic": str(item.get("clinic", "")),
                "day": str(item.get("day", "")),
                "shift": str(item.get("shift", "")),
                "timings": str(item.get("timings", "")),
            }
            for item in val
            if isinstance(item, dict)
        ]
    except json.JSONDecodeError:
        return []


def _fts_query(q: str) -> str:
    tokens = [t for t in re.findall(r"[a-zA-Z0-9]+", q.strip()) if len(t) >= 2]
    if not tokens:
        return ""
    return " AND ".join(f'"{t}"*' for t in tokens[:6])


def _row_to_hospital(row: sqlite3.Row, doctor_count: int) -> dict[str, Any]:
    keys = row.keys()
    province = (
        str(row["province"])
        if "province" in keys and row["province"]
        else (_province_for_city(row["city"]) or "")
    )
    return {
        "id": row["id"],
        "name": row["name"],
        "province": province,
        "type": row["type"],
        "city": row["city"],
        "area": row["area"],
        "address": row["address"],
        "branches": _parse_json_list(row["branches_json"]),
        "departments": _parse_json_list(row["departments_json"]),
        "specialties": _parse_json_list(row["specialties_json"]),
        "services": _parse_json_list(row["services_json"]),
        "website": row["website"],
        "appointment_url": row["appointment_url"],
        "doctors_directory_url": row["doctors_directory_url"],
        "phone": row["phone"],
        "appointment_phone": row["appointment_phone"],
        "emergency_phone": row["emergency_phone"],
        "emergency_info": row["emergency_info"],
        "operating_hours": row["operating_hours"],
        "source_registry": row["source_registry"],
        "last_verified_date": row["last_verified_date"],
        "doctor_count": doctor_count,
    }


def _row_to_doctor(row: sqlite3.Row) -> dict[str, Any]:
    keys = row.keys()
    return {
        "id": row["id"],
        "hospital_id": row["hospital_id"],
        "hospital_name": row["hospital_name"],
        "hospital_address": row["hospital_address"],
        "name": row["name"],
        "role": row["role"],
        "specialty": row["specialty"],
        "sub_specialty": row["sub_specialty"],
        "department": row["department"],
        "qualifications": row["qualifications"],
        "experience": row["experience"] if "experience" in keys else None,
        "city": row["city"],
        "branch": row["branch"],
        "clinic_location": row["clinic_location"],
        "consultation_schedule": _parse_schedule(row["consultation_schedule_json"]),
        "consultation_days": row["consultation_days"],
        "consultation_timings": row["consultation_timings"],
        "published_fee": row["published_fee"],
        "contact_phone": row["contact_phone"],
        "official_profile_url": row["official_profile_url"],
        "appointment_url": row["appointment_url"],
        "source_name": row["source_name"],
        "source_url": row["source_url"],
        "last_verified_date": row["last_verified_date"],
    }


def get_directory_stats() -> dict[str, Any]:
    if not _resolve_directory_db_path().exists():
        return {
            "database_exists": False,
            "total_hospitals": 0,
            "total_doctors": 0,
            "doctors_with_schedule": 0,
            "by_hospital": [],
        }
    conn = _connect()
    try:
        total_hospitals = conn.execute("SELECT COUNT(*) FROM hospitals").fetchone()[0]
        total_doctors = conn.execute("SELECT COUNT(*) FROM doctors").fetchone()[0]
        with_schedule = conn.execute(
            "SELECT COUNT(*) FROM doctors WHERE consultation_schedule_json IS NOT NULL"
        ).fetchone()[0]
        by_hospital = [
            {"id": r["id"], "name": r["name"], "city": r["city"], "doctor_count": r["cnt"]}
            for r in conn.execute(
                """
                SELECT h.id, h.name, h.city, COUNT(d.id) AS cnt
                FROM hospitals h
                LEFT JOIN doctors d ON d.hospital_id = h.id
                GROUP BY h.id
                ORDER BY cnt DESC, h.name ASC
                """
            ).fetchall()
        ]
        return {
            "database_exists": True,
            "total_hospitals": total_hospitals,
            "total_doctors": total_doctors,
            "doctors_with_schedule": with_schedule,
            "by_hospital": by_hospital,
        }
    finally:
        conn.close()


def list_hospitals(
    q: str = "",
    province: Optional[str] = None,
    city: Optional[str] = None,
    area: Optional[str] = None,
    hospital_type: Optional[str] = None,
    specialty: Optional[str] = None,
    service: Optional[str] = None,
    sort_by: str = "default",
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    conn = _connect()
    try:
        rows = conn.execute(
            """
            SELECT h.*, COUNT(d.id) AS doctor_count
            FROM hospitals h
            LEFT JOIN doctors d ON d.hospital_id = h.id
            GROUP BY h.id
            ORDER BY
                CASE WHEN h.city = 'Karachi' THEN 0 ELSE 1 END,
                doctor_count DESC,
                h.name ASC
            """
        ).fetchall()

        all_items = [_row_to_hospital(r, int(r["doctor_count"])) for r in rows]
        total_indexed_doctors = sum(item["doctor_count"] for item in all_items)

        provinces = sorted({item["province"] for item in all_items if item["province"]})
        province_scoped = [
            i
            for i in all_items
            if not province or i["province"].lower() == province.strip().lower()
        ]
        cities = sorted({item["city"] for item in province_scoped})
        area_source = [
            i
            for i in province_scoped
            if not city or i["city"].lower() == city.strip().lower()
        ]
        areas = sorted({item["area"] for item in area_source})
        types = sorted({item["type"] for item in all_items})
        all_specs: set[str] = set()
        all_services: set[str] = set()
        for item in area_source:
            all_specs.update(item["specialties"])
        for item in all_items:
            all_services.update(item["services"])

        query = q.strip().lower()
        filtered: list[dict[str, Any]] = []
        for item in all_items:
            if query:
                haystack = " ".join(
                    [
                        item["name"],
                        item["province"],
                        item["city"],
                        item["area"],
                        item["address"],
                        " ".join(item["branches"]),
                        " ".join(item["departments"]),
                        " ".join(item["specialties"]),
                    ]
                ).lower()
                if query not in haystack:
                    continue
            if province and item["province"].lower() != province.strip().lower():
                continue
            if city and item["city"].lower() != city.strip().lower():
                continue
            if area and item["area"].lower() != area.strip().lower():
                continue
            if hospital_type and item["type"].lower() != hospital_type.strip().lower():
                continue
            if specialty and not any(s.lower() == specialty.strip().lower() for s in item["specialties"]):
                continue
            if service and not any(sv.lower() == service.strip().lower() for sv in item["services"]):
                continue
            filtered.append(item)

        if sort_by == "name_asc":
            filtered.sort(key=lambda item: item["name"].lower())
        elif sort_by == "name_desc":
            filtered.sort(key=lambda item: item["name"].lower(), reverse=True)
        elif sort_by == "doctors_desc":
            filtered.sort(key=lambda item: (-item["doctor_count"], item["name"].lower()))

        total = len(filtered)
        page_items = filtered[offset : offset + limit]

        return {
            "items": page_items,
            "total": total,
            "limit": limit,
            "offset": offset,
            "total_indexed_doctors": total_indexed_doctors,
            "filters": {
                "provinces": provinces,
                "cities": cities,
                "areas": areas,
                "types": types,
                "specialties": sorted(all_specs),
                "services": sorted(all_services),
            },
        }
    finally:
        conn.close()


def get_hospital_by_id(hospital_id: str) -> Optional[dict[str, Any]]:
    conn = _connect()
    try:
        row = conn.execute(
            """
            SELECT h.*, COUNT(d.id) AS doctor_count
            FROM hospitals h
            LEFT JOIN doctors d ON d.hospital_id = h.id
            WHERE h.id = ?
            GROUP BY h.id
            """,
            (hospital_id,),
        ).fetchone()
        if row is None:
            return None
        return _row_to_hospital(row, int(row["doctor_count"]))
    finally:
        conn.close()


def list_doctors(
    q: str = "",
    province: Optional[str] = None,
    city: Optional[str] = None,
    area: Optional[str] = None,
    hospital_id: Optional[str] = None,
    branch: Optional[str] = None,
    specialty: Optional[str] = None,
    consultation_type: Optional[str] = None,
    consultation_day: Optional[str] = None,
    has_schedule: Optional[bool] = None,
    sort_by: str = "default",
    limit: int = 24,
    offset: int = 0,
) -> dict[str, Any]:
    conn = _connect()
    try:
        all_city_rows = conn.execute("SELECT DISTINCT city FROM doctors ORDER BY city ASC").fetchall()
        all_doc_cities = [r["city"] for r in all_city_rows]
        provinces = sorted(
            {p for c in all_doc_cities if (p := _province_for_city(c)) is not None}
        )
        province_cities = (
            _cities_for_province(province, all_doc_cities) if province else all_doc_cities
        )

        where_clauses: list[str] = []
        params: list[Any] = []

        if province:
            if province_cities:
                placeholders = ", ".join("LOWER(?)" for _ in province_cities)
                where_clauses.append(f"LOWER(d.city) IN ({placeholders})")
                params.extend(province_cities)
            else:
                where_clauses.append("1 = 0")
        if city:
            where_clauses.append("LOWER(d.city) = LOWER(?)")
            params.append(city.strip())
        if hospital_id:
            where_clauses.append("d.hospital_id = ?")
            params.append(hospital_id.strip())
        if area:
            area_clean = area.strip()
            where_clauses.append(
                "(LOWER(h.area) = LOWER(?) OR LOWER(COALESCE(d.branch, '')) LIKE ?)"
            )
            params.extend([area_clean, f"%{area_clean.lower()}%"])
        if branch:
            where_clauses.append("LOWER(COALESCE(d.branch, '')) LIKE ?")
            params.append(f"%{branch.strip().lower()}%")
        if specialty:
            where_clauses.append(
                "(LOWER(d.specialty) = LOWER(?) OR LOWER(COALESCE(d.sub_specialty, '')) LIKE ?)"
            )
            params.append(specialty.strip())
            params.append(f"%{specialty.strip().lower()}%")
        if has_schedule is True or (
            consultation_type and consultation_type.strip().lower() == "in_person"
        ):
            where_clauses.append("d.consultation_schedule_json IS NOT NULL")
        elif consultation_type and consultation_type.strip().lower() != "in_person":
            # Only published in-person OPD schedules exist in the verified dataset.
            where_clauses.append("1 = 0")
        if consultation_day:
            day_token = _normalize_day_token(consultation_day)
            where_clauses.append(
                "(',' || REPLACE(COALESCE(d.consultation_days, ''), ' ', '') || ',') LIKE ?"
            )
            params.append(f"%,{day_token},%")

        query_text = q.strip()
        if query_text:
            fts_expr = _fts_query(query_text)
            if fts_expr:
                where_clauses.append(
                    "d.id IN (SELECT doctor_id FROM doctors_fts WHERE doctors_fts MATCH ?)"
                )
                params.append(fts_expr)
            else:
                like = f"%{query_text.lower()}%"
                where_clauses.append(
                    "(LOWER(d.name) LIKE ? OR LOWER(d.specialty) LIKE ? OR LOWER(h.name) LIKE ? OR LOWER(COALESCE(d.qualifications, '')) LIKE ?)"
                )
                params.extend([like, like, like, like])

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        if sort_by == "name_asc":
            order_sql = "d.normalized_name ASC"
        elif sort_by == "name_desc":
            order_sql = "d.normalized_name DESC"
        else:
            order_sql = (
                "CASE WHEN d.consultation_schedule_json IS NOT NULL THEN 0 ELSE 1 END, "
                "d.normalized_name ASC"
            )

        total = conn.execute(
            f"""
            SELECT COUNT(*)
            FROM doctors d
            JOIN hospitals h ON h.id = d.hospital_id
            {where_sql}
            """,
            params,
        ).fetchone()[0]

        rows = conn.execute(
            f"""
            SELECT d.*, h.name AS hospital_name, h.address AS hospital_address
            FROM doctors d
            JOIN hospitals h ON h.id = d.hospital_id
            {where_sql}
            ORDER BY {order_sql}
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        # Cascading scope for child filter options (province -> city -> hospital)
        scope_clauses: list[str] = []
        scope_params: list[Any] = []
        if province:
            if province_cities:
                placeholders = ", ".join("LOWER(?)" for _ in province_cities)
                scope_clauses.append(f"LOWER(d.city) IN ({placeholders})")
                scope_params.extend(province_cities)
            else:
                scope_clauses.append("1 = 0")
        if city:
            scope_clauses.append("LOWER(d.city) = LOWER(?)")
            scope_params.append(city.strip())

        hosp_where_sql = f"WHERE {' AND '.join(scope_clauses)}" if scope_clauses else ""
        # Match hospitals by province/city using doctor city or hospital city
        hosp_rows = conn.execute(
            f"""
            SELECT h.id, h.name, h.city, COUNT(d.id) AS cnt
            FROM hospitals h
            LEFT JOIN doctors d ON d.hospital_id = h.id
            {hosp_where_sql}
            GROUP BY h.id
            ORDER BY cnt DESC, h.name ASC
            """,
            scope_params,
        ).fetchall()
        # Keep hospitals even with 0 doctors when browsing all, or matching province/city
        if province or city:
            valid_hosp_cities = {c.lower() for c in province_cities}
            hosp_rows = [
                r
                for r in hosp_rows
                if r["cnt"] > 0
                or (
                    (not city or r["city"].lower() == city.strip().lower())
                    and (not province or r["city"].lower() in valid_hosp_cities)
                )
            ]

        full_scope_clauses = list(scope_clauses)
        full_scope_params = list(scope_params)
        if hospital_id:
            full_scope_clauses.append("d.hospital_id = ?")
            full_scope_params.append(hospital_id.strip())
        full_scope_where = (
            f"WHERE {' AND '.join(full_scope_clauses)}" if full_scope_clauses else ""
        )

        # Areas & branches within province + city + hospital scope
        branch_set: set[str] = set()
        area_set: set[str] = set()
        for r in conn.execute(
            f"""
            SELECT DISTINCT d.branch, h.area
            FROM doctors d
            JOIN hospitals h ON h.id = d.hospital_id
            {full_scope_where}
            """,
            full_scope_params,
        ).fetchall():
            if r["area"]:
                area_set.add(str(r["area"]).strip())
            if r["branch"]:
                for part in str(r["branch"]).split(";"):
                    cleaned = part.strip()
                    if cleaned:
                        branch_set.add(cleaned)
                        area_set.add(cleaned)

        spec_rows = conn.execute(
            f"""
            SELECT d.specialty, COUNT(*) AS cnt
            FROM doctors d
            {full_scope_where}
            GROUP BY d.specialty
            ORDER BY cnt DESC, d.specialty ASC
            """,
            full_scope_params,
        ).fetchall()
        specialties = [r["specialty"] for r in spec_rows]

        # Consultation types & days honestly derived from published schedules in scope
        sched_count = conn.execute(
            f"""
            SELECT COUNT(*)
            FROM doctors d
            {full_scope_where}
            {'AND' if full_scope_where else 'WHERE'} d.consultation_schedule_json IS NOT NULL
            """,
            full_scope_params,
        ).fetchone()[0]
        consultation_types = ["in_person"] if sched_count > 0 else []

        present_days: set[str] = set()
        for r in conn.execute(
            f"""
            SELECT DISTINCT d.consultation_days
            FROM doctors d
            {full_scope_where}
            {'AND' if full_scope_where else 'WHERE'} d.consultation_days IS NOT NULL AND d.consultation_days != ''
            """,
            full_scope_params,
        ).fetchall():
            for part in str(r["consultation_days"]).split(","):
                tok = _normalize_day_token(part)
                if tok in DAY_ORDER:
                    present_days.add(tok)
        consultation_days = [d for d in DAY_ORDER if d in present_days]

        return {
            "items": [_row_to_doctor(r) for r in rows],
            "total": int(total),
            "limit": limit,
            "offset": offset,
            "filters": {
                "provinces": provinces,
                "cities": province_cities,
                "areas": sorted(area_set),
                "hospitals": [
                    {
                        "id": r["id"],
                        "name": r["name"],
                        "city": r["city"],
                        "doctor_count": int(r["cnt"]),
                    }
                    for r in hosp_rows
                ],
                "branches": sorted(branch_set),
                "specialties": specialties,
                "consultation_types": consultation_types,
                "consultation_days": consultation_days,
            },
        }
    finally:
        conn.close()


def get_doctor_by_id(doctor_id: str) -> Optional[dict[str, Any]]:
    conn = _connect()
    try:
        row = conn.execute(
            """
            SELECT d.*, h.name AS hospital_name, h.address AS hospital_address
            FROM doctors d
            JOIN hospitals h ON h.id = d.hospital_id
            WHERE d.id = ?
            """,
            (doctor_id,),
        ).fetchone()
        if row is None:
            return None
        return _row_to_doctor(row)
    finally:
        conn.close()
