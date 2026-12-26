import axios, { AxiosError, AxiosHeaders } from "axios";
import { Platform } from "react-native";
import {
  getDemoAccessCode,
  markDemoAuthRequired,
} from "../state/demoAccessSession";

const RAW_ENV_API_URL = (process.env.EXPO_PUBLIC_API_URL || "")
  .trim()
  .replace(/\/+$/, "");

export const API_URL =
  RAW_ENV_API_URL ||
  (Platform.OS === "android"
    ? "http://10.0.2.2:8000"
    : "http://localhost:8000");

export const api = axios.create({
  baseURL: API_URL,
  timeout: 120000,
});

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Returns true when running as a hosted web build without an explicit
 * EXPO_PUBLIC_API_URL configured, preventing mixed-content calls to
 * http://localhost:8000 while keeping local Atomic Chat + FastAPI unchanged.
 */
export function isHostedWithoutBackend(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  if (RAW_ENV_API_URL) return false;
  const host = (window.location.hostname || "").toLowerCase();
  return Boolean(host) && !LOCAL_HOSTNAMES.has(host);
}

api.interceptors.request.use((config) => {
  if (isHostedWithoutBackend()) {
    return Promise.reject(
      new AxiosError(
        "Backend service is not configured for this hosted static preview.",
        "ERR_BACKEND_UNCONFIGURED",
        config
      )
    );
  }
  const demoCode = getDemoAccessCode();
  if (demoCode) {
    const headers = AxiosHeaders.from(config.headers);
    headers.set("X-API-Key", demoCode);
    config.headers = headers;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (getDemoAccessCode()) {
      markDemoAuthRequired(false);
    }
    return response;
  },
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      markDemoAuthRequired(true);
    }
    return Promise.reject(error);
  }
);

export function isAuthRequiredError(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 401;
}

export type ModelHealth = {
  status: "connected" | "model_not_found" | "unreachable" | string;
  base_url: string;
  configured_model: string;
  available_models: string[];
  error?: string | null;
};

export type CatalogStats = {
  database_exists: boolean;
  total_records: number;
  by_source: Record<string, number>;
  by_authority_type: Record<string, number>;
};

export type HealthResponse = {
  status: string;
  catalog: CatalogStats;
  model: ModelHealth;
};

export type ApiMedicineRecord = {
  id: number;
  source_file: string;
  source_record_id?: string | null;
  source_row_number: number;
  variant_index: number;
  authority_type: string;
  verification_status: string;
  jurisdiction: string;
  name: string;
  normalized_name: string;
  ingredients?: string[] | null;
  generic_name?: string | null;
  strength?: string | null;
  formulation?: string | null;
  normalized_dosage_form?: string | null;
  dosage_form_source?: string | null;
  route_of_administration?: string | null;
  release_type?: string | null;
  manufacturer?: string | null;
  dosage_administration?: string | null;
  frequency?: string | null;
  treatment_duration?: string | null;
  max_dose?: string | null;
  reported_uses?: string[] | null;
  side_effects?: string[] | null;
  contraindications?: string[] | null;
  interactions?: string[] | null;
  warnings?: string[] | null;
  pregnancy_breastfeeding_warnings?: string | null;
  storage_instructions?: string | null;
  prescription_status?: string | null;
  age_restriction?: string | null;
  available_in?: string | null;
  price?: number | null;
  therapeutic_class?: string | null;
  chemical_class?: string | null;
  action_class?: string | null;
  habit_forming?: string | null;
  unverified_substitutes?: string[] | null;
  substitutes_disclaimer?: string | null;
  document_url?: string | null;
  source_reference?: {
    document_title?: string;
    document_type?: string;
    source_url?: string;
    archive_url?: string | null;
    archive_timestamp?: string | null;
    live_url_status?: number | null;
    section_pages?: Record<string, number>;
    page_count?: number;
    retrieved_at?: string;
    extraction_status?: string;
    review_status?: string;
  } | null;
  data_quality_flags?: string[] | null;
  bm25_score?: number | null;
};

export type MedicineFilterOptions = {
  sources: string[];
  authority_types: string[];
  categories: string[];
  dosage_forms: string[];
};

export type MedicineSuggestion = {
  id: number;
  name: string;
  ingredients?: string[] | null;
  strength?: string | null;
  formulation?: string | null;
  normalized_dosage_form?: string | null;
  dosage_form_source?: string | null;
  manufacturer?: string | null;
  prescription_status?: string | null;
  source_file: string;
  source_record_id?: string | null;
  source_row_number: number;
  authority_type: string;
  verification_status: string;
  jurisdiction: string;
  match_type: "exact" | "prefix" | "fuzzy" | string;
  matched_field: "brand" | "generic" | string;
  similarity_score: number;
  edit_distance: number;
  requires_confirmation: boolean;
};

export type MedicineSuggestResponse = {
  query: string;
  normalized_dosage_form_filter?: string | null;
  suggestions: MedicineSuggestion[];
  needs_confirmation: boolean;
  ambiguous: boolean;
  confirmation_prompt?: string | null;
  disclaimer: string;
};

export type MedicineListResponse = {
  items: ApiMedicineRecord[];
  total: number;
  limit: number;
  offset: number;
  filters: MedicineFilterOptions;
};

export type MedicineDetailResponse = {
  medicine: ApiMedicineRecord;
};

export type SourceReference = {
  id: number;
  name: string;
  source_file: string;
  source_record_id?: string | null;
  source_row_number: number;
  authority_type: string;
  verification_status: string;
  jurisdiction: string;
  strength?: string | null;
  formulation?: string | null;
  generic_name?: string | null;
  route_of_administration?: string | null;
  release_type?: string | null;
  prescription_status?: string | null;
  document_url?: string | null;
  source_reference?: {
    document_title?: string;
    document_type?: string;
    source_url?: string;
    archive_url?: string | null;
    extraction_status?: string;
    review_status?: string;
  } | null;
};

export type StructuredAnalysis = {
  summary: string;
  matched_record_ids: number[];
  key_information: string[];
  safety_warnings: string[];
  missing_information: string[];
  recommended_next_steps: string[];
  validation_notes: string[];
};

export type AlternativeComparisonItem = {
  name: string;
  matched_record_id?: number | null;
  ingredients: string[];
  strength?: string | null;
  dosage_form?: string | null;
  route_of_administration?: string | null;
  release_type?: string | null;
  prescription_status?: string | null;
  manufacturer?: string | null;
  same_ingredients?: boolean | null;
  same_strength?: boolean | null;
  same_dosage_form?: boolean | null;
  same_route?: boolean | null;
  same_release_type?: boolean | null;
  same_prescription_status?: boolean | null;
  comparison_category?: "same_ingredient_candidate" | "indication_or_listed_reference" | string;
  differences: string[];
  verified_equivalent: boolean;
  pharmacist_confirmation_required: boolean;
};

export type CareRecommendations = {
  hospitals: ApiHospitalRecord[];
  doctors: ApiDoctorRecord[];
  matched_specialties: string[];
  ask_for_city: boolean;
};

export type PharmacyGuidanceItem = {
  name: string;
  website: string;
  phone: string;
  mode: "otc_reference" | "prescription_verification" | string;
  note: string;
};

export type PharmacistRequest = {
  age?: number | null;
  weight?: number | null;
  symptoms: string;
  allergies?: string;
  conditions?: string;
  medications?: string;
  confirmed_medicine?: string;
  confirmed_record_id?: number;
  intent?:
    | "symptoms"
    | "medicine_info"
    | "prescription_review"
    | "alternatives"
    | "find_care"
    | "general";
  response_language?: "en" | "ur";
  city?: string;
  patient_for?: "self" | "family";
  symptom_categories?: string[];
  duration?: string;
  severity?: string;
  discomfort_location?: string;
  pregnancy_breastfeeding?: string;
  additional_details?: string;
};

export type PharmacistResponse = {
  answer: string;
  structured: StructuredAnalysis;
  sources: SourceReference[];
  conflicts: string[];
  missing_information: string[];
  model_status:
    | "qwen_grounded"
    | "fallback_deterministic"
    | "confirmation_required"
    | "triage_urgent"
    | string;
  model_used?: string | null;
  fallback_reason?: string | null;
  disclaimer: string;
  needs_confirmation?: boolean;
  confirmation_prompt?: string | null;
  suggested_medicines?: MedicineSuggestion[];
  intent?: string | null;
  detected_language?: string | null;
  response_language?: string;
  triage_level?: "routine" | "caution" | "urgent" | string;
  triage_review_notice?: string | null;
  red_flags?: string[];
  follow_up_questions?: string[];
  alternatives_comparison?: AlternativeComparisonItem[];
  care_recommendations?: CareRecommendations | null;
  pharmacy_guidance?: PharmacyGuidanceItem[];
  latency_ms?: number | null;
};

export type PrescriptionReviewResponse = PharmacistResponse & {
  filename: string;
  content_type: string;
  file_size_bytes: number;
  ocr_status: string;
  extracted_text_used: string;
  extracted_fields?: Record<string, string | null> | null;
  uncertain_fields?: string[];
  metadata: Record<string, unknown>;
};

export type MedicineAlternativesResponse = {
  medicine_id: number;
  medicine_name: string;
  ingredients: string[];
  strength?: string | null;
  dosage_form?: string | null;
  alternatives: AlternativeComparisonItem[];
  disclaimer: string;
};

export type MedicineQueryParams = {
  q?: string;
  category?: string;
  prescription_status?: string;
  source_file?: string;
  authority_type?: string;
  dosage_form?: string;
  sort_by?: "relevance" | "name_asc" | "name_desc";
  limit?: number;
  offset?: number;
};

export async function suggestMedicines(
  q: string,
  options: { limit?: number; dosage_form?: string } = {}
): Promise<MedicineSuggestResponse> {
  const { data } = await api.get<MedicineSuggestResponse>(
    "/medicines/suggest",
    {
      params: {
        q,
        limit: options.limit ?? 5,
        dosage_form: options.dosage_form,
      },
      timeout: 15000,
    }
  );
  return data;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const { data } = await api.get<HealthResponse>("/health", { timeout: 10000 });
  return data;
}

export async function fetchMedicines(
  params: MedicineQueryParams = {}
): Promise<MedicineListResponse> {
  const { data } = await api.get<MedicineListResponse>("/medicines", {
    params,
    timeout: 20000,
  });
  return data;
}

export async function fetchMedicineById(
  id: number
): Promise<MedicineDetailResponse> {
  const { data } = await api.get<MedicineDetailResponse>(`/medicines/${id}`, {
    timeout: 15000,
  });
  return data;
}

export async function askPharmacist(
  payload: PharmacistRequest,
  signal?: AbortSignal
): Promise<PharmacistResponse> {
  const { data } = await api.post<PharmacistResponse>("/pharmacist", payload, {
    timeout: 125000,
    signal,
  });
  return data;
}

export async function reviewPrescription(
  formData: FormData,
  signal?: AbortSignal
): Promise<PrescriptionReviewResponse> {
  const { data } = await api.post<PrescriptionReviewResponse>(
    "/prescription/review",
    formData,
    {
      timeout: 125000,
      signal,
      headers:
        Platform.OS !== "web"
          ? { "Content-Type": "multipart/form-data" }
          : undefined,
    }
  );
  return data;
}

export async function fetchMedicineAlternatives(
  id: number
): Promise<MedicineAlternativesResponse> {
  const { data } = await api.get<MedicineAlternativesResponse>(
    `/medicines/${id}/alternatives`,
    { timeout: 15000 }
  );
  return data;
}

export type ApiConsultationSlot = {
  clinic: string;
  day: string;
  shift: string;
  timings: string;
};

export type ApiHospitalRecord = {
  id: string;
  name: string;
  province?: string;
  type: "public" | "private" | "charitable" | string;
  city: string;
  area: string;
  address: string;
  branches: string[];
  departments: string[];
  specialties: string[];
  services: string[];
  website: string;
  appointment_url: string;
  doctors_directory_url: string;
  phone: string;
  appointment_phone?: string | null;
  emergency_phone: string;
  emergency_info: string;
  operating_hours: string;
  source_registry: string;
  last_verified_date: string;
  doctor_count: number;
};

export type HospitalFilterOptions = {
  provinces?: string[];
  cities: string[];
  areas: string[];
  types: string[];
  specialties: string[];
  services: string[];
};

export type HospitalListResponse = {
  items: ApiHospitalRecord[];
  total: number;
  limit: number;
  offset: number;
  total_indexed_doctors: number;
  filters: HospitalFilterOptions;
};

export type HospitalDoctorCountItem = {
  id: string;
  name: string;
  city: string;
  doctor_count: number;
};

export type ApiDoctorRecord = {
  id: string;
  hospital_id: string;
  hospital_name: string;
  hospital_address: string;
  name: string;
  role?: string | null;
  specialty: string;
  sub_specialty?: string | null;
  department?: string | null;
  qualifications?: string | null;
  experience?: string | null;
  city: string;
  branch?: string | null;
  clinic_location: string;
  consultation_schedule: ApiConsultationSlot[];
  consultation_days?: string | null;
  consultation_timings?: string | null;
  published_fee?: string | null;
  contact_phone: string;
  official_profile_url: string;
  appointment_url: string;
  source_name: string;
  source_url: string;
  last_verified_date: string;
};

export type DoctorFilterOptions = {
  provinces?: string[];
  cities: string[];
  areas?: string[];
  hospitals: HospitalDoctorCountItem[];
  branches: string[];
  specialties: string[];
  consultation_types?: string[];
  consultation_days?: string[];
};

export type DoctorListResponse = {
  items: ApiDoctorRecord[];
  total: number;
  limit: number;
  offset: number;
  filters: DoctorFilterOptions;
};

export type DirectoryStatsResponse = {
  database_exists: boolean;
  total_hospitals: number;
  total_doctors: number;
  doctors_with_schedule: number;
  by_hospital: HospitalDoctorCountItem[];
};

export type HospitalQueryParams = {
  q?: string;
  province?: string;
  city?: string;
  area?: string;
  hospital_type?: string;
  specialty?: string;
  service?: string;
  sort_by?: "default" | "name_asc" | "name_desc" | "doctors_desc";
  limit?: number;
  offset?: number;
};

export type DoctorQueryParams = {
  q?: string;
  province?: string;
  city?: string;
  area?: string;
  hospital_id?: string;
  branch?: string;
  specialty?: string;
  consultation_type?: string;
  consultation_day?: string;
  has_schedule?: boolean;
  sort_by?: "default" | "name_asc" | "name_desc";
  limit?: number;
  offset?: number;
};

export async function fetchDirectoryStats(): Promise<DirectoryStatsResponse> {
  const { data } = await api.get<DirectoryStatsResponse>("/directory/stats", {
    timeout: 15000,
  });
  return data;
}

export async function fetchHospitals(
  params: HospitalQueryParams = {}
): Promise<HospitalListResponse> {
  const { data } = await api.get<HospitalListResponse>("/hospitals", {
    params,
    timeout: 20000,
  });
  return data;
}

export async function fetchDoctors(
  params: DoctorQueryParams = {}
): Promise<DoctorListResponse> {
  const { data } = await api.get<DoctorListResponse>("/doctors", {
    params,
    timeout: 20000,
  });
  return data;
}

export type NonClinicalAssistantResponse = {
  status:
    | "ok"
    | "blocked_clinical_boundary"
    | "unconfigured"
    | "rate_limited"
    | "invalid_input"
    | "error"
    | string;
  answer: string;
  model_used?: string | null;
  used_gemini: boolean;
  redirect_route?: string | null;
  privacy_notice: string;
  latency_ms?: number | null;
};

export async function askNonClinicalAssistant(
  question: string,
  responseLanguage: "en" | "ur" = "en"
): Promise<NonClinicalAssistantResponse> {
  const { data } = await api.post<NonClinicalAssistantResponse>(
    "/assistant/guide",
    {
      question,
      response_language: responseLanguage,
    },
    { timeout: 25000 }
  );
  return data;
}

export default api;
