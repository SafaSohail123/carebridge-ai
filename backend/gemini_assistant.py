"""Optional non-clinical platform & technical-demo assistant powered by Google Gemini API.

STRICT SAFETY & PRIVACY BOUNDARIES:
- Used ONLY for non-clinical CareBridge navigation help, feature explanations,
  and general technical architecture demonstrations.
- NEVER replaces the local AI Pharmacist (`Qwen/qwen2_5-1_5b-instruct-q4_k_m`
  via Atomic Chat + SQLite FTS5 RAG).
- NEVER receives medicine catalog records, hospital/doctor database dumps,
  symptoms, prescriptions, patient records, or personal identifiers.
- A hard pre-flight firewall (`screen_non_clinical_input`) blocks clinical,
  medication, dosing, and PHI/PII prompts locally BEFORE any request leaves
  the server.
- `GEMINI_API_KEY` is read strictly from backend environment variables and is
  never logged, returned, or exposed to frontend clients.
"""

from __future__ import annotations

import os
import re
import time
from typing import Any, Optional

import httpx

DEFAULT_GEMINI_MODEL_ID = "gemini-flash-lite-latest"
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"
MAX_QUESTION_CHARS = 600

FREE_TIER_PRIVACY_NOTICE = (
    "Non-clinical help and technical demos only. Do not enter symptoms, medicines, "
    "prescriptions, or personal health information. On Google's Gemini API Free Tier "
    "(outside the EEA, Switzerland, and UK), prompts and responses may be used by Google "
    "to improve its products."
)

ALLOWLISTED_DEMO_PROMPTS: dict[str, list[str]] = {
    "en": [
        "How do I switch CareBridge to Urdu RTL and Dark Mode?",
        "How does CareBridge's SQLite FTS5 RAG architecture work?",
        "Where can I browse verified hospitals and doctors in CareBridge?",
        "What security and rate-limiting protections does the FastAPI backend include?",
    ],
    "ur": [
        "اردو RTL اور ڈارک موڈ کیسے فعال کریں؟",
        "CareBridge کا SQLite FTS5 RAG ڈھانچہ کیسے کام کرتا ہے؟",
        "CareBridge میں تصدیق شدہ ہسپتال اور ڈاکٹر کہاں دیکھیں؟",
    ],
}

_ALLOWLIST_TOPIC_PATTERNS = [
    r"\bcarebridge\b", r"\bnavigate\b", r"\bnavigation\b", r"\bpage(?:s)?\b",
    r"\bscreen(?:s)?\b", r"\bhomepage\b", r"\bdashboard\b", r"\bdirector(?:y|ies)\b",
    r"\bhospital(?:s)?\b", r"\bdoctor(?:s)?\b", r"\bpharmac(?:y|ies)\b",
    r"\bsettings?\b", r"\bprofile\b", r"\bfamily\b", r"\breminder(?:s)?\b",
    r"\bbudget\b", r"\bappointment(?:s)?\b", r"\bsubscription\b", r"\bhelp\b",
    r"\babout\s+carebridge\b", r"\bprivacy\b", r"\bterms\b", r"\bfeature(?:s)?\b",
    r"\btheme(?:s)?\b", r"\bdark\s+mode\b", r"\blight\s+mode\b", r"\bfont\b",
    r"\bcontrast\b", r"\breduced\s+motion\b", r"\baccessibility\b",
    r"\blanguage(?:s)?\b", r"\burdu\b", r"\benglish\b", r"\brtl\b", r"\bltr\b",
    r"\barchitecture\b", r"\bstack\b", r"\btech(?:nical)?\b", r"\bdemo\b",
    r"\bfastapi\b", r"\bsqlite\b", r"\bfts5\b", r"\brag\b", r"\bqwen\b",
    r"\batomic\s+chat\b", r"\bexpo\b", r"\breact\s+native\b", r"\btypescript\b",
    r"\brender\b", r"\bvercel\b", r"\bhugging\s+face\b", r"\bapi\b",
    r"\bsecurity\b", r"\brate\s+limit(?:ing)?\b", r"\bfirewall\b", r"\bcors\b",
    r"\bdeploy(?:ment)?\b", r"\binstall(?:ation)?\b", r"\bsetup\b",
    r"\bhow\s+does\b", r"\bhow\s+do\s+i\b", r"\bwhere\s+can\s+i\b",
]
_URDU_ALLOWLIST_TERMS = (
    "کیسے", "کہاں", "اردو", "انگریزی", "تھیم", "ڈارک", "لائٹ", "سیٹنگز",
    "ہسپتال", "ڈاکٹر", "ڈائریکٹری", "ڈیش بورڈ", "سہولیات", "ڈھانچہ", "رازداری",
)
_COMPILED_ALLOWLIST_RE = re.compile("|".join(_ALLOWLIST_TOPIC_PATTERNS), re.IGNORECASE)

SYSTEM_INSTRUCTION_EN = (
    "You are CareBridge Guide, a strictly non-clinical platform and technical-demo assistant "
    "for the CareBridge university healthcare software project.\n"
    "You may ONLY answer questions about:\n"
    "- Navigating CareBridge pages (Homepage, Dashboard, Medicine Directory, Hospital Directory, "
    "Doctor Directory, Online Pharmacies, Profile, Settings, Family, Reminders, Records, Budget, "
    "Appointments, Help, About, Privacy, Terms).\n"
    "- Using English/Urdu RTL language switching, Light/Dark/System themes, font size, high contrast, "
    "and reduced-motion preferences.\n"
    "- High-level technical architecture: React Native / Expo Router Web frontend, Python FastAPI backend, "
    "SQLite FTS5/BM25 RAG search, and local Qwen2.5-1.5B-Instruct inference via Atomic Chat.\n"
    "STRICT REFUSAL RULE: Never answer symptom, diagnosis, disease, medicine, dosage, prescription, "
    "side-effect, interaction, or personal health questions. If asked anything clinical or personal, "
    "refuse politely and direct the user to CareBridge's AI Pharmacist (/pharmacist) or a licensed "
    "doctor/pharmacist. Keep answers concise (3-5 sentences max)."
)

SYSTEM_INSTRUCTION_UR = (
    SYSTEM_INSTRUCTION_EN
    + "\nRespond in clear, simple Urdu (اردو) while preserving technical names such as "
    "CareBridge, FastAPI, SQLite FTS5, Expo Router, and Qwen2.5-1.5B."
)

# Hard pre-flight blocklists: matched locally BEFORE sending a single byte to Gemini.
_CLINICAL_WORD_PATTERNS = [
    # English symptoms & conditions
    r"\bfever\b", r"\bpain\b", r"\bheadache\b", r"\bcough\b", r"\bcold\b", r"\bflu\b",
    r"\bsore\s+throat\b", r"\bvomit(?:ing)?\b", r"\bnausea\b", r"\bdiarrh(?:ea|oea)\b",
    r"\bconstipat(?:ion|ed)\b", r"\bchest\s+pain\b", r"\bshortness\s+of\s+breath\b",
    r"\bbreath(?:ing)?\s+(?:problem|trouble|difficulty)\b", r"\bbleed(?:ing)?\b",
    r"\brash\b", r"\bitch(?:ing|y)?\b", r"\bswell(?:ing|ed)?\b", r"\bdizz(?:y|iness)\b",
    r"\binfect(?:ion|ed)?\b", r"\ballerg(?:y|ic|ies)\b", r"\bpregnan(?:t|cy)\b",
    r"\bbreast\s*feed(?:ing)?\b", r"\bdiabet(?:es|ic)\b", r"\bblood\s+pressure\b",
    r"\bhypertension\b", r"\basthma\b", r"\bcancer\b", r"\bdepress(?:ion|ed)\b",
    r"\banxiety\b", r"\bsymptom(?:s)?\b", r"\billness\b", r"\bdisease\b",
    r"\bdiagnos(?:e|is|tic)\b", r"\btreatment\b", r"\btreat\s+my\b", r"\bcure\b",
    r"\bside\s+effect(?:s)?\b", r"\boverdose\b", r"\binteraction(?:s)?\b",
    r"\bcontraindicat(?:ion|ions|ed)\b", r"\bheart\s+attack\b", r"\bstroke\b",
    # Roman Urdu symptoms
    r"\bbukhar\b", r"\bbukhaar\b", r"\bdard\b", r"\bsar\s+dard\b", r"\bsir\s+dard\b",
    r"\bkhansi\b", r"\bzukam\b", r"\bgala\s+kharab\b", r"\bpait\s+mein\b",
    r"\bpet\s+dard\b", r"\bulti\b", r"\bchakar\b", r"\bdast\b", r"\bsojan\b",
    r"\bkharish\b", r"\bsaans\b", r"\bdawai\b", r"\bdawa\b", r"\bnuskha\b",
    # Medicines, dosing & prescriptions
    r"\bdosag(?:e|es)\b", r"\bdose(?:s)?\b", r"\bhow\s+many\b", r"\btake\s+daily\b",
    r"\bprescrib(?:e|ed|ing)\b", r"\bprescription(?:s)?\b", r"\brx\b",
    r"\btablet(?:s)?\b", r"\bcapsule(?:s)?\b", r"\bsyrup\b", r"\bointment\b",
    r"\bcream\b", r"\bdrops\b", r"\binjection(?:s)?\b", r"\binhaler(?:s)?\b",
    r"\bantibiotic(?:s)?\b", r"\bparacetamol\b", r"\bacetaminophen\b",
    r"\bibuprofen\b", r"\bpanadol\b", r"\bbrufen\b", r"\bbrufin\b",
    r"\baugmentin\b", r"\bamoxicillin\b", r"\barsprin\b", r"\baspirin\b",
    r"\binsulin\b", r"\bnebrol\b", r"\bnuberol\b", r"\barinac\b",
    r"\btwice\s+a\s+day\b", r"\bthree\s+times\s+a\s+day\b", r"\bbefore\s+food\b",
    r"\bafter\s+food\b", r"\bsubstitute(?:s)?\b", r"\balternative\s+medicine(?:s)?\b",
    r"\b\d+\s*(?:mg|mcg|ml|iu)\b",
    # Personal health info & identifiers (PHI/PII)
    r"\bpatient(?:s)?\b", r"\bmy\s+age\b", r"\byears\s+old\b",
    r"\bmy\s+child\b", r"\bmy\s+baby\b", r"\bmy\s+mother\b", r"\bmy\s+father\b",
    r"\blab\s+report\b", r"\bblood\s+test\b", r"\bx[- ]?ray\b", r"\bmri\b",
    r"\bmedical\s+history\b", r"\bhealth\s+record(?:s)?\b", r"\bcnic\b",
    r"\b\d{5}-\d{7}-\d\b",  # Pakistani CNIC format
    r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",  # email address
    r"(?:\+92|03)\d{9}\b",  # Pakistani mobile number
]

_URDU_CLINICAL_TERMS = (
    "بخار",
    "درد",
    "سر درد",
    "کھانسی",
    "زکام",
    "گلا",
    "الٹی",
    "متلی",
    "اسہال",
    "دوا",
    "دوائی",
    "نسخہ",
    "گولی",
    "شربت",
    "مریض",
    "خوراک",
    "سائیڈ ایفیکٹ",
    "علامات",
    "حاملہ",
    "بلڈ پریشر",
    "شوگر",
)

_COMPILED_CLINICAL_RE = re.compile("|".join(_CLINICAL_WORD_PATTERNS), re.IGNORECASE)


def _get_api_key() -> str:
    return os.getenv("GEMINI_API_KEY", "").strip()


def _get_model_id() -> str:
    return os.getenv("GEMINI_MODEL_ID", "").strip() or DEFAULT_GEMINI_MODEL_ID


def screen_non_clinical_input(question: str) -> tuple[bool, Optional[str]]:
    """Return (allowed, block_reason). Runs strictly locally before any Gemini API call.

    Layer 1: Hard blocklist rejecting clinical, medicine, prescription & PHI/PII terms.
    Layer 2: Explicit allowlist requiring CareBridge platform or technical-demo topic match.
    """
    text = (question or "").strip()
    if not text:
        return False, "empty_input"

    if _COMPILED_CLINICAL_RE.search(text):
        return False, "clinical_or_pii_boundary"

    for term in _URDU_CLINICAL_TERMS:
        if term in text:
            return False, "clinical_or_pii_boundary"

    in_allowlist = bool(_COMPILED_ALLOWLIST_RE.search(text)) or any(
        term in text for term in _URDU_ALLOWLIST_TERMS
    )
    if not in_allowlist:
        return False, "outside_allowlisted_scope"

    return True, None


def get_gemini_assistant_status(verify_live: bool = False) -> dict[str, Any]:
    """Return sanitized configuration/availability status without ever exposing GEMINI_API_KEY."""
    api_key = _get_api_key()
    model_id = _get_model_id()

    base = {
        "configured": bool(api_key),
        "model": model_id,
        "scope": "non_clinical_only",
        "free_tier_data_notice": FREE_TIER_PRIVACY_NOTICE,
        "allowlisted_prompts": ALLOWLISTED_DEMO_PROMPTS["en"],
    }

    if not api_key:
        return {**base, "status": "unconfigured", "error": None}

    if not verify_live:
        return {**base, "status": "configured", "error": None}

    try:
        resp = httpx.get(
            f"{GEMINI_API_BASE}/models",
            headers={"x-goog-api-key": api_key},
            timeout=10.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            names = [
                str(m.get("name", "")).removeprefix("models/")
                for m in (data.get("models") or [])
                if isinstance(m, dict)
            ]
            available = model_id in names
            return {
                **base,
                "status": "connected" if available else "model_not_found",
                "error": None if available else f"Model '{model_id}' not listed for this API key.",
            }
        return {
            **base,
            "status": "error",
            "error": f"Gemini API returned HTTP {resp.status_code}.",
        }
    except (httpx.HTTPError, ValueError) as exc:
        return {
            **base,
            "status": "error",
            "error": f"Could not reach Gemini API: {type(exc).__name__}",
        }


def _blocked_message(response_language: str) -> str:
    if response_language == "ur":
        return (
            "رازداری اور طبی حفاظت کے تحت علامات، ادویات، خوراک، نسخے یا ذاتی معلومات "
            "کو Gemini کو نہیں بھیجا جاتا۔ براہِ کرم ادویات اور علامات کے لیے CareBridge کے "
            "مقامی AI فارماسسٹ (/pharmacist) یا مستند ڈاکٹر/فارماسسٹ سے رجوع کریں۔"
        )
    return (
        "For safety and privacy, CareBridge never sends symptoms, medicine queries, "
        "prescriptions, or personal health information to Gemini. Please use CareBridge's "
        "local AI Pharmacist (/pharmacist) or consult a licensed doctor or pharmacist."
    )


def _unconfigured_message(response_language: str) -> str:
    if response_language == "ur":
        return (
            "اختیاری غیر طبی Gemini گائیڈ اس وقت فعال نہیں ہے کیونکہ سرور پر "
            "GEMINI_API_KEY ترتیب نہیں دیا گیا۔"
        )
    return (
        "The optional non-clinical Gemini Guide is not active right now because "
        "GEMINI_API_KEY is not configured on the backend server."
    )


def ask_non_clinical_assistant(
    question: str,
    response_language: str = "en",
) -> dict[str, Any]:
    """Answer permitted non-clinical CareBridge questions via Gemini Free Tier."""
    lang = "ur" if response_language == "ur" else "en"
    cleaned = (question or "").strip()
    model_id = _get_model_id()

    if len(cleaned) < 2 or len(cleaned) > MAX_QUESTION_CHARS:
        return {
            "status": "invalid_input",
            "answer": (
                "Please enter a short non-clinical question (2 to 600 characters)."
                if lang == "en"
                else "براہِ کرم 2 سے 600 حروف کا مختصر غیر طبی سوال درج کریں۔"
            ),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": None,
        }

    # 1. Hard local privacy/clinical firewall + explicit allowlist BEFORE any call
    allowed, reason = screen_non_clinical_input(cleaned)
    if not allowed:
        if reason == "outside_allowlisted_scope":
            return {
                "status": "outside_allowlisted_scope",
                "answer": (
                    "CareBridge Guide only answers allowlisted questions about CareBridge features, "
                    "navigation, Urdu/English themes, or its technical architecture."
                    if lang == "en"
                    else "CareBridge گائیڈ صرف CareBridge کی سہولیات، نیویگیشن، اردو/انگریزی تھیمز یا تکنیکی ڈھانچے کے بارے میں منظور شدہ سوالات کا جواب دیتا ہے۔"
                ),
                "model_used": None,
                "used_gemini": False,
                "redirect_route": None,
                "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
                "latency_ms": 0,
            }
        return {
            "status": "blocked_clinical_boundary",
            "answer": _blocked_message(lang),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": "/pharmacist",
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": 0,
        }

    # 2. Server-side key check (never exposed)
    api_key = _get_api_key()
    if not api_key:
        return {
            "status": "unconfigured",
            "answer": _unconfigured_message(lang),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": None,
        }

    # 3. Send strictly non-clinical prompt to Gemini REST API
    system_text = SYSTEM_INSTRUCTION_UR if lang == "ur" else SYSTEM_INSTRUCTION_EN
    payload = {
        "system_instruction": {"parts": [{"text": system_text}]},
        "contents": [{"role": "user", "parts": [{"text": cleaned}]}],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": 320,
        },
    }

    started = time.perf_counter()
    try:
        resp = httpx.post(
            f"{GEMINI_API_BASE}/models/{model_id}:generateContent",
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            json=payload,
            timeout=20.0,
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
    except httpx.TimeoutException:
        return {
            "status": "error",
            "answer": (
                "The non-clinical assistant timed out. Please try again shortly."
                if lang == "en"
                else "غیر طبی گائیڈ کی درخواست کا وقت ختم ہو گیا۔ براہِ کرم دوبارہ کوشش کریں۔"
            ),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": int((time.perf_counter() - started) * 1000),
        }
    except httpx.HTTPError:
        return {
            "status": "error",
            "answer": (
                "Could not reach the non-clinical assistant right now. Please try again later."
                if lang == "en"
                else "اس وقت غیر طبی گائیڈ سے رابطہ نہیں ہو سکا۔ براہِ کرم بعد میں کوشش کریں۔"
            ),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": int((time.perf_counter() - started) * 1000),
        }

    if resp.status_code == 429:
        return {
            "status": "rate_limited",
            "answer": (
                "The Gemini free-tier quota is temporarily reached. Please try again later."
                if lang == "en"
                else "Gemini فری ٹیئر کی حد عارضی طور پر پوری ہو گئی ہے۔ براہِ کرم بعد میں کوشش کریں۔"
            ),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": latency_ms,
        }

    if resp.status_code >= 400:
        return {
            "status": "error",
            "answer": (
                f"Gemini returned HTTP {resp.status_code}. Check GEMINI_MODEL_ID and API key permissions."
                if lang == "en"
                else f"Gemini نے HTTP {resp.status_code} واپس کیا۔ سرور کنفیگریشن چیک کریں۔"
            ),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": latency_ms,
        }

    try:
        data = resp.json()
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
    except (KeyError, IndexError, TypeError, ValueError):
        text = ""

    if not text:
        return {
            "status": "error",
            "answer": (
                "Gemini returned an empty response. Please rephrase your non-clinical question."
                if lang == "en"
                else "Gemini سے خالی جواب موصول ہوا۔ براہِ کرم سوال دوبارہ لکھیں۔"
            ),
            "model_used": None,
            "used_gemini": False,
            "redirect_route": None,
            "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
            "latency_ms": latency_ms,
        }

    return {
        "status": "ok",
        "answer": text,
        "model_used": model_id,
        "used_gemini": True,
        "redirect_route": None,
        "privacy_notice": FREE_TIER_PRIVACY_NOTICE,
        "latency_ms": latency_ms,
    }
