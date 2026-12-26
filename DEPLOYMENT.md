# CareBridge Deployment Guide (Two-Project Vercel Free + Private HF Dataset + Local Qwen)

CareBridge runs with **zero Render, Ngrok, Cloudflare, Docker, or paid services** using two separate Vercel Hobby projects plus your existing private Hugging Face dataset repository.

| Layer | Host / Engine | Data Scope | Cost |
|---|---|---|---|
| **Project 1: Frontend** | **Vercel Free** (`https://carebridgehealthai.vercel.app`, `Root Directory: frontend`) | Static Expo Router Web bundle pointed at Vercel Backend URL via `EXPO_PUBLIC_API_URL` (**zero secrets in frontend**) | **\$0** |
| **Project 2: FastAPI Backend** | **Vercel Free** Python Fluid Compute (`Root Directory: backend`, `backend/vercel.json`, `backend/requirements.txt`) | Existing `backend/main.py` wrapped into a single Vercel Function (`maxDuration: 60s`), lazy read-only SQLite bootstrap into `/tmp/carebridge_indexes` | **\$0** |
| **Read-Only Databases** | **Private HF Dataset** (`Safa05/carebridge-catalog-data`) | `medicine_catalog_public.sqlite3.gz` (`1,962` records) + `healthcare_directory_public.sqlite3.gz` (`49` hospitals, `0` doctors) **or** `healthcare_directory_public_doctors.sqlite3.gz` (`49` hospitals, `1,079` public-hospital doctors, `78` schedules) | **\$0** |
| **Non-Clinical Guide (`/assistant/guide`)** | **Google Gemini API Free Tier** (`gemini-flash-lite-latest`) | Platform help & technical demos **only**. Hard local firewall blocks symptoms, medicines, prescriptions & PHI before any network call. | **\$0** |
| **AI Pharmacist (`/pharmacist`, `/prescription/review`)** | **Local Atomic Chat (`Qwen/qwen2_5-1_5b-instruct-q4_k_m`)** | Unchanged locally. Online on Vercel reports `model.status: "unavailable_online"` and serves honest grounded SQLite fallback (`model_status: "fallback_deterministic"`). | **\$0** |

---

## 1. Vercel Project 2 — FastAPI Backend Deployment Settings

In https://vercel.com/new → **Import** `SafaSohail123/carebridge-ai` (`main` branch):

| Setting | Value |
|---|---|
| **Project Name** | `carebridge-backend-silk` *(or your backend project name)* |
| **Root Directory** | `backend` |
| **Framework Preset** | `FastAPI` *(also enforced by `"framework": "fastapi"` in `backend/vercel.json`)* |
| **Config File** | `backend/vercel.json` (`maxDuration: 60`, excludes `tests/`, `indexes/`, `datasets/`, `venv/`, `requirements-local-ml.txt`) |
| **Install Dependencies** | Automatic via slim `backend/requirements.txt` (local heavy ML deps archived in `requirements-local-ml.txt`) |
| **Serverless SQLite Path** | Automatic `/tmp/carebridge_indexes` via `runtime_paths.py` (read-only concurrent connections) |

### Required Environment Variables (Vercel Backend Project)
| Variable | Value |
|---|---|
| `HF_TOKEN` | Fine-grained **read-only** Hugging Face token scoped strictly to `Safa05/carebridge-catalog-data` *(secret)* |
| `CATALOG_HF_REPO` | `Safa05/carebridge-catalog-data` |
| `MED_DB_FILENAME` | `medicine_catalog_public.sqlite3.gz` (`1,962` authorized records) |
| `DIR_DB_FILENAME` | `healthcare_directory_public.sqlite3.gz` (`0` scraped doctors) **or** `healthcare_directory_public_doctors.sqlite3.gz` (`1,079` public-hospital doctors, `78` schedules — once uploaded) |
| `GEMINI_API_KEY` | Your Google AI Studio free-tier key *(secret — backend only)* |
| `GEMINI_MODEL_ID` | `gemini-flash-lite-latest` |
| `CAREBRIDGE_API_KEY` | Optional secret Demo Access Code *(never put in `EXPO_PUBLIC_*`; authorized users enter it in-session via CareBridge Settings → AI or the automatic HTTP `401` unlock banner)* |
| `API_KEY_PROTECT_ALL` | `false` *(default; set `true` to also require `X-API-Key` on directory `GET` routes)* |
| `CORS_ORIGINS` | `https://carebridgehealthai.vercel.app,https://safa05-carebridge-ai.static.hf.space,https://huggingface.co` |
| `RATE_LIMIT_ENABLED` | `true` (`RATE_LIMIT_PER_MIN=120`, `PHARMACIST_RATE_LIMIT_PER_MIN=20`, `PRESCRIPTION_RATE_LIMIT_PER_MIN=10`, `ASSISTANT_RATE_LIMIT_PER_MIN=20`) |

> **Important Note on File Uploads & Limits:** Vercel Functions cap request bodies at **4.5 MB** and run in-memory/ephemeral `/tmp` (so rate limits are best-effort per warm instance). Leave `LLM_BASE_URL` unset on Vercel so `GET /health` honestly reports `model.status: "unavailable_online"` instead of timing out dialing `localhost:1337`.

### Post-Deploy Backend Verification
```powershell
curl.exe https://carebridge-backend-silk.vercel.app/
curl.exe https://carebridge-backend-silk.vercel.app/health
curl.exe "https://carebridge-backend-silk.vercel.app/medicines?q=Panadol&limit=3"
curl.exe "https://carebridge-backend-silk.vercel.app/medicines/suggest?q=Brufin"
curl.exe "https://carebridge-backend-silk.vercel.app/hospitals?city=Karachi&limit=3"
curl.exe "https://carebridge-backend-silk.vercel.app/doctors?limit=3"
curl.exe https://carebridge-backend-silk.vercel.app/directory/stats
curl.exe https://carebridge-backend-silk.vercel.app/assistant/status
```

---

## 2. Vercel Project 1 — Frontend Connection (`carebridgehealthai.vercel.app`)

1. Open **Vercel → `carebridgehealthai` → Settings → Environment Variables**.
2. Set:
   - `EXPO_PUBLIC_API_URL` = `https://carebridge-backend-silk.vercel.app` *(no trailing slash, **never** put secrets in `EXPO_PUBLIC_*`)*
3. Trigger a **Redeploy** of `carebridgehealthai` so the static Expo Router Web bundle picks up the backend URL.

---

## 3. Authorized Dataset Staging (Local `deploy/hf-dataset/`, Gitignored)

| File | Size | Scope |
|---|---|---|
| `medicine_catalog_public.sqlite3.gz` | `331.0 KB` | `1,962` authorized DRAP/formulary records |
| `healthcare_directory_public.sqlite3.gz` | `17.8 KB` | `49` hospitals, `0` scraped doctors |
| `healthcare_directory_public_doctors.sqlite3.gz` | `134.1 KB` | `49` hospitals + `1,079` public government-hospital doctors (`78` verified schedules) |

**Do not upload to public GitHub:** `medicine_catalog.sqlite3` (`250,277` records containing third-party rows) or `healthcare_directory.sqlite3` (`4,842` scraped doctors including private/charitable profiles).

---

## 4. Local Full-Stack Mode (Unchanged Atomic Chat + Live Qwen2.5-1.5B)
1. Start **Atomic Chat** on `http://localhost:1337/v1` with `Qwen/qwen2_5-1_5b-instruct-q4_k_m` (`context_length: 4096`).
2. Start FastAPI (`cd backend; .\venv\Scripts\python.exe main.py`).
3. Start Expo Web (`cd frontend; npx expo start --web --port 8082`).

---

## 5. Honest Online Limitations
- **Qwen online status:** Until a verified remote HTTPS inference endpoint is configured via `LLM_BASE_URL` (and `LLM_API_KEY` if required), Vercel serverless reports `model.status: "unavailable_online"` and `POST /pharmacist` returns `model_status: "fallback_deterministic"` (grounded SQLite reference cards — never fabricated AI answers).
- **Gemini non-clinical boundary:** `POST /assistant/guide` never receives clinical queries, symptoms, medicines, prescriptions, or patient data.
- **No persistent user accounts or cloud storage:** Rate limits reset across cold starts; prescription uploads are processed in memory only (capped at Vercel's 4.5 MB request body limit).
- **Private dataset privacy:** `HF_TOKEN` stays strictly server-side in Vercel Environment Variables and is isolated from `llm_client.py`.
