# CareBridge Deployment Guide (Hosted Free Stack, Vercel & Local)

CareBridge supports three zero-cost deployment modes using the same repository (`https://github.com/SafaSohail123/carebridge-ai`):

1. **Full Live Hosted Stack ($0):** Hugging Face Static Space (frontend) + Render Free (FastAPI + SQLite FTS5 RAG) + Private HF Dataset (read-only `.sqlite3.gz`) + Free Hosted Qwen (**Cloudflare Workers AI Free** `@cf/qwen/qwen3-30b-a3b-fp8`, `10,000 Neurons/day`, no credit card).
2. **Direct Free Vercel Frontend ($0):** Static Expo Router Web showcase on Vercel Hobby plan (`frontend/vercel.json`), with safe offline notices when `EXPO_PUBLIC_API_URL` is unset (or connected to your Render HTTPS backend when set).
3. **Local Full-Stack Mode ($0):** **Atomic Chat (`Qwen/qwen2_5-1_5b-instruct-q4_k_m`, `:1337`)** + **FastAPI (`:8000`)** + **Expo Web (`:8082`)** using the full local `250,277`-record catalog.

---

## 1. Full Live Hosted Stack (Fixes Missing Data on `Safa05/carebridge-ai`)

Why data does not appear on a bare HF Static Space upload: static hosting has no Python/SQLite runtime, so if `npm run build:web` ran without `EXPO_PUBLIC_API_URL`, remote browsers cannot reach `http://localhost:8000`. Connecting the Space to a hosted HTTPS FastAPI service fixes medicines, hospitals, doctors, and AI Pharmacist for every visitor.

### Step A — Upload Read-Only Gzipped DBs to a **Private** HF Dataset Repo
Local staged files are prepared under gitignored `deploy/hf-dataset/`:
- `medicine_catalog_public.sqlite3.gz` — **1,962 authorized records** (`70` DRAP SmPC + `1,892` DRAP formulary). **Never upload the 250,277-record local DB containing third-party CSV/XLSX rows.**
- **Choose ONE directory DB for `DIR_DB_FILENAME`:**
  - `healthcare_directory_public.sqlite3.gz` *(Default, safest)* — **49 institutional hospital pointers**, `0` scraped private doctors.
  - `healthcare_directory.sqlite3.gz` *(Private academic-demo only)* — **49 hospitals, 4,842 doctors, 1,094 schedules**. Do **not** upload to public repos; obtain written hospital consent before public/commercial redistribution.

Create a **Private** Dataset repo on Hugging Face (e.g., `Safa05/carebridge-catalog-data`) and upload the chosen `.sqlite3.gz` files, plus create a **read-only fine-grained token** scoped strictly to that single dataset repo (`HF_DATASET_TOKEN`).

### Step B — Set Up Free Hosted Qwen Inference (Cloudflare Workers AI — $0, No Card)
1. Sign up at [https://dash.cloudflare.com](https://dash.cloudflare.com) → **AI → Workers AI** (`10,000 Neurons/day` free, resets `00:00 UTC`).
2. Copy your **Account ID** and create a restricted API token (**Account → Workers AI → Read** only).
3. Verify live inference locally with synthetic data BEFORE deploying:
   ```powershell
   cd C:\Users\HP\CareBridge\backend
   $env:CLOUDFLARE_ACCOUNT_ID = "<your-account-id>"
   $env:CLOUDFLARE_API_TOKEN  = "<your-workers-ai-token>"
   .\venv\Scripts\python.exe test_cloudflare_inference.py
   ```
   *(Alternate free OpenAI-compatible option: Groq Free Tier `https://api.groq.com/openai/v1` — verify active Qwen model ID and daily caps in Groq Console.)*

### Step C — Deploy FastAPI Backend on Render Free (No Docker)
1. Sign in at [https://render.com](https://render.com) with GitHub → **New → Blueprint** → select `SafaSohail123/carebridge-ai` (`render.yaml` is pre-configured).
2. Enter these `sync: false` secrets in Render Dashboard:
   - `LLM_BASE_URL` = `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`
   - `LLM_API_KEY` = your Cloudflare Workers AI token *(server-side only)*
   - `HF_DATASET_TOKEN` = your read-only HF dataset token *(server-side only)*
   - `CATALOG_HF_REPO` = `Safa05/carebridge-catalog-data`
   - *(Pre-filled by `render.yaml`: `LLM_MODEL_ID=@cf/qwen/qwen3-30b-a3b-fp8`, `LLM_MAX_TOKENS=1024`, `MED_DB_FILENAME=medicine_catalog_public.sqlite3.gz`, `DIR_DB_FILENAME=healthcare_directory_public.sqlite3.gz`, rate limits, and `CORS_ORIGINS=https://safa05-carebridge-ai.static.hf.space,https://huggingface.co`.)*
   - *(If using the private academic doctor directory DB, change `DIR_DB_FILENAME` to `healthcare_directory.sqlite3.gz`.)*
3. Verify live backend health:
   ```powershell
   curl.exe https://<your-render-service>.onrender.com/health
   curl.exe "https://<your-render-service>.onrender.com/medicines?q=Panadol&limit=3"
   ```

### Step D — Rebuild & Stage HF Static Frontend With Your Live HTTPS Backend URL
```powershell
cd C:\Users\HP\CareBridge\frontend
$env:EXPO_PUBLIC_API_URL = "https://<your-render-service>.onrender.com"
npm run build:web
npm run prepare:hf-static
```
Confirm `prepare:hf-static` prints `Configured API URL: https://<your-render-service>.onrender.com`, `Forbidden files: 0`, and `Secret hits: 0` (with zero `[WARN]` lines). Then upload `C:\Users\HP\CareBridge\deploy\hf-static\` to `Safa05/carebridge-ai`.

---

## 2. Direct Free Vercel Frontend (Hobby Plan)

1. At [https://vercel.com/new](https://vercel.com/new), import **`SafaSohail123/carebridge-ai`** (`main` branch).
2. Set:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Other` *(read from `frontend/vercel.json`: `"framework": null`)*
   - **Build Command:** `npm run build:web`
   - **Output Directory:** `dist`
3. **Environment Variables:**
   - Leave `EXPO_PUBLIC_API_URL` **unset** for safe static showcase mode (`isHostedWithoutBackend()` immediately rejects calls with `ERR_BACKEND_UNCONFIGURED`, showing honest translated offline notices with zero mixed-content errors or fake data).
   - Or set `EXPO_PUBLIC_API_URL` to your live `https://<your-render-service>.onrender.com` URL and add `https://<your-project>.vercel.app` to backend `CORS_ORIGINS`. **Never put secret tokens in `EXPO_PUBLIC_*` variables.**

---

## 3. Local Full-Stack Mode (Atomic Chat + Full 250,277-Record Catalog)

1. **Start Atomic Chat** on `http://localhost:1337/v1` with `Qwen/qwen2_5-1_5b-instruct-q4_k_m` (`context_length: 4096`).
2. **Start FastAPI (`http://localhost:8000`):**
   ```powershell
   cd C:\Users\HP\CareBridge\backend
   .\venv\Scripts\python.exe main.py
   ```
3. **Start Expo Web (`http://localhost:8082`):**
   ```powershell
   cd C:\Users\HP\CareBridge\frontend
   npx expo start --web --port 8082
   ```

---

## Security & Free-Tier Notes
- **Render Free Sleep:** Spins down after 15 minutes idle; first request takes ~30–60s to wake.
- **No Secrets in Public Git:** `backend/private-data/`, `backend/indexes/`, `deploy/`, `dist/`, `.env`, `node_modules/`, `backend/venv/`, `references/`, and `.vercel/` are strictly excluded by `.gitignore`.
- **Rate Limits & Headers:** Built into `backend/main.py` (`RATE_LIMIT_PER_MIN=120`, `PHARMACIST_RATE_LIMIT_PER_MIN=20`, `PRESCRIPTION_RATE_LIMIT_PER_MIN=10`, plus `nosniff`, `DENY`, `no-referrer`, and trailing-slash-normalized `CORS_ORIGINS`).
