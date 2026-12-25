"""Honest local OCR capability detection and structured prescription text parsing.

Never guesses unreadable handwriting or installs system software silently.
Supports plain-text extraction immediately, Tesseract OCR when installed
locally, and embedded PDF text extraction when ``pypdf`` is installed.
"""

from __future__ import annotations

import importlib.util
import io
import re
import shutil
from typing import Any, Optional


def get_ocr_capabilities() -> dict[str, Any]:
    tesseract_bin = shutil.which("tesseract")
    has_pytesseract = importlib.util.find_spec("pytesseract") is not None
    has_pil = importlib.util.find_spec("PIL") is not None
    has_pypdf = importlib.util.find_spec("pypdf") is not None

    modes = ["plain_text", "manual_transcription"]
    if tesseract_bin and has_pytesseract and has_pil:
        modes.append("tesseract_ocr")
    if has_pypdf:
        modes.append("pdf_text_extraction")

    return {
        "tesseract_binary": tesseract_bin,
        "tesseract_ready": bool(tesseract_bin and has_pytesseract and has_pil),
        "pypdf_ready": has_pypdf,
        "supported_modes": modes,
    }


def extract_prescription_text(
    *,
    filename: str,
    content_type: str,
    file_bytes: bytes,
) -> tuple[str, str]:
    """Return ``(extracted_text, ocr_status)`` honestly without guessing."""
    lower_name = (filename or "").lower()
    ctype = (content_type or "").lower()

    if ctype == "text/plain" or lower_name.endswith(".txt"):
        return file_bytes.decode("utf-8", errors="replace").strip(), "plain_text_read"

    caps = get_ocr_capabilities()

    if (ctype == "application/pdf" or lower_name.endswith(".pdf")) and caps["pypdf_ready"]:
        try:
            from pypdf import PdfReader  # type: ignore[import-not-found]

            reader = PdfReader(io.BytesIO(file_bytes))
            text = "\n".join(page.extract_text() or "" for page in reader.pages).strip()
            if text:
                return text, "pdf_text_extracted"
            return "", "pdf_no_embedded_text"
        except Exception:
            return "", "ocr_failed"

    if ctype.startswith("image/") and caps["tesseract_ready"]:
        try:
            import pytesseract  # type: ignore[import-not-found]
            from PIL import Image  # type: ignore[import-not-found]

            image = Image.open(io.BytesIO(file_bytes))
            text = str(pytesseract.image_to_string(image)).strip()
            if text:
                return text, "tesseract_ocr"
            return "", "ocr_empty_unreadable"
        except Exception:
            return "", "ocr_failed"

    return "", "ocr_unavailable"


STRENGTH_RE = re.compile(r"\b(\d+(?:\.\d+)?\s*(?:mg|g|mcg|ml|iu|%)(?:\s*/\s*\d+(?:\.\d+)?\s*(?:mg|ml))?)\b", re.I)
FORM_RE = re.compile(r"\b(tablets?|tabs?|capsules?|caps?|syrup|suspension|ointment|cream|gel|lotion|drops?|inhaler|spray|injection|sachet|powder|patch)\b", re.I)
QTY_RE = re.compile(r"\b(?:qty|quantity|dispense|#)\s*[:\-]?\s*(\d{1,3}(?:\s*(?:tablets?|tabs?|capsules?|caps?|bottles?|packs?|sachets?))?)\b", re.I)
DOSAGE_RE = re.compile(r"\b(\d+(?:\.\d+)?\s*(?:tablet|tab|capsule|cap|spoon|tsp|tbsp|ml|drops?|puff|sachet)s?)\b", re.I)
FREQ_RE = re.compile(r"\b(once daily|twice daily|three times (?:a )?day|four times (?:a )?day|every \d+\s*hours?|od|bd|tid|qid|tds|sos|prn|1\+0\+1|1\+1\+1|0\+0\+1)\b", re.I)
TIMING_RE = re.compile(r"\b(morning(?:\s*(?:and|&)\s*(?:evening|night))?|afternoon|evening|at night|bedtime|before sleep|صبح|دوپہر|شام|رات)\b", re.I)
DURATION_RE = re.compile(r"\b(?:for\s*)?(\d{1,2}\s*(?:days?|weeks?|months?))\b", re.I)
FOOD_RE = re.compile(r"\b((?:before|after|with)\s+(?:food|meals?|breakfast|lunch|dinner)|empty stomach|کھانے سے پہلے|کھانے کے بعد)\b", re.I)


def parse_prescription_fields(text: str) -> tuple[dict[str, Optional[str]], list[str]]:
    """Conservatively parse explicitly written prescription fields from text.

    Marks every missing or ambiguous field as uncertain so the user reviews
    and confirms before CareBridge displays anything as confirmed.
    """
    cleaned = (text or "").strip()
    fields: dict[str, Optional[str]] = {
        "medicine_name": None,
        "strength": None,
        "dosage_form": None,
        "quantity": None,
        "dosage": None,
        "frequency": None,
        "timing": None,
        "duration": None,
        "food_instructions": None,
    }
    if not cleaned:
        return fields, list(fields.keys())

    # First readable line/phrase before strength or comma often holds medicine name
    first_chunk = re.split(r"[\n;|]+", cleaned)[0].strip()
    name_guess = re.split(r"\b\d+\s*(?:mg|g|mcg|ml|iu|%)", first_chunk, maxsplit=1, flags=re.I)[0].strip(" :-,")
    name_guess = re.sub(r"^(?:rx|tab\.?|cap\.?|syp\.?|inj\.?)\s+", "", name_guess, flags=re.I).strip()
    if 2 <= len(name_guess) <= 60:
        fields["medicine_name"] = name_guess

    sm = STRENGTH_RE.search(cleaned)
    if sm:
        fields["strength"] = sm.group(1).strip()

    fm = FORM_RE.search(cleaned)
    if fm:
        fields["dosage_form"] = fm.group(1).strip().title()

    qm = QTY_RE.search(cleaned)
    if qm:
        fields["quantity"] = qm.group(1).strip()

    dm = DOSAGE_RE.search(cleaned)
    if dm:
        fields["dosage"] = dm.group(1).strip()

    frm = FREQ_RE.search(cleaned)
    if frm:
        fields["frequency"] = frm.group(1).strip()

    tm = TIMING_RE.search(cleaned)
    if tm:
        fields["timing"] = tm.group(1).strip()

    durm = DURATION_RE.search(cleaned)
    if durm:
        fields["duration"] = durm.group(1).strip()

    foodm = FOOD_RE.search(cleaned)
    if foodm:
        fields["food_instructions"] = foodm.group(1).strip()

    uncertain = [k for k, v in fields.items() if not v]
    return fields, uncertain
