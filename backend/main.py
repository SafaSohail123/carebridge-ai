"""FastAPI server for the CareBridge AI Pharmacist & Medicine Directory."""

from __future__ import annotations

import hmac
import math
import os
import threading
import time
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from bootstrap_deploy_db import ensure_runtime_dbs_ready
from directory_service import (
    get_directory_stats,
    get_doctor_by_id,
    get_hospital_by_id,
    list_doctors,
    list_hospitals,
)
from gemini_assistant import (
    ask_non_clinical_assistant,
    get_gemini_assistant_status,
)
from llm_client import check_model_health
from rag_service import (
    ALLOWED_EXTENSIONS,
    ALLOWED_MIME_TYPES,
    MAX_UPLOAD_BYTES,
    MEDICAL_DISCLAIMER,
    compare_medicine_alternatives,
    run_pharmacist_rag,
    run_prescription_review,
)
from retrieval import (
    get_catalog_stats,
    get_filter_options,
    get_medicine_by_id,
    list_medicines,
)
from schemas import (
    AssistantStatusResponse,
    DirectoryStatsResponse,
    DoctorDetailResponse,
    DoctorListResponse,
    HealthResponse,
    HospitalDetailResponse,
    HospitalListResponse,
    MedicineAlternativesResponse,
    MedicineDetailResponse,
    MedicineListResponse,
    MedicineSuggestResponse,
    NonClinicalAssistantRequest,
    NonClinicalAssistantResponse,
    PharmacistRequest,
    PharmacistResponse,
    PrescriptionReviewResponse,
)
from spelling import suggest_medicines

DEFAULT_CORS_ORIGINS = [
    "http://localhost:8081",
    "http://localhost:8082",
    "http://localhost:19006",
    "http://localhost:3000",
    "http://127.0.0.1:8081",
    "http://127.0.0.1:8082",
    "http://127.0.0.1:19006",
    "http://127.0.0.1:3000",
    "https://carebridgehealthai.vercel.app",
    "https://safa05-carebridge-ai.static.hf.space",
    "https://huggingface.co",
]


def _get_cors_origins() -> list[str]:
    env_origins = os.getenv("CORS_ORIGINS", "").strip()
    if env_origins:
        return [item.strip().rstrip("/") for item in env_origins.split(",") if item.strip().rstrip("/")]
    return DEFAULT_CORS_ORIGINS


RATE_LIMIT_WINDOW_SEC = 60.0
_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[tuple[str, str], deque[float]] = {}

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}


def _reset_rate_limit_buckets() -> None:
    """Clear in-memory sliding-window rate-limit state (used by unit tests)."""
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return max(1, int(raw))
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        first_ip = forwarded.split(",", 1)[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _rate_limit_policy(path: str, method: str) -> tuple[str, int]:
    if method == "POST" and path == "/pharmacist":
        return "pharmacist", _env_int("PHARMACIST_RATE_LIMIT_PER_MIN", 20)
    if method == "POST" and path == "/prescription/review":
        return "prescription", _env_int("PRESCRIPTION_RATE_LIMIT_PER_MIN", 10)
    if method == "POST" and path == "/assistant/guide":
        return "assistant", _env_int("ASSISTANT_RATE_LIMIT_PER_MIN", 20)
    return "general", _env_int("RATE_LIMIT_PER_MIN", 120)


def _check_rate_limit(client_ip: str, bucket_name: str, limit: int) -> tuple[bool, int]:
    now = time.monotonic()
    cutoff = now - RATE_LIMIT_WINDOW_SEC
    key = (client_ip, bucket_name)
    with _RATE_LOCK:
        if len(_RATE_BUCKETS) > 10000:
            stale_keys = [k for k, dq in _RATE_BUCKETS.items() if not dq or dq[-1] <= cutoff]
            for stale_key in stale_keys:
                _RATE_BUCKETS.pop(stale_key, None)

        bucket = _RATE_BUCKETS.setdefault(key, deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            retry_after = max(1, math.ceil(RATE_LIMIT_WINDOW_SEC - (now - bucket[0])))
            return False, retry_after

        bucket.append(now)
        return True, 0


def _apply_security_headers(response: JSONResponse | object) -> None:
    headers = getattr(response, "headers", None)
    if headers is not None:
        for key, value in SECURITY_HEADERS.items():
            headers[key] = value


def _ensure_dbs() -> None:
    """Thread-safe lazy SQLite bootstrap (fast no-op when runtime DBs are already present)."""
    ensure_runtime_dbs_ready()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_runtime_dbs_ready()
    yield


app = FastAPI(
    title="CareBridge AI Pharmacist API",
    version="1.0.0",
    description=(
        "Educational medicine directory, verified hospital/doctor directory, "
        "and grounded RAG API (SQLite FTS5/BM25 + local Qwen2.5-1.5B-Instruct via Atomic Chat)."
    ),
    lifespan=lifespan,
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    method = request.method.upper()

    exempt = method == "OPTIONS" or (
        method == "GET" and path in {"/", "/health", "/assistant/status", "/docs", "/redoc", "/openapi.json"}
    )
    if not exempt:
        configured_api_key = os.getenv("CAREBRIDGE_API_KEY", "").strip()
        protect_all = _env_bool("API_KEY_PROTECT_ALL", False)
        requires_key = bool(configured_api_key) and (
            protect_all
            or (method == "POST" and path in {"/pharmacist", "/prescription/review", "/assistant/guide"})
        )
        if requires_key:
            provided_key = request.headers.get("x-api-key", "").strip()
            if not provided_key or not hmac.compare_digest(provided_key, configured_api_key):
                resp = JSONResponse(
                    status_code=401,
                    content={"detail": "Invalid or missing API key."},
                )
                _apply_security_headers(resp)
                return resp

        if _env_bool("RATE_LIMIT_ENABLED", True):
            bucket_name, limit = _rate_limit_policy(path, method)
            allowed, retry_after = _check_rate_limit(
                _get_client_ip(request), bucket_name, limit
            )
            if not allowed:
                resp = JSONResponse(
                    status_code=429,
                    content={"detail": "Rate limit exceeded. Please wait before trying again."},
                    headers={"Retry-After": str(retry_after)},
                )
                _apply_security_headers(resp)
                return resp

    response = await call_next(request)
    _apply_security_headers(response)
    return response


# Added after the custom HTTP middleware so CORS wraps 401/429 responses as well.
app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "Authorization", "X-API-Key"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please try again."},
    )


@app.get("/")
def root_status() -> dict[str, str]:
    return {
        "service": "CareBridge AI Pharmacist API",
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
    }


@app.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    boot = ensure_runtime_dbs_ready()
    catalog = get_catalog_stats()
    if not catalog.get("database_exists") and boot.get("error"):
        catalog["bootstrap_error"] = str(boot["error"])
    model = check_model_health()
    overall = "ok" if catalog.get("database_exists") else "degraded"
    return HealthResponse(status=overall, catalog=catalog, model=model)


@app.get("/assistant/status", response_model=AssistantStatusResponse)
def assistant_status() -> AssistantStatusResponse:
    return AssistantStatusResponse(**get_gemini_assistant_status(verify_live=False))


@app.post("/assistant/guide", response_model=NonClinicalAssistantResponse)
def assistant_guide(payload: NonClinicalAssistantRequest) -> NonClinicalAssistantResponse:
    return NonClinicalAssistantResponse(
        **ask_non_clinical_assistant(
            question=payload.question,
            response_language=payload.response_language,
        )
    )


@app.get("/medicines", response_model=MedicineListResponse)
def get_medicines(
    q: str = Query("", max_length=200),
    category: Optional[str] = Query(None, max_length=120),
    prescription_status: Optional[str] = Query(None, max_length=80),
    source_file: Optional[str] = Query(None, max_length=160),
    authority_type: Optional[str] = Query(None, max_length=80),
    dosage_form: Optional[str] = Query(None, max_length=60),
    sort_by: Optional[str] = Query(None, max_length=30),
    limit: int = Query(40, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> MedicineListResponse:
    try:
        _ensure_dbs()
        result = list_medicines(
            q=q,
            category=category,
            prescription_status=prescription_status,
            source_file=source_file,
            authority_type=authority_type,
            dosage_form=dosage_form,
            sort_by=sort_by,
            limit=limit,
            offset=offset,
        )
        filters = get_filter_options()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return MedicineListResponse(
        items=result["items"],
        total=result["total"],
        limit=result["limit"],
        offset=result["offset"],
        filters=filters,
    )


@app.get("/medicines/suggest", response_model=MedicineSuggestResponse)
def suggest_medicine_names(
    q: str = Query(..., min_length=1, max_length=200),
    limit: int = Query(5, ge=1, le=10),
    dosage_form: Optional[str] = Query(None, max_length=60),
) -> MedicineSuggestResponse:
    try:
        _ensure_dbs()
        payload = suggest_medicines(
            q,
            limit=limit,
            dosage_form=dosage_form,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return MedicineSuggestResponse(**payload)


@app.get("/medicines/{medicine_id}", response_model=MedicineDetailResponse)
def get_medicine_detail(medicine_id: int) -> MedicineDetailResponse:
    try:
        _ensure_dbs()
        record = get_medicine_by_id(medicine_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if record is None:
        raise HTTPException(status_code=404, detail="Medicine record not found")

    return MedicineDetailResponse(medicine=record)


@app.get("/medicines/{medicine_id}/alternatives", response_model=MedicineAlternativesResponse)
def get_medicine_alternatives(medicine_id: int) -> MedicineAlternativesResponse:
    try:
        _ensure_dbs()
        record = get_medicine_by_id(medicine_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if record is None:
        raise HTTPException(status_code=404, detail="Medicine record not found")
    alts = compare_medicine_alternatives(record)
    return MedicineAlternativesResponse(
        medicine_id=int(record["id"]),
        medicine_name=record["name"],
        ingredients=record.get("ingredients") or [],
        strength=record.get("strength"),
        dosage_form=record.get("normalized_dosage_form") or record.get("formulation"),
        alternatives=alts,
        disclaimer=MEDICAL_DISCLAIMER,
    )


@app.post("/pharmacist", response_model=PharmacistResponse)
def pharmacist_consult(payload: PharmacistRequest) -> PharmacistResponse:
    try:
        _ensure_dbs()
        result = run_pharmacist_rag(
            age=payload.age,
            weight=payload.weight,
            symptoms=payload.symptoms,
            allergies=payload.allergies,
            conditions=payload.conditions,
            medications=payload.medications,
            confirmed_medicine=payload.confirmed_medicine,
            confirmed_record_id=payload.confirmed_record_id,
            intent=payload.intent,
            response_language=payload.response_language,
            city=payload.city,
            patient_for=payload.patient_for,
            symptom_categories=payload.symptom_categories,
            duration=payload.duration,
            severity=payload.severity,
            discomfort_location=payload.discomfort_location,
            pregnancy_breastfeeding=payload.pregnancy_breastfeeding,
            additional_details=payload.additional_details,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return PharmacistResponse(**result)


@app.post("/prescription/review", response_model=PrescriptionReviewResponse)
async def prescription_review(
    file: UploadFile = File(...),
    notes: str = Form(""),
    extracted_text: str = Form(""),
    age: Optional[float] = Form(None),
    allergies: str = Form(""),
    conditions: str = Form(""),
    medications: str = Form(""),
    response_language: str = Form("en"),
) -> PrescriptionReviewResponse:
    filename = file.filename or "upload"
    ext = Path(filename).suffix.lower()
    content_type = (file.content_type or "application/octet-stream").lower()

    if content_type not in ALLOWED_MIME_TYPES and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=(
                "Unsupported file type. Allowed formats: JPG, PNG, WebP, PDF, or TXT."
            ),
        )

    if age is not None and (age < 0 or age > 120):
        raise HTTPException(status_code=422, detail="Age must be between 0 and 120.")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded file exceeds maximum size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    patient_context = {
        "age_years": age,
        "allergies": allergies.strip() or "Not specified",
        "conditions": conditions.strip() or "Not specified",
        "current_medications": medications.strip() or "Not specified",
    }

    try:
        _ensure_dbs()
        result = run_prescription_review(
            filename=filename,
            content_type=content_type,
            file_bytes=file_bytes,
            notes=notes,
            extracted_text=extracted_text,
            patient_context=patient_context,
            response_language="ur" if response_language == "ur" else "en",
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return PrescriptionReviewResponse(
        **result,
        filename=filename,
        content_type=content_type,
        file_size_bytes=len(file_bytes),
        metadata={"age": age, "notes_provided": bool(notes.strip())},
    )


@app.get("/directory/stats", response_model=DirectoryStatsResponse)
def directory_stats() -> DirectoryStatsResponse:
    _ensure_dbs()
    return DirectoryStatsResponse(**get_directory_stats())


@app.get("/hospitals", response_model=HospitalListResponse)
def get_hospitals(
    q: str = Query("", max_length=200),
    province: Optional[str] = Query(None, max_length=80),
    city: Optional[str] = Query(None, max_length=80),
    area: Optional[str] = Query(None, max_length=120),
    hospital_type: Optional[str] = Query(None, max_length=40),
    specialty: Optional[str] = Query(None, max_length=120),
    service: Optional[str] = Query(None, max_length=120),
    sort_by: str = Query("default", pattern="^(default|name_asc|name_desc|doctors_desc)$"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> HospitalListResponse:
    try:
        _ensure_dbs()
        payload = list_hospitals(
            q=q,
            province=province,
            city=city,
            area=area,
            hospital_type=hospital_type,
            specialty=specialty,
            service=service,
            sort_by=sort_by,
            limit=limit,
            offset=offset,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return HospitalListResponse(**payload)


@app.get("/hospitals/{hospital_id}", response_model=HospitalDetailResponse)
def get_hospital_detail(hospital_id: str) -> HospitalDetailResponse:
    try:
        _ensure_dbs()
        record = get_hospital_by_id(hospital_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if record is None:
        raise HTTPException(status_code=404, detail="Hospital record not found")
    return HospitalDetailResponse(hospital=record)


@app.get("/doctors", response_model=DoctorListResponse)
def get_doctors(
    q: str = Query("", max_length=200),
    province: Optional[str] = Query(None, max_length=80),
    city: Optional[str] = Query(None, max_length=80),
    area: Optional[str] = Query(None, max_length=160),
    hospital_id: Optional[str] = Query(None, max_length=80),
    branch: Optional[str] = Query(None, max_length=160),
    specialty: Optional[str] = Query(None, max_length=120),
    consultation_type: Optional[str] = Query(None, max_length=40),
    consultation_day: Optional[str] = Query(None, max_length=20),
    has_schedule: Optional[bool] = Query(None),
    sort_by: str = Query("default", pattern="^(default|name_asc|name_desc)$"),
    limit: int = Query(24, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> DoctorListResponse:
    try:
        _ensure_dbs()
        payload = list_doctors(
            q=q,
            province=province,
            city=city,
            area=area,
            hospital_id=hospital_id,
            branch=branch,
            specialty=specialty,
            consultation_type=consultation_type,
            consultation_day=consultation_day,
            has_schedule=has_schedule,
            sort_by=sort_by,
            limit=limit,
            offset=offset,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return DoctorListResponse(**payload)


@app.get("/doctors/{doctor_id}", response_model=DoctorDetailResponse)
def get_doctor_detail(doctor_id: str) -> DoctorDetailResponse:
    try:
        _ensure_dbs()
        record = get_doctor_by_id(doctor_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if record is None:
        raise HTTPException(status_code=404, detail="Doctor record not found")
    return DoctorDetailResponse(doctor=record)


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
