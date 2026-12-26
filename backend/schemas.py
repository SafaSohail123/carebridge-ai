"""Pydantic schemas for the CareBridge FastAPI backend."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator


class ModelHealth(BaseModel):
    status: str
    base_url: str
    configured_model: str
    available_models: list[str] = Field(default_factory=list)
    error: Optional[str] = None


class CatalogStats(BaseModel):
    database_exists: bool
    total_records: int
    by_source: dict[str, int] = Field(default_factory=dict)
    by_authority_type: dict[str, int] = Field(default_factory=dict)
    bootstrap_error: Optional[str] = None


class HealthResponse(BaseModel):
    status: str
    catalog: CatalogStats
    model: ModelHealth


class MedicineRecord(BaseModel):
    id: int
    source_file: str
    source_record_id: Optional[str] = None
    source_row_number: int
    variant_index: int = 0
    authority_type: str
    verification_status: str
    jurisdiction: str
    name: str
    normalized_name: str
    ingredients: Optional[list[str]] = None
    generic_name: Optional[str] = None
    strength: Optional[str] = None
    formulation: Optional[str] = None
    normalized_dosage_form: Optional[str] = None
    dosage_form_source: Optional[str] = None
    route_of_administration: Optional[str] = None
    release_type: Optional[str] = None
    manufacturer: Optional[str] = None
    dosage_administration: Optional[str] = None
    frequency: Optional[str] = None
    treatment_duration: Optional[str] = None
    max_dose: Optional[str] = None
    reported_uses: Optional[list[str]] = None
    side_effects: Optional[list[str]] = None
    contraindications: Optional[list[str]] = None
    interactions: Optional[list[str]] = None
    warnings: Optional[list[str]] = None
    pregnancy_breastfeeding_warnings: Optional[str] = None
    storage_instructions: Optional[str] = None
    prescription_status: Optional[str] = None
    age_restriction: Optional[str] = None
    available_in: Optional[str] = None
    price: Optional[float] = None
    therapeutic_class: Optional[str] = None
    chemical_class: Optional[str] = None
    action_class: Optional[str] = None
    habit_forming: Optional[str] = None
    unverified_substitutes: Optional[list[str]] = None
    substitutes_disclaimer: Optional[str] = None
    document_url: Optional[str] = None
    source_reference: Optional[dict[str, Any]] = None
    data_quality_flags: Optional[list[str]] = None
    bm25_score: Optional[float] = None


class FilterOptions(BaseModel):
    sources: list[str] = Field(default_factory=list)
    authority_types: list[str] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)
    dosage_forms: list[str] = Field(default_factory=list)


class MedicineSuggestion(BaseModel):
    id: int
    name: str
    ingredients: Optional[list[str]] = None
    strength: Optional[str] = None
    formulation: Optional[str] = None
    normalized_dosage_form: Optional[str] = None
    dosage_form_source: Optional[str] = None
    manufacturer: Optional[str] = None
    prescription_status: Optional[str] = None
    source_file: str
    source_record_id: Optional[str] = None
    source_row_number: int
    authority_type: str
    verification_status: str
    jurisdiction: str
    match_type: str
    matched_field: str
    similarity_score: float
    edit_distance: int
    requires_confirmation: bool = False


class MedicineSuggestResponse(BaseModel):
    query: str
    normalized_dosage_form_filter: Optional[str] = None
    suggestions: list[MedicineSuggestion] = Field(default_factory=list)
    needs_confirmation: bool = False
    ambiguous: bool = False
    confirmation_prompt: Optional[str] = None
    disclaimer: str


class MedicineListResponse(BaseModel):
    items: list[MedicineRecord]
    total: int
    limit: int
    offset: int
    filters: FilterOptions


class MedicineDetailResponse(BaseModel):
    medicine: MedicineRecord


class PharmacistRequest(BaseModel):
    age: Optional[float] = Field(None, ge=0, le=120, description="Patient age in years")
    weight: Optional[float] = Field(None, gt=0, le=500, description="Patient weight in kg")
    symptoms: str = Field(..., min_length=2, max_length=2000)
    allergies: str = Field("", max_length=1000)
    conditions: str = Field("", max_length=1000)
    medications: str = Field("", max_length=1000)
    confirmed_medicine: Optional[str] = Field(None, max_length=200)
    confirmed_record_id: Optional[int] = Field(None, ge=1)
    intent: Optional[str] = Field(None, max_length=40)
    response_language: str = Field("en", pattern="^(en|ur)$")
    city: Optional[str] = Field(None, max_length=80)
    patient_for: Optional[str] = Field(None, max_length=40)
    symptom_categories: list[str] = Field(default_factory=list, max_length=20)
    duration: Optional[str] = Field(None, max_length=80)
    severity: Optional[str] = Field(None, max_length=40)
    discomfort_location: Optional[str] = Field(None, max_length=120)
    pregnancy_breastfeeding: Optional[str] = Field(None, max_length=40)
    additional_details: Optional[str] = Field(None, max_length=1000)

    @field_validator("symptoms")
    @classmethod
    def symptoms_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Please describe symptoms or a medicine question.")
        return cleaned


class AlternativeComparisonItem(BaseModel):
    name: str
    matched_record_id: Optional[int] = None
    ingredients: list[str] = Field(default_factory=list)
    strength: Optional[str] = None
    dosage_form: Optional[str] = None
    route_of_administration: Optional[str] = None
    release_type: Optional[str] = None
    prescription_status: Optional[str] = None
    manufacturer: Optional[str] = None
    same_ingredients: Optional[bool] = None
    same_strength: Optional[bool] = None
    same_dosage_form: Optional[bool] = None
    same_route: Optional[bool] = None
    same_release_type: Optional[bool] = None
    same_prescription_status: Optional[bool] = None
    comparison_category: str = "indication_or_listed_reference"
    differences: list[str] = Field(default_factory=list)
    verified_equivalent: bool = False
    pharmacist_confirmation_required: bool = True


class CareRecommendations(BaseModel):
    hospitals: list[dict[str, Any]] = Field(default_factory=list)
    doctors: list[dict[str, Any]] = Field(default_factory=list)
    matched_specialties: list[str] = Field(default_factory=list)
    ask_for_city: bool = False


class PharmacyGuidanceItem(BaseModel):
    name: str
    website: str
    phone: str
    mode: str
    note: str


class SourceReference(BaseModel):
    id: int
    name: str
    source_file: str
    source_record_id: Optional[str] = None
    source_row_number: int
    authority_type: str
    verification_status: str
    jurisdiction: str
    strength: Optional[str] = None
    formulation: Optional[str] = None
    generic_name: Optional[str] = None
    route_of_administration: Optional[str] = None
    release_type: Optional[str] = None
    prescription_status: Optional[str] = None
    document_url: Optional[str] = None
    source_reference: Optional[dict[str, Any]] = None


class StructuredAnalysis(BaseModel):
    summary: str
    matched_record_ids: list[int] = Field(default_factory=list)
    key_information: list[str] = Field(default_factory=list)
    safety_warnings: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    recommended_next_steps: list[str] = Field(default_factory=list)
    validation_notes: list[str] = Field(default_factory=list)


class PharmacistResponse(BaseModel):
    answer: str
    structured: StructuredAnalysis
    sources: list[SourceReference]
    conflicts: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    model_status: str
    model_used: Optional[str] = None
    fallback_reason: Optional[str] = None
    disclaimer: str
    needs_confirmation: bool = False
    confirmation_prompt: Optional[str] = None
    suggested_medicines: list[MedicineSuggestion] = Field(default_factory=list)
    intent: Optional[str] = None
    detected_language: Optional[str] = None
    response_language: str = "en"
    triage_level: str = "routine"
    triage_review_notice: Optional[str] = None
    red_flags: list[str] = Field(default_factory=list)
    follow_up_questions: list[str] = Field(default_factory=list)
    alternatives_comparison: list[AlternativeComparisonItem] = Field(default_factory=list)
    care_recommendations: Optional[CareRecommendations] = None
    pharmacy_guidance: list[PharmacyGuidanceItem] = Field(default_factory=list)
    latency_ms: Optional[int] = None


class PrescriptionReviewResponse(PharmacistResponse):
    filename: str
    content_type: str
    file_size_bytes: int
    ocr_status: str
    extracted_text_used: str = ""
    extracted_fields: Optional[dict[str, Optional[str]]] = None
    uncertain_fields: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class MedicineAlternativesResponse(BaseModel):
    medicine_id: int
    medicine_name: str
    ingredients: list[str] = Field(default_factory=list)
    strength: Optional[str] = None
    dosage_form: Optional[str] = None
    alternatives: list[AlternativeComparisonItem] = Field(default_factory=list)
    disclaimer: str


class ConsultationSlot(BaseModel):
    clinic: str
    day: str
    shift: str = ""
    timings: str


class HospitalDirectoryItem(BaseModel):
    id: str
    name: str
    province: str = ""
    type: str
    city: str
    area: str
    address: str
    branches: list[str] = Field(default_factory=list)
    departments: list[str] = Field(default_factory=list)
    specialties: list[str] = Field(default_factory=list)
    services: list[str] = Field(default_factory=list)
    website: str
    appointment_url: str
    doctors_directory_url: str
    phone: str
    appointment_phone: Optional[str] = None
    emergency_phone: str
    emergency_info: str
    operating_hours: str
    source_registry: str
    last_verified_date: str
    doctor_count: int = 0


class HospitalFilterOptions(BaseModel):
    provinces: list[str] = Field(default_factory=list)
    cities: list[str] = Field(default_factory=list)
    areas: list[str] = Field(default_factory=list)
    types: list[str] = Field(default_factory=list)
    specialties: list[str] = Field(default_factory=list)
    services: list[str] = Field(default_factory=list)


class HospitalListResponse(BaseModel):
    items: list[HospitalDirectoryItem]
    total: int
    limit: int
    offset: int
    total_indexed_doctors: int
    filters: HospitalFilterOptions


class HospitalDetailResponse(BaseModel):
    hospital: HospitalDirectoryItem


class HospitalDoctorCountItem(BaseModel):
    id: str
    name: str
    city: str
    doctor_count: int


class DoctorDirectoryItem(BaseModel):
    id: str
    hospital_id: str
    hospital_name: str
    hospital_address: str
    name: str
    role: Optional[str] = None
    specialty: str
    sub_specialty: Optional[str] = None
    department: Optional[str] = None
    qualifications: Optional[str] = None
    experience: Optional[str] = None
    city: str
    branch: Optional[str] = None
    clinic_location: str
    consultation_schedule: list[ConsultationSlot] = Field(default_factory=list)
    consultation_days: Optional[str] = None
    consultation_timings: Optional[str] = None
    published_fee: Optional[str] = None
    contact_phone: str
    official_profile_url: str
    appointment_url: str
    source_name: str
    source_url: str
    last_verified_date: str


class DoctorFilterOptions(BaseModel):
    provinces: list[str] = Field(default_factory=list)
    cities: list[str] = Field(default_factory=list)
    areas: list[str] = Field(default_factory=list)
    hospitals: list[HospitalDoctorCountItem] = Field(default_factory=list)
    branches: list[str] = Field(default_factory=list)
    specialties: list[str] = Field(default_factory=list)
    consultation_types: list[str] = Field(default_factory=list)
    consultation_days: list[str] = Field(default_factory=list)


class DoctorListResponse(BaseModel):
    items: list[DoctorDirectoryItem]
    total: int
    limit: int
    offset: int
    filters: DoctorFilterOptions


class DoctorDetailResponse(BaseModel):
    doctor: DoctorDirectoryItem


class DirectoryStatsResponse(BaseModel):
    database_exists: bool
    total_hospitals: int
    total_doctors: int
    doctors_with_schedule: int
    by_hospital: list[HospitalDoctorCountItem] = Field(default_factory=list)


class NonClinicalAssistantRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=600)
    response_language: Literal["en", "ur"] = "en"


class NonClinicalAssistantResponse(BaseModel):
    status: str
    answer: str
    model_used: Optional[str] = None
    used_gemini: bool = False
    redirect_route: Optional[str] = None
    privacy_notice: str
    latency_ms: Optional[int] = None


class AssistantStatusResponse(BaseModel):
    configured: bool
    model: str
    scope: str
    status: str
    free_tier_data_notice: str
    allowlisted_prompts: list[str] = Field(default_factory=list)
    error: Optional[str] = None
