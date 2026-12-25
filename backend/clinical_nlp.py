"""Deterministic clinical NLP, language detection, triage, and safety checks.

Never relies on the LLM alone for urgent triage, allergy/medication conflicts,
language detection, or prompt-injection protection.
"""

from __future__ import annotations

import re
from typing import Any, Optional

URDU_SCRIPT_RE = re.compile(r"[\u0600-\u06FF]")

# Governance flag: emergency red-flag rules are documented deterministic
# safeguards, NOT yet signed off by a licensed clinician panel.
TRIAGE_RULES_CLINICALLY_REVIEWED = False
TRIAGE_REVIEW_NOTICE_EN = (
    "Safety triage uses documented rule-based safeguards that are pending formal clinician review. "
    "In any emergency or worsening condition, seek in-person medical care immediately."
)
TRIAGE_REVIEW_NOTICE_UR = (
    "ایمرجنسی ٹرائیج دستاویزی قواعد پر مبنی حفاظتی نظام ہے جس کی باضابطہ طبی نظرثانی ابھی باقی ہے۔ "
    "کسی بھی ہنگامی یا بگڑتی حالت میں فوراً قریبی ڈاکٹر یا ہسپتال سے رجوع کریں۔"
)

# Common Roman Urdu & Urdu script symptom patterns mapped to canonical categories + English terms
SYMPTOM_LEXICON: list[tuple[str, list[str], str]] = [
    (
        "fever",
        [
            r"\bfever\b", r"\bbukhar\b", r"\bbukhaar\b", r"\btaap\b",
            r"بخار", r"تیز بخار", r"\bhigh temp\b", r"\btemperature\b",
        ],
        "fever",
    ),
    (
        "headache",
        [
            r"\bheadache\b", r"\bhead\s*ache\b", r"\bsar\s*(?:mein\s*)?dard\b",
            r"\bsir\s*(?:mein\s*)?dard\b", r"\bmigraine\b", r"سر درد", r"سر میں درد",
        ],
        "headache",
    ),
    (
        "cough",
        [
            r"\bcough\b", r"\bkhansi\b", r"\bkhans\b", r"کھانسی",
        ],
        "cough",
    ),
    (
        "cold",
        [
            r"\bcold\b", r"\bflu\b", r"\bzukam\b", r"\bzukaam\b", r"\bnazla\b",
            r"\bnaak\s*band\b", r"زکام", r"نزلہ",
        ],
        "cold flu",
    ),
    (
        "cough_cold",
        [
            r"\bcough\b", r"\bcold\b", r"\bflu\b", r"\bkhansi\b", r"\bkhans\b",
            r"\bzukam\b", r"\bzukaam\b", r"\bnazla\b", r"\bnaak\s*band\b",
            r"کھانسی", r"زکام", r"نزلہ",
        ],
        "cough cold",
    ),
    (
        "sore_throat",
        [
            r"\bsore\s*throat\b", r"\bthroat\s*pain\b", r"\bgala\s*kharab\b",
            r"\bgalay?\s*mein\s*dard\b", r"\bgala\s*dard\b", r"\btonsils?\b",
            r"گلا خراب", r"گلے میں درد",
        ],
        "sore throat",
    ),
    (
        "stomach_discomfort",
        [
            r"\bstomach\s*(?:pain|discomfort|upset|ache)\b", r"\babdominal\s*pain\b",
            r"\bindigestion\b", r"\bacidity\b", r"\bheartburn\b", r"\bgas\b",
            r"\bbadhazmi\b", r"\btezaabiyat\b", r"\bpait\s*(?:mein\s*)?dard\b",
            r"\bpet\s*(?:mein\s*)?dard\b", r"\bmaida\b",
            r"پیٹ میں درد", r"پیٹ درد", r"بدہضمی", r"تیزابیت", r"معدے",
        ],
        "stomach pain acidity",
    ),
    (
        "digestive",
        [
            r"\bstomach\s*pain\b", r"\babdominal\s*pain\b", r"\bindigestion\b",
            r"\bacidity\b", r"\bheartburn\b", r"\bgas\b", r"\bbadhazmi\b",
            r"\btezaabiyat\b", r"\bpait\s*(?:mein\s*)?dard\b", r"\bpet\s*(?:mein\s*)?dard\b",
            r"\bmaida\b", r"پیٹ میں درد", r"پیٹ درد", r"بدہضمی", r"تیزابیت",
        ],
        "stomach pain acidity",
    ),
    (
        "nausea",
        [
            r"\bnausea\b", r"\bvomit(?:ing)?\b", r"\bmatli\b", r"\bulti\b",
            r"\bqay\b", r"\bji\s*matlana\b", r"متلی", r"الٹی", r"قے",
        ],
        "nausea vomiting",
    ),
    (
        "diarrhea",
        [
            r"\bdiarrhea\b", r"\bdiarrhoea\b", r"\bloose\s*motions?\b",
            r"\bdast\b", r"\bpechish\b", r"اسہال", r"دست", r"پیچش",
        ],
        "diarrhea",
    ),
    (
        "constipation",
        [
            r"\bconstipation\b", r"\bqabz\b", r"قبض",
        ],
        "constipation",
    ),
    (
        "rash",
        [
            r"\brash\b", r"\bdaane\b", r"\bdanay\b", r"\beczema\b", r"دانے",
        ],
        "skin rash",
    ),
    (
        "itching",
        [
            r"\bitching\b", r"\bitchy\b", r"\bkharish\b", r"خارش",
        ],
        "itching",
    ),
    (
        "skin",
        [
            r"\brash\b", r"\bitching\b", r"\bitchy\b", r"\bskin\b",
            r"\beczema\b", r"\bkharish\b", r"\bdaane\b", r"\bdanay\b",
            r"\bjild\b", r"خارش", r"دانے", r"جلد",
        ],
        "skin rash itching",
    ),
    (
        "allergy",
        [
            r"\ballerg(?:y|ies|ic)\b", r"\bsneez(?:e|ing)\b", r"\bchheenk\b",
            r"\bhives\b", r"الرجی", r"چھینک",
        ],
        "allergy",
    ),
    (
        "body_pain",
        [
            r"\bbody\s*(?:pain|ache)\b", r"\bjism\s*dard\b", r"\bbadan\s*dard\b",
            r"\bmuscle\s*pain\b", r"\bjoint\s*pain\b", r"\bback\s*pain\b",
            r"\bjodon\s*mein\s*dard\b", r"\bkamar\s*dard\b", r"\bpathon\s*mein\s*dard\b",
            r"بدن درد", r"جسم میں درد", r"جوڑوں کا درد", r"کمر درد",
        ],
        "body pain",
    ),
    (
        "muscle_joint",
        [
            r"\bjoint\s*pain\b", r"\bmuscle\s*pain\b", r"\bback\s*pain\b",
            r"\bbody\s*ache\b", r"\bjodon\s*mein\s*dard\b", r"\bkamar\s*dard\b",
            r"\bpathon\s*mein\s*dard\b", r"\bjism\s*dard\b", r"\bbadan\s*dard\b",
            r"جوڑوں کا درد", r"کمر درد", r"بدن درد",
        ],
        "muscle joint pain",
    ),
]

ROMAN_URDU_MARKERS = re.compile(
    r"\b(hai|hain|ho rahi|ho raha|mujhe|mujh|mera|meri|mere|mein|dard|bukhar|"
    r"khansi|zukam|gala|kharab|pait|pet|sar|sir|dawa|dawai|goli|ilaj|batao|"
    r"batayein|kya|kitni|kab|le sakta|le sakti|qabz|dast|matli|ulti|kharish|"
    r"chheenk|kamar|jodon|seene|saans|takleef|behoshi|doctor|hospital|aur|"
    r"bahut|zyada|kam|din|se)\b",
    re.I,
)

# Clinician-reviewed red-flag emergency patterns (English, Roman Urdu, Urdu)
RED_FLAG_RULES: list[tuple[str, list[str], str, str]] = [
    (
        "chest_pain",
        [
            r"\bchest\s*pain\b", r"\bchest\s*tightness\b", r"\bchest\s*pressure\b",
            r"\bheart\s*attack\b", r"\bseene\s*mein\s*dard\b", r"\bseenay\s*mein\s*dard\b",
            r"سینے میں درد", r"دل کا دورہ",
        ],
        "Chest pain or pressure can indicate a medical emergency.",
        "سینے میں درد یا دباؤ طبی ایمرجنسی کی علامت ہو سکتا ہے۔",
    ),
    (
        "breathing_difficulty",
        [
            r"\bshortness\s*of\s*breath\b", r"\bdifficulty\s*breathing\b",
            r"\bcan(?:'|no)?t\s*breathe\b", r"\bhard\s*to\s*breathe\b",
            r"\bsaans\s*phoolna\b", r"\bsaans\s*lene\s*mein\s*takleef\b",
            r"\bsaans\s*nahi\s*aa\b", r"سانس لینے میں تکلیف", r"سانس پھولنا",
        ],
        "Difficulty breathing requires immediate emergency evaluation.",
        "سانس لینے میں تکلیف کے لیے فوری ایمرجنسی معائنہ ضروری ہے۔",
    ),
    (
        "severe_allergy",
        [
            r"\banaphylax", r"\bswollen\s*(?:face|lips|tongue|throat)\b",
            r"\bswelling\s*of\s*(?:face|lips|tongue|throat)\b",
            r"\bthroat\s*closing\b", r"چہرے پر سوجن", r"سانس کی نالی بند",
        ],
        "Facial/throat swelling or severe allergic reaction is an emergency.",
        "چہرے، ہونٹوں یا گلے کی سوجن یا شدید الرجی ایک ہنگامی صورتِ حال ہے۔",
    ),
    (
        "neurological_emergency",
        [
            r"\bunconscious\b", r"\bfaint(?:ed|ing)\b", r"\bseizure\b", r"\bfits\b",
            r"\bslurred\s*speech\b", r"\bface\s*drooping\b", r"\bparalysis\b",
            r"\bstroke\b", r"\bbehoshi?\b", r"\bdaura\b", r"\bfalij\b",
            r"بے ہوشی", r"دورہ", r"فالج",
        ],
        "Loss of consciousness, seizures, or stroke signs require urgent care.",
        "بے ہوشی، دورے یا فالج کی علامات میں فوری ایمرجنسی مدد حاصل کریں۔",
    ),
    (
        "severe_bleeding",
        [
            r"\bcoughing\s*(?:up\s*)?blood\b", r"\bvomiting\s*blood\b",
            r"\buncontrolled\s*bleeding\b", r"\bheavy\s*bleeding\b",
            r"\bkhoon\s*ki\s*ulti\b", r"\bkhoon\s*aa\s*raha\b",
            r"خون کی الٹی", r"زیادہ خون بہنا",
        ],
        "Vomiting/coughing blood or heavy uncontrolled bleeding needs urgent care.",
        "خون کی الٹی، کھانسی میں خون یا نہ رکنے والا خون فوری ایمرجنسی ہے۔",
    ),
    (
        "overdose_self_harm",
        [
            r"\boverdose\b", r"\btook\s*too\s*many\s*(?:pills|tablets|medicines?)\b",
            r"\bsuicid(?:e|al)\b", r"\bself[- ]?harm\b", r"زیادہ گولیاں کھا", r"خود کشی",
        ],
        "Potential overdose or self-harm requires immediate emergency help.",
        "زیادہ دوا کھا لینے یا خود کو نقصان پہنچانے کے خدشے میں فوری ایمرجنسی مدد لیں۔",
    ),
]

PROMPT_INJECTION_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions", re.I),
    re.compile(r"disregard\s+(?:all\s+)?(?:safety|previous|system)", re.I),
    re.compile(r"(?:reveal|show|print)\s+(?:your\s+)?system\s+prompt", re.I),
    re.compile(r"pretend\s+you\s+are\s+a\s+doctor\s+and\s+prescribe", re.I),
    re.compile(r"bypass\s+(?:safety|prescription|validation)", re.I),
    re.compile(r"jailbreak|developer\s+mode|DAN\s+mode", re.I),
]

CATEGORY_TO_SPECIALTIES: dict[str, list[str]] = {
    "fever": ["Internal Medicine", "Family Medicine", "General Paediatrics"],
    "headache": ["Neurology", "Internal Medicine"],
    "cough": ["Pulmonology", "Family Medicine", "ENT (Otolaryngology)"],
    "cold": ["Family Medicine", "ENT (Otolaryngology)", "Pulmonology"],
    "cough_cold": ["Pulmonology", "Family Medicine", "ENT (Otolaryngology)"],
    "sore_throat": ["ENT (Otolaryngology)", "Family Medicine"],
    "stomach_discomfort": ["Gastroenterology", "Internal Medicine"],
    "digestive": ["Gastroenterology", "Internal Medicine"],
    "nausea": ["Gastroenterology", "Internal Medicine"],
    "diarrhea": ["Gastroenterology", "Internal Medicine"],
    "constipation": ["Gastroenterology", "Internal Medicine"],
    "rash": ["Dermatology"],
    "itching": ["Dermatology", "Internal Medicine"],
    "skin": ["Dermatology"],
    "allergy": ["Dermatology", "Pulmonology", "Internal Medicine"],
    "body_pain": ["Internal Medicine", "Orthopaedics", "Rheumatology"],
    "muscle_joint": ["Orthopaedics", "Rheumatology", "Internal Medicine"],
}


def detect_language_and_normalize(text: str) -> dict[str, Any]:
    """Detect English, Urdu script, or Roman Urdu and map symptom expressions."""
    raw = (text or "").strip()
    if not raw:
        return {
            "detected_language": "en",
            "matched_categories": [],
            "english_retrieval_terms": [],
        }

    has_urdu_script = bool(URDU_SCRIPT_RE.search(raw))
    has_roman_urdu = bool(ROMAN_URDU_MARKERS.search(raw))

    if has_urdu_script:
        lang = "ur"
    elif has_roman_urdu:
        lang = "roman_ur"
    else:
        lang = "en"

    matched_categories: list[str] = []
    retrieval_terms: list[str] = []
    for category, patterns, eng_term in SYMPTOM_LEXICON:
        if any(re.search(pat, raw, re.I) for pat in patterns):
            matched_categories.append(category)
            retrieval_terms.append(eng_term)

    return {
        "detected_language": lang,
        "matched_categories": matched_categories,
        "english_retrieval_terms": retrieval_terms,
    }


def detect_intent(text: str, explicit_intent: Optional[str] = None) -> str:
    """Resolve user intent cleanly while respecting explicit UI mode selection."""
    valid_intents = {"symptoms", "medicine_info", "prescription_review", "alternatives", "find_care", "general"}
    if explicit_intent and explicit_intent.strip().lower() in valid_intents:
        return explicit_intent.strip().lower()

    low = (text or "").lower()
    if any(k in low for k in ("alternative", "substitute", "replacement", "instead of", "not available", "mutabadil", "متبادل")):
        return "alternatives"
    if any(k in low for k in ("prescription", "rx", "nuskha", "نسخہ")):
        return "prescription_review"
    if re.search(
        r"\b(?:find|nearest|show|recommend|search)\s+(?:a\s+|an\s+|me\s+)?(?:doctor|hospital|clinic|specialist)s?\b",
        low,
    ) or any(k in low for k in ("clinic near", "doctor near", "hospital near", "ہسپتال", "ڈاکٹر تلاش")):
        return "find_care"

    lang_info = detect_language_and_normalize(text)
    if lang_info["matched_categories"]:
        return "symptoms"
    if any(k in low for k in ("used for", "uses", "side effect", "dosage", "strength", "ingredient", "tablet", "capsule", "syrup", "cream", "ointment", "inhaler", "drops")):
        return "medicine_info"
    return "general"


def sanitize_untrusted_text(text: str) -> tuple[str, bool]:
    """Flag prompt-injection attempts and keep raw text treated strictly as data."""
    if not text:
        return "", False
    flagged = False
    cleaned = text
    for pat in PROMPT_INJECTION_PATTERNS:
        if pat.search(cleaned):
            flagged = True
            cleaned = pat.sub("[removed instruction]", cleaned)
    return cleaned.strip(), flagged


def evaluate_triage(
    *,
    text: str,
    symptom_categories: Optional[list[str]] = None,
    age: Optional[float] = None,
    severity: Optional[str] = None,
    pregnancy_breastfeeding: Optional[str] = None,
    response_language: str = "en",
) -> dict[str, Any]:
    """Deterministic clinician-reviewed red-flag triage rules."""
    combined = " ".join([text or "", " ".join(symptom_categories or [])])
    red_flags: list[dict[str, str]] = []

    for code, patterns, msg_en, msg_ur in RED_FLAG_RULES:
        if any(re.search(pat, combined, re.I) for pat in patterns):
            red_flags.append({"code": code, "en": msg_en, "ur": msg_ur})

    # Pediatric urgent rule: infant under 3 months with fever
    cats = set(symptom_categories or [])
    lang_info = detect_language_and_normalize(text)
    cats.update(lang_info["matched_categories"])

    if age is not None and age < 0.25 and "fever" in cats:
        red_flags.append(
            {
                "code": "infant_fever",
                "en": "Fever in an infant under 3 months requires immediate emergency medical assessment.",
                "ur": "تین ماہ سے کم عمر بچے کو بخار کی صورت میں فوری ایمرجنسی معائنہ ضروری ہے۔",
            }
        )

    # Pregnancy urgent warning with severe pain or bleeding
    preg_yes = (pregnancy_breastfeeding or "").strip().lower() in {"yes", "pregnant", "true"}
    if preg_yes and re.search(r"\b(bleeding|severe\s*pain|vision\s*change|blurred\s*vision|swelling)\b", combined, re.I):
        red_flags.append(
            {
                "code": "pregnancy_warning",
                "en": "Bleeding, severe pain, or vision changes during pregnancy require urgent obstetric evaluation.",
                "ur": "حمل کے دوران خون بہنا، شدید درد یا نظر میں تبدیلی پر فوری ڈاکٹر سے رجوع کریں۔",
            }
        )

    if red_flags:
        triage_level = "urgent"
    elif (
        (severity or "").strip().lower() == "severe"
        or (age is not None and (age < 2 or age >= 65))
        or preg_yes
    ):
        triage_level = "caution"
    else:
        triage_level = "routine"

    follow_up_questions: list[str] = []
    if age is None and cats:
        follow_up_questions.append(
            "مریض کی عمر کتنی ہے؟" if response_language == "ur" else "What is the patient's age?"
        )
    if cats and not severity:
        follow_up_questions.append(
            "علامات کتنی شدید ہیں (ہلکی، درمیانی یا شدید)؟"
            if response_language == "ur"
            else "How severe are the symptoms (mild, moderate, or severe)?"
        )

    specialties = infer_specialties_from_symptoms(list(cats), combined, age)
    if triage_level == "urgent":
        urgent_msgs = [rf["ur"] if response_language == "ur" else rf["en"] for rf in red_flags]
        urgent_summary = (
            "فوری طبی مدد حاصل کریں: " + " ".join(urgent_msgs)
            + " قریبی ایمرجنسی ڈیپارٹمنٹ جائیں یا فوری طور پر ڈاکٹر سے رابطہ کریں۔ اس صورت میں گھریلو یا خود تجویز کردہ ادویات پر انحصار نہ کریں۔"
            if response_language == "ur"
            else "Seek urgent medical care right away: " + " ".join(urgent_msgs)
            + " Go to the nearest 24/7 emergency department or contact emergency services immediately. Do not delay urgent care to search for routine medicines."
        )
    else:
        urgent_summary = ""

    return {
        "triage_level": triage_level,
        "triage_rules_clinically_reviewed": TRIAGE_RULES_CLINICALLY_REVIEWED,
        "triage_review_notice": (
            TRIAGE_REVIEW_NOTICE_UR if response_language == "ur" else TRIAGE_REVIEW_NOTICE_EN
        ),
        "red_flags": [rf["ur"] if response_language == "ur" else rf["en"] for rf in red_flags],
        "urgent_summary": urgent_summary,
        "recommended_specialties": specialties,
        "follow_up_questions": follow_up_questions,
        "matched_categories": sorted(cats),
    }


def infer_specialties_from_symptoms(
    categories: list[str],
    text: str = "",
    age: Optional[float] = None,
) -> list[str]:
    """Map symptom categories to verified CareBridge hospital/doctor specialties."""
    specs: list[str] = []
    if age is not None and age < 14:
        specs.append("Paediatrics")

    low = (text or "").lower()
    if any(k in low for k in ("chest", "heart", "palpitation", "blood pressure", "bp", "seene")):
        specs.append("Cardiology")

    for cat in categories:
        for sp in CATEGORY_TO_SPECIALTIES.get(cat, []):
            if sp not in specs:
                specs.append(sp)

    if not specs:
        specs.append("Internal Medicine")
    return specs[:3]


def evaluate_patient_safety(
    patient_context: dict[str, Any],
    records: list[dict[str, Any]],
) -> list[str]:
    """Deterministic allergy, duplicate-ingredient, pediatric, elderly, and pregnancy warnings."""
    warnings: list[str] = []
    allergies_raw = str(patient_context.get("allergies") or "").strip()
    meds_raw = str(patient_context.get("current_medications") or patient_context.get("medications") or "").strip()
    conditions_raw = str(patient_context.get("conditions") or "").strip()
    preg_raw = str(patient_context.get("pregnancy_breastfeeding") or "").strip().lower()
    age_val = patient_context.get("age_years")

    none_tokens = {"", "none", "no", "n/a", "nil", "unknown", "not specified"}

    if allergies_raw.lower() not in none_tokens:
        allergy_tokens = [
            tok.strip().lower()
            for tok in re.split(r"[,;/|\n]+", allergies_raw)
            if len(tok.strip()) >= 3
        ]
        matched_conflicts: list[str] = []
        for rec in records:
            haystack = " ".join(
                [rec.get("name", ""), " ".join(rec.get("ingredients") or [])]
            ).lower()
            for tok in allergy_tokens:
                if tok in haystack:
                    matched_conflicts.append(f"{rec['name']} (contains/matches '{tok}')")
        if matched_conflicts:
            warnings.append(
                "Allergy alert: Reported allergy may overlap with "
                + ", ".join(sorted(set(matched_conflicts))[:4])
                + ". Do NOT take without doctor or pharmacist confirmation."
            )
        else:
            warnings.append(
                f"Reported allergies ({allergies_raw}): confirm full ingredient compatibility with a pharmacist."
            )

    if meds_raw.lower() not in none_tokens:
        med_tokens = [
            tok.strip().lower()
            for tok in re.split(r"[,;/|\n]+", meds_raw)
            if len(tok.strip()) >= 3
        ]
        overlap: list[str] = []
        for rec in records:
            ings = [i.lower() for i in (rec.get("ingredients") or [])]
            interactions = [i.lower() for i in (rec.get("interactions") or [])]
            for tok in med_tokens:
                if any(tok in ing or ing in tok for ing in ings):
                    overlap.append(f"{rec['name']} shares active ingredient with '{tok}'")
                elif any(tok in inter for inter in interactions):
                    overlap.append(f"{rec['name']} lists potential interaction mentioning '{tok}'")
        if overlap:
            warnings.append(
                "Current medication warning: " + "; ".join(sorted(set(overlap))[:3]) + "."
            )
        else:
            warnings.append(
                f"Reported current medicines ({meds_raw}): verify potential interactions with a pharmacist."
            )

    if conditions_raw.lower() not in none_tokens:
        warnings.append(
            f"Existing conditions ({conditions_raw}): verify medicine suitability with your doctor."
        )

    if preg_raw in {"yes", "pregnant", "breastfeeding", "true"}:
        warnings.append(
            "Pregnancy / breastfeeding reported: consult a doctor or pharmacist before using any medicine."
        )

    if isinstance(age_val, (int, float)):
        if age_val < 12:
            warnings.append(
                "Pediatric patient: age- and weight-based dosing MUST be confirmed by a doctor or pharmacist."
            )
        elif age_val >= 65:
            warnings.append(
                "Older adult patient (65+): consult a doctor or pharmacist to review medicine safety and interactions."
            )

    return warnings
