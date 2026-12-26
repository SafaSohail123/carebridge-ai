# CareBridge Deployment Guide (Render Free Native Python, HF Static, Vercel & Local Qwen)

CareBridge strictly separates the **local clinical AI Pharmacist** from the **optional hosted non-clinical Gemini assistant** — requiring **zero Cloudflare, Groq, Docker, or paid services**.

| Layer | Host / Engine | Data Scope | Cost |
|---|---|---|---|
| **Backend API** | **Render Free** (Native Python `3.11.9`, `render.yaml`) | Slim `requirements-deploy.txt`, auto-bootstraps read-only `.sqlite3.gz` via `bootstrap_deploy_db.py` | **\$0** |
| **Medicine / Hospital / Doctor Directories** | Read-only SQLite DBs in **Private HF Dataset** | `medicine_catalog_public.sqlite3.gz` (`1,962` records) + `healthcare_directory_public.sqlite3.gz` (`49` hospital pointers, `0` scraped doctors) | **\$0** |
| **Non-Clinical Guide (`/assistant/guide`)** | **Google Gemini API Free Tier** (`gemini-flash-lite-latest`) | Platform help & technical demos **only**. Hard local firewall blocks symptoms, medicines, prescriptions & PHI before any network call. | **\$0** |
| **AI Pharmacist (`/pharmacist`, `/prescription/review`)** | **Local Atomic Chat (`Qwen/qwen2_5-1_5b-instruct-q4_k_m`) + SQLite FTS5 RAG** | Local `250,277`-record catalog (`1,962`-record subset on Render) | **\$0** |
| **Hosted Frontends** | **Hugging Face Static Space (`Safa05/carebridge-ai`)** and/or **Vercel Free** | Static Expo Router Web bundle pointed at Render HTTPS URL via `EXPO_PUBLIC_API_URL` (**zero secrets in frontend**) | **\$0** |

---

## 1. Exact Render Free Native Python Settings (`render.yaml`)

| Setting | Value |
|---|---|
| **Service Type** | Web Service (`plan: free`, `runtime: python`, no Docker) |
| **Git Repository** | `https://github.com/SafaSohail123/carebridge-ai` (`main` branch) |
| **Root Directory** | `backend` |
| **Python Version** | `3.11.9` |
| **Build Command** | `pip install -r requirements-deploy.txt` |
| **Start Command** | `python bootstrap_deploy_db.py --ensure-runtime-dbs && uvicorn main:app --host 0.0.0.0 --port $PORT` |
| **Health Check Path** | `/health` |

### Required Server-Side Environment Variables on Render
| Variable | Value / Source |
|---|---|
| `GEMINI_API_KEY` | Your free Google AI Studio key *(secret — never commit or expose in frontend)* |
| `GEMINI_MODEL_ID` | `gemini-flash-lite-latest` *(live-verified: HTTP `200`, firewall `PASS`, `1,470 ms`)* |
| `HF_TOKEN` | Fine-grained HF **read-only** token scoped strictly to `CATALOG_HF_REPO` *(secret)* |
| `CATALOG_HF_REPO` | Private HF Dataset repo ID (e.g., `Safa05/carebridge-catalog-data`) |
| `MED_DB_FILENAME` | `medicine_catalog_public.sqlite3.gz` (`0.323 MB`, `1,962` authorized records) |
| `DIR_DB_FILENAME` | `healthcare_directory_public.sqlite3.gz` (`0.017 MB`, `49` hospital pointers, `0` scraped doctors) |
| `CORS_ORIGINS` | `https://carebridgehealthai.vercel.app,https://safa05-carebridge-ai.static.hf.space,https://huggingface.co` |
| `CAREBRIDGE_API_KEY` | Optional secret access code for restricted demo deployments *(never commit or put in `EXPO_PUBLIC_*`; authorized browser users enter it via the in-session Demo Access Code input in Settings → AI or the automatic HTTP `401` unlock banner)* |
| `RATE_LIMIT_ENABLED` | `true` (`RATE_LIMIT_PER_MIN=120`, `PHARMACIST_RATE_LIMIT_PER_MIN=20`, `PRESCRIPTION_RATE_LIMIT_PER_MIN=10`, `ASSISTANT_RATE_LIMIT_PER_MIN=20`) |

### Post-Deploy Backend Verification
```powershell
curl.exe https://<your-render-service>.onrender.com/health
curl.exe https://<your-render-service>.onrender.com/assistant/status
curl.exe "https://<your-render-service>.onrender.com/medicines?q=Panadol&limit=3"
curl.exe "https://<your-render-service>.onrender.com/hospitals?city=Karachi&limit=3"
curl.exe "https://<your-render-service>.onrender.com/directory/stats"
```

---

## 2. Upload Approved Read-Only Databases to Private HF Dataset
Staged locally under gitignored `C:\Users\HP\CareBridge\deploy\hf-dataset\`:
- `medicine_catalog_public.sqlite3.gz` (`0.323 MB`, `1,962` DRAP SmPC + formulary records)
- `healthcare_directory_public.sqlite3.gz` (`0.017 MB`, `49` institutional hospital pointers, `0` scraped private doctors)

**Keep local / do NOT upload to public GitHub:** `medicine_catalog.sqlite3` (`250,277` records containing third-party rows) and `healthcare_directory.sqlite3` (`4,842` scraped doctor profiles without written hospital redistribution consent).

---

## 3. Connect Both Frontends (HF Static Space & Vercel Free)

### Hugging Face Static Space (`Safa05/carebridge-ai`)
```powershell
cd C:\Users\HP\CareBridge\frontend
$env:EXPO_PUBLIC_API_URL = "https://<your-render-service>.onrender.com"
npm run build:web
npm run prepare:hf-static
```
Verify `prepare:hf-static` reports `Configured API URL: https://<your-render-service>.onrender.com`, `Forbidden files: 0`, and `Secret hits: 0` (zero `[WARN]` lines), then upload `C:\Users\HP\CareBridge\deploy\hf-static\` to `Safa05/carebridge-ai`.

### Vercel Free (Hobby Plan)
1. Import `SafaSohail123/carebridge-ai` → **Root Directory:** `frontend` → **Framework Preset:** `Other` (`frontend/vercel.json`) → **Build Command:** `npm run build:web` → **Output Directory:** `dist`.
2. Add **`EXPO_PUBLIC_API_URL`** = `https://<your-render-service>.onrender.com` in **Project Settings → Environment Variables** and redeploy (never put `GEMINI_API_KEY`, `HF_TOKEN`, or `CAREBRIDGE_API_KEY` in `EXPO_PUBLIC_*`).
3. Append `https://<your-project>.vercel.app` to `CORS_ORIGINS` on Render.

---

## 4. Local Full-Stack Mode (Live AI Pharmacist With Atomic Chat)
1. Start **Atomic Chat** on `http://localhost:1337/v1` with `Qwen/qwen2_5-1_5b-instruct-q4_k_m` (`context_length: 4096`).
2. Start FastAPI (`cd backend; .\venv\Scripts\python.exe main.py`).
3. Start Expo Web (`cd frontend; npx expo start --web --port 8082`).

---

## 5. Remaining Qwen Online Inference Limitations (Honest Status)
- **No free hosted Qwen server on Render Free:** Render Free (`512 MB RAM`, CPU-only, no Docker) cannot run `Qwen2.5-1.5B-Instruct` locally. Without a separately hosted Qwen server (`LLM_BASE_URL`), `POST /pharmacist` on Render returns **grounded deterministic SQLite reference responses** (`model_status: "fallback_deterministic"`) — never fabricated claims.
- **Clinical queries never route to Gemini:** CareBridge's pre-flight firewall (`backend/gemini_assistant.py`) blocks all symptoms, medicines, prescriptions, and personal identifiers locally before any Gemini API call (`0` bytes sent).
- **Gemini Free-Tier quotas & privacy:** Google applies dynamic per-project RPM/RPD limits and (outside EEA/UK/Switzerland) may use Free Tier prompts/outputs for product improvement — strictly non-clinical queries only.
- **Render Free spin-down:** Sleeps after 15 minutes idle; first request after idle takes ~30–60s to wake, and `bootstrap_deploy_db.py --ensure-runtime-dbs` re-downloads the tiny `.gz` DBs (`0.34 MB` combined) automatically.
