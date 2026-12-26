# CareBridge

**Bilingual (English & Urdu) Healthcare Guidance, Medicine Directory, and Grounded Local AI Pharmacist**

CareBridge is a university healthcare software project built for Pakistan. It combines a cross-platform React Native / Expo Router Web interface with a Python FastAPI backend, SQLite FTS5/BM25 retrieval-augmented generation (RAG), and local `Qwen2.5-1.5B-Instruct` inference served through Atomic Chat — keeping datasets, models, and sensitive data local without requiring paid cloud APIs.

> **Educational & Safety Notice:** CareBridge is an academic prototype for educational medicine information and healthcare navigation only. It does **not** diagnose diseases, prescribe medicines, calculate personalized dosages, or replace licensed doctors and pharmacists.

---

## 1. Problem Statement & Objectives

Access to reliable, plain-language medicine and healthcare directory information in Pakistan is fragmented across dense regulatory PDFs, hospital portals, and inconsistent third-party listings — often unavailable in Urdu or difficult to search when medicine brand names are misspelled.

**Project Objectives:**
1. Provide a unified, public-friendly bilingual (**English & Urdu with RTL**) interface for exploring medicine records, verified hospital/doctor directories, and online pharmacy references.
2. Ground AI Pharmacist responses in local retrieved medicine records using **SQLite FTS5/BM25 + RAG** and strict **field-level output validation**, preventing fabricated record IDs, unsupported claims, or invented dosage schedules.
3. Support natural **English, Urdu, and Roman Urdu** queries (for example, *"Bukhar hai"*, *"Sar dard hai"*) while preserving original medicine brand names, strengths, and dosage units.
4. Keep personal preferences non-sensitive, run inference locally with **zero paid LLM dependencies**, and gracefully fall back to deterministic reference responses whenever the local LLM server is offline.

---

## 2. Main Features

| Module | Route | Status | Description |
|---|---|---|---|
| **Public Homepage** | `/` | Connected / Complete | Healthcare hero, subtle Live Care+ ECG animation, service grid, safety boundaries, FAQ, and footer links. |
| **Dashboard** | `/dashboard` | Connected / Complete | Guest/local greeting, global healthcare search, quick access to core services and healthcare management tools. |
| **AI Pharmacist** | `/pharmacist` | Live RAG + Local Qwen | Conversational interface with 4 starting flows (Symptoms, Medicine Q&A, Prescription Review, Alternatives), **5-step Guided Symptom Intake**, English/Urdu/Roman Urdu input, triage escalation flags, expandable source citations, and deterministic offline fallback. |
| **Prescription Review** | `/pharmacist?mode=with` | Backend-connected | Upload `.txt`, embedded-text `.pdf`, or image prescriptions; extracts text via `pypdf` (and local OCR when available), flags uncertain fields, and matches against catalog records without guessing unreadable text. |
| **Medicine Directory** | `/medicines` | Backend-connected | Searches all **250,277** local records with debounce, fuzzy spelling suggestions (*"Did you mean?"*), dropdown filters (Dosage Form, Prescription Status, Medicine Category, Sort By), side-by-side comparison, alternatives view, and expandable source transparency. |
| **Hospital Directory** | `/hospitals` | Backend-connected | **49** verified Pakistani hospitals across Sindh, Punjab, Islamabad, KP, Balochistan, Gilgit-Baltistan, and AJK with dependent Province/City/Area/Type/Specialty/Service dropdowns, official links, and directions. |
| **Doctor Directory** | `/doctors` | Backend-connected | **4,842** imported doctor records (**1,094** with published consultation schedules) linked to verified hospitals with search, dropdown filters, and pagination. |
| **Online Pharmacy Directory** | `/pharmacies` | Frontend Directory | Verified Pakistani pharmacy references with prescription verification guidance (no fabricated prices, stock, or delivery claims). |
| **Healthcare Management & Account Pages** | `/family`, `/records`, `/reminders`, `/appointments`, `/budget`, `/notifications`, `/subscription`, `/profile`, `/settings`, `/help`, `/about`, `/privacy`, `/terms`, `/login`, `/register` | Frontend Complete (Backend Pending) | Full UI with light/dark/system themes, font size, high contrast, reduced motion, and EN/UR persistence via AsyncStorage. Honestly labeled where real authentication, payments, automated notifications, or secure server-side medical storage are not yet implemented. |

---

## 3. Technology Stack

**Frontend (`frontend/package.json`):**
- React Native `0.88.2`, React `19.3.0`, Expo `~58.1.4`, Expo Router `~58.1.1` (`output: "single"`, typed routes enabled)
- TypeScript `~6.0.3`
- Internationalization: `i18next` `^27.2.16`, `react-i18next` `^18.0.4` (English & Urdu only, LTR/RTL switching)
- Typography: `Manrope` (headings), `Inter` (English body), `Noto Nastaliq Urdu` (Urdu script) via `@expo-google-fonts/*`
- Persistence & Networking: `@react-native-async-storage/async-storage` `2.2.0` (non-sensitive preferences only), `axios` `^1.22.0`

**Backend (`backend/requirements.txt`):**
- Python `3.11`, FastAPI `0.168.4`, Uvicorn `0.58.0`, Pydantic `2.14.4`
- SQLite `3` with **FTS5** full-text search & **BM25** ranking (`medicine_catalog.sqlite3` and separate `healthcare_directory.sqlite3`)
- HTTP client: `httpx` `0.29.0` (persistent pooled client with keep-alive + 10s health cache)
- Document extraction: `pypdf` `7.4.2`, `python-multipart` `0.0.37`
- Testing: `pytest` `9.2.0`

**Local AI Inference:**
- Model: **`Qwen/qwen2_5-1_5b-instruct-q4_k_m`** (`Q4_K_M` quantized, `context_length: 4096`)
- Server: **Atomic Chat** (`llama.cpp-upstream`, OpenAI-compatible API at `http://localhost:1337/v1`)

---

## 4. System Architecture

```mermaid
flowchart TD
    User["User (Web / Mobile Browser)"]
    UI["CareBridge Frontend (Expo Router Web, EN/UR RTL)"]
    API["FastAPI Backend (backend/main.py:8000)"]
    Sec["Security Middleware (Per-IP Rate Limit, CORS, Optional X-API-Key, Headers)"]
    Spell["Spelling & Intent Layer (spelling.py, Roman Urdu Normalization)"]
    MedDB[("SQLite FTS5 Medicine Catalog (250,277 records, local only)")]
    DirDB[("SQLite Healthcare Directory (49 hospitals, 4,842 doctors, local only)")]
    Prompt["Grounded Prompt Builder + Triage Rules (rag_service.py)"]
    LLM["Atomic Chat Local Server (Qwen2.5-1.5B-Instruct Q4_K_M, :1337)"]
    Val["Field-Level Grounding Validator (validate_llm_payload)"]
    Fallback["Deterministic Grounded Fallback (when offline or invalid JSON)"]
    Firewall["Local Non-Clinical & PHI Firewall (gemini_assistant.py)"]
    Gemini["Optional Gemini Free Tier (gemini-flash-lite-latest, Non-Clinical Only)"]

    User --> UI
    UI -->|"HTTPS / HTTP REST"| Sec
    Sec --> API
    API --> Spell
    Spell --> MedDB
    API --> DirDB
    API -->|"POST /assistant/guide"| Firewall
    Firewall -->|"Permitted non-clinical only"| Gemini
    Firewall -.->|"Blocked clinical/PHI -> /pharmacist"| UI
    MedDB --> Prompt
    Prompt -->|"temperature=0.1, JSON prompt"| LLM
    LLM -->|"Raw JSON response"| Val
    LLM -.->|"Offline / timeout"| Fallback
    Val -->|"Invalid JSON / ungrounded"| Fallback
    Val -->|"Validated structured response + sources"| UI
    Fallback -->|"Safe reference response + sources"| UI
```

---

## 5. Qwen2.5-1.5B-Instruct & Atomic Chat Integration

CareBridge connects to Atomic Chat's OpenAI-compatible endpoint (`backend/llm_client.py`):
- **Default Endpoint:** `http://localhost:1337/v1` (overrideable via `LLM_BASE_URL` or `ATOMIC_CHAT_URL`)
- **Default Model ID:** `Qwen/qwen2_5-1_5b-instruct-q4_k_m` (overrideable via `LLM_MODEL_ID` or `QWEN_MODEL_ID`)
- **Context Length:** `4096` tokens (`n_ctx: 4096`)
- **Runtime Optimizations for 8 GB RAM CPU Laptops:**
  - Persistent pooled `httpx.Client` reusing TCP keep-alive connections
  - 10-second TTL cache on `check_model_health()` to avoid redundant `/models` probes
  - Low deterministic `temperature=0.1`, compact default `max_tokens=480` (configurable via `LLM_MAX_TOKENS`), bounded retry (`retries=1`), and automatic `<think>...</think>` block stripping
  - Clean offline degradation: if Atomic Chat is stopped or times out, CareBridge returns a grounded deterministic summary built directly from SQLite records rather than failing or fabricating answers

---

## 6. SQLite FTS5 & Grounded RAG Workflow

Every `POST /pharmacist` consultation runs the following pipeline (`backend/rag_service.py` & `backend/retrieval.py`):

1. **Triage & Red-Flag Screening:** Rule-based check flags urgent symptoms (e.g., infant fever, severe distress) to prioritize immediate medical care ahead of medicine lookup. *(Note: rules still require formal clinician sign-off.)*
2. **Intent & Language Normalization:** Detects English, Urdu, or Roman Urdu symptom phrasing and separates symptom guidance from exact medicine inquiries.
3. **Medicine Recognition & Fuzzy Correction:** Case-insensitive brand/generic lookup with spelling suggestions (e.g., *Brufin → Brufen*, *Panadol* variants). Ambiguous or misspelled medicines ask the user to confirm before selecting a record.
4. **Column-Scoped SQLite FTS5/BM25 Retrieval:** Prioritizes exact product/ingredient matches and authoritative regulatory entries without treating side effects as indications.
5. **Conflict & Missing-Field Audit:** Flags allergy conflicts, missing official dosage text, link-only regulatory references, and multi-source discrepancies.
6. **Grounded Qwen Inference:** Passes compact retrieved record fields to `Qwen/qwen2_5-1_5b-instruct-q4_k_m` requesting structured JSON (`summary`, `matched_record_ids`, `key_information`, `safety_warnings`, `missing_information`, `recommended_next_steps`).
7. **Field-Level Validation (`validate_llm_payload`):** Strips hallucinated record IDs, checks numeric strength/dosage tokens against actual retrieved fields, and falls back deterministically if JSON parsing fails or grounding constraints are violated.

---

## 7. Medicine Datasets, Healthcare Directory & Provenance

All raw datasets and generated SQLite indexes are **excluded from Git** via `.gitignore` and stored locally under `backend/private-data/` and `backend/indexes/`.

### Medicine Catalog (`medicine_catalog.sqlite3` — `250,277` local records)

| Source File | Records | Authority Classification | Notes |
|---|---:|---|---|
| `24-Summary-of-Product-Characteristics-SmPC-2025-06-13.csv` | `70` | `official_drap` | Official DRAP SmPC registry entries (`53` automatically extracted from archived public PDFs + `17` registry links; pending formal pharmacist review). |
| `drap_formulary.csv` | `1,892` | `drap_formulary_reference` | DRAP formulary reference records (brand/generic/strength/form). |
| `medicine_dataset.csv` | `248,218` | `third_party` | Third-party medicine dataset kept strictly local (not redistributed). |
| `Pakistan Medicines Dataset.xlsx` | `97` | `third_party` | Local Pakistan medicine supplement kept strictly local. |

- A compact authorized-subset builder (`backend/bootstrap_deploy_db.py --build-authorized-public`) exports only the **`1,962`** `official_drap` + `drap_formulary_reference` records locally (`medicine_catalog_public.sqlite3`, ~`1.62 MB`).

### Healthcare Directory (`healthcare_directory.sqlite3` — Separate Database)
- **`49` verified Pakistani hospitals** (`19` public, `12` charitable, `18` private) compiled from official hospital websites and provincial regulatory registries (`SHCC`, `PHC`, `IHRA`, `KPHCC`).
- **`4,842` doctor records** (**`1,094`** with published consultation schedules). Zero embedded copyrighted photographs; profiles link back to official hospital portals.
- An institutional-pointer export (`backend/bootstrap_deploy_db.py --build-authorized-directory`) outputs only factual hospital pointers with **`0` scraped private doctor profiles** when preparing external demos.

---

## 8. English & Urdu Support

- Supports **two languages only**: **English (`en`, LTR)** and **Urdu (`ur`, RTL)**.
- Uses `Manrope` for headings, `Inter` for English body text, and `Noto Nastaliq Urdu` for Urdu typography.
- Persists language and theme choices (light, dark, system, font size, high contrast, reduced motion) in non-sensitive client storage (`AsyncStorage`).
- **Validated translation coverage:** `1,226` English keys / `1,226` Urdu keys checked across `71` files via `npm run validate:i18n`.
- Original medicine brand names, strengths, and dosage units are preserved intact across language switches.

---

## 9. Local Installation Instructions

### Prerequisites
- **Python 3.11+**
- **Node.js 20+** and `npm`
- **Atomic Chat** installed locally with **`Qwen/qwen2_5-1_5b-instruct-q4_k_m`** loaded (`context_length: 4096`) and local server running on `http://localhost:1337/v1`
- Local medicine datasets placed in `backend/private-data/` and built SQLite indexes in `backend/indexes/` (not stored in Git)

### 1. Backend Setup
```powershell
cd C:\Users\HP\CareBridge\backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
```

If rebuilding the SQLite databases from local authorized datasets:
```powershell
.\venv\Scripts\python.exe ingest_data.py
.\venv\Scripts\python.exe migrate_medicine_db.py
.\venv\Scripts\python.exe official_doc_ingest.py
```

### 2. Frontend Setup
```powershell
cd C:\Users\HP\CareBridge\frontend
npm install
```

---

## 10. Startup Commands

Open separate PowerShell terminals (plus Atomic Chat running on port `1337`):

1. **Atomic Chat (Local LLM Server):** Start Atomic Chat and enable its local OpenAI-compatible server on `http://localhost:1337/v1` with `Qwen/qwen2_5-1_5b-instruct-q4_k_m` (`n_ctx=4096`).
2. **FastAPI Backend (`http://localhost:8000`):**
   ```powershell
   cd C:\Users\HP\CareBridge\backend
   .\venv\Scripts\python.exe main.py
   ```
3. **Expo Web Frontend (`http://localhost:8082`):**
   ```powershell
   cd C:\Users\HP\CareBridge\frontend
   npx expo start --web --port 8082
   ```
4. **Static Web Production Build (outputs `frontend/dist/`):**
   ```powershell
   cd C:\Users\HP\CareBridge\frontend
   npm run build:web
   ```

For **Render Free deployment** (medicine/hospital/doctor directories + optional live-verified non-clinical Gemini guide `gemini-flash-lite-latest`), **Hugging Face Static Space / Vercel Free** frontend wiring, and local Atomic Chat presentation mode, see [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 11. API Endpoint Documentation

Default local base URL: `http://localhost:8000`

Every response includes security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`). Built-in per-IP sliding-window rate limiting returns HTTP `429` with `Retry-After` when limits are exceeded (`RATE_LIMIT_PER_MIN=120`, `PHARMACIST_RATE_LIMIT_PER_MIN=20`, `PRESCRIPTION_RATE_LIMIT_PER_MIN=10`). `GET /`, `GET /health`, and `OPTIONS` preflights are exempt.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Minimal API service status JSON. |
| `GET` | `/health` | Returns catalog existence/record counts and Atomic Chat model connectivity. |
| `GET` | `/assistant/status` | Sanitized status of the optional non-clinical Gemini guide (never exposes `GEMINI_API_KEY`). |
| `POST` | `/assistant/guide` | Optional non-clinical platform & demo guide (`gemini-flash-lite-latest`); hard pre-flight firewall blocks symptoms, medicines, prescriptions & PHI locally (`ASSISTANT_RATE_LIMIT_PER_MIN=20`). |
| `GET` | `/medicines` | Search & paginate medicines (`q`, `category`, `prescription_status`, `dosage_form`, `sort_by`, `limit`, `offset`). |
| `GET` | `/medicines/suggest` | Fuzzy spelling and search-as-you-type suggestions (`q`, `limit`, `dosage_form`). |
| `GET` | `/medicines/{medicine_id}` | Full medicine detail record including source reference metadata. |
| `GET` | `/medicines/{medicine_id}/alternatives` | 6-dimension alternative comparison (ingredients, strength, form, route, release type, Rx status). |
| `POST` | `/pharmacist` | Grounded AI Pharmacist RAG consultation (accepts symptoms, age, weight, allergies, conditions, medications, `confirmed_medicine`, `intent`, `response_language`, `city`, and guided intake fields). |
| `POST` | `/prescription/review` | Multipart upload (`JPG`/`PNG`/`WebP`/`PDF`/`TXT`) for text extraction, uncertainty flagging, and grounded catalog matching. |
| `GET` | `/directory/stats` | Actual hospital, doctor, and published-schedule counts. |
| `GET` | `/hospitals` | Search & filter hospitals (`q`, `province`, `city`, `area`, `hospital_type`, `specialty`, `service`, `sort_by`, `limit`, `offset`). |
| `GET` | `/hospitals/{hospital_id}` | Detailed hospital profile and official links. |
| `GET` | `/doctors` | Search & filter doctors (`q`, `province`, `city`, `area`, `hospital_id`, `branch`, `specialty`, `consultation_type`, `consultation_day`, `has_schedule`, `sort_by`, `limit`, `offset`). |
| `GET` | `/doctors/{doctor_id}` | Detailed doctor profile and official schedule/booking links. |

---

## 12. Verification & Testing Results

All results below were measured locally against this repository on `2026-12-26`:

| Check | Command | Result |
|---|---|---|
| **i18n Validation** | `npm run validate:i18n` | **`[PASS]`** — `1,238` EN / `1,238` UR keys, `71` files scanned, `1,057` code refs checked |
| **TypeScript Check** | `npx tsc --noEmit` | **Exit `0`** (no errors) |
| **Web Production Build** | `npm run build:web` | **Exit `0`** — exported cleanly (`1,062` modules, `29` web bundles, `48` assets to `dist/`) |
| **Backend Pytest Suite** | `.\venv\Scripts\pytest.exe tests -q` | **`68 passed`** *(includes clinical/PHI firewall, security headers, rate limits & API-key tests)* |
| **Live FastAPI Health** | `GET http://127.0.0.1:8000/health` | **HTTP `200`** — `status: "ok"`, `250,277` records, `model.status: "connected"` |
| **Live Atomic Chat Check** | `GET http://127.0.0.1:1337/v1/models` | **HTTP `200`** — `Qwen/qwen2_5-1_5b-instruct-q4_k_m`, `context_length: 4096` |
| **Synthetic RAG Inference** | `POST /pharmacist` (`Panadol 500mg Tablet`, synthetic age `30`) | **HTTP `200`** — `wall_ms: 22,023 ms` (`llm: 21,627 ms`), `model_status: "qwen_grounded"`, `4` retrieved sources, `validation_notes: []` |
| **Live Gemini Non-Clinical Check** | `test_gemini_assistant.py` (`gemini-flash-lite-latest`) | **`GET /models` HTTP `200`**, clinical firewall **`PASS`**, real non-clinical generation **`PASS`**, latency **`1,470 ms`** |

---

## 13. Security & Healthcare Safety Limitations

- **Clinical Limitations:**
  - CareBridge does not provide medical diagnoses, prescriptions, or personalized dosing.
  - Extracted DRAP SmPC sections and symptom triage escalation rules are **pending formal review by licensed clinicians/pharmacists**.
  - Small quantized models (`1.5B` CPU) can occasionally over-generalize omitted metadata (for example, stating *"no age restriction"* when a record lacks an explicit restriction field). Grounding validators and deterministic notices continue to require professional confirmation before taking any medicine.
- **Privacy & Auth Limitations:**
  - Production authentication, password hashing, encrypted database storage, payment processing, and server-side personal health record storage are **not yet implemented**.
  - Never enter real patient records, prescriptions with personal identifiers, or credentials into demo environments.
- **Repository Hygiene & Security:**
  - Full Git history audit (`148` unique files across `4` commits): **`0` private datasets, `0` SQLite databases, `0` real `.env` files, and `0` real API tokens/credentials** committed. *(One regex match in `backend/tests/test_ai_pharmacist_comprehensive.py` is the synthetic test string `hf_testtoken123`.)*
  - Built-in FastAPI middleware provides per-IP rate limiting, strict `CORS_ORIGINS` allowlisting, optional `X-API-Key` protection (`CAREBRIDGE_API_KEY`), and HTTP security headers.
- **Data Redistribution:**
  - Third-party datasets (`medicine_dataset.csv`, `Pakistan Medicines Dataset.xlsx`) and scraped private-hospital doctor directories are kept local only. Formal regulatory/institutional permissions are required before commercial or public redistribution.

---

## 14. Future Improvements

1. Formal pharmacist and physician review of extracted DRAP SmPC entries, Urdu safety translations, and emergency triage rules.
2. Tightening claim-level grounding checks to reject negative claims (such as *"no age restriction"*) whenever the underlying source field is `null` or unspecified.
3. Secure application backend with authentication, role-based access control, and encrypted storage for family profiles, reminders, appointments, and health records.
4. Automated mobile/email reminder delivery and verified hospital booking integrations where official APIs exist.
5. Formal data-sharing/licensing agreements with DRAP, provincial healthcare commissions, and participating hospitals.
6. Dedicated GPU inference hosting for lower response latency (reducing CPU inference from ~25s to ~1–2s).

---

## License & Project Files

- Deployment & live presentation tunnel guide: [DEPLOYMENT.md](DEPLOYMENT.md)
- Frontend package & scripts: [frontend/package.json](frontend/package.json)
- Backend API entry point: [backend/main.py](backend/main.py)
- RAG & validation logic: [backend/rag_service.py](backend/rag_service.py)
