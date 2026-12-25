# CareBridge Deployment Guide (Free, Non-Docker HTTPS)

## Recommended Architecture

| Layer | Service | Cost | Why |
|---|---|---|---|
| **Frontend (HTTPS)** | Hugging Face Static Space (`Safa05/carebridge-ai`) | **$0** | Reuses your existing Space; serves `frontend/dist` (~10 MB) with SPA route fallbacks (`404.html` + 21 route `index.html` files). |
| **Backend API (HTTPS)** | Render Free Native Python Web Service (`render.yaml`) | **$0** | No Docker required; native Python 3.11 + FastAPI + Uvicorn + SQLite FTS5 RAG + server-side `validate_llm_payload()` grounding validation + rate limiting. |
| **AI Inference (Qwen)** | Cloudflare Workers AI (`10,000 Neurons/day` free) **or** Groq Free Tier (OpenAI-compatible) | **$0** | No credit card required, no laptop needed, keeps `LLM_API_KEY` strictly server-side. Lowest-cost paid Qwen fallback: OpenRouter (`qwen/qwen3.7-flash`, `$0.03/$0.13` per 1M tokens). |

---

## Verified Provider Audit (Why We Switched Away From HF Inference Router)

Live checks performed against Hugging Face's API confirmed:
- Free Hugging Face accounts currently include **`$0.00` monthly inference credits** (requests return HTTP `402` without prepaid credits or PRO `$9/mo`).
- `Qwen/Qwen2.5-7B-Instruct`, `Qwen/Qwen2.5-3B-Instruct`, and `Qwen/Qwen2.5-1.5B-Instruct` currently have **`0` deployed inference providers** on HF Inference Router (`inferenceProviderMapping: []`).
- Verified `$0` no-card OpenAI-compatible alternatives:
  1. **Cloudflare Workers AI** — `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`, `10,000 Neurons/day` free (resets `00:00 UTC`), Qwen models (e.g., `@cf/qwen/qwen2.5-7b-chat` / `@cf/qwen/qwen3.8-27b`).
  2. **Groq** — `https://api.groq.com/openai/v1`, free tier (no card), fast LPU inference, verify active Qwen model ID (e.g., `qwen/qwen3.8-27b`) and current RPM/RPD caps in Groq Console.
  3. **OpenRouter (Lowest-Cost Paid Qwen)** — `https://openrouter.ai/api/v1`, `qwen/qwen3.7-flash` at `$0.030/1M` input and `$0.130/1M` output tokens (no free Qwen models currently listed).

---

## Empirical Laptop Browser Test: `onnx-community/Qwen2.5-1.5B-Instruct` (Transformers.js)

Tested directly in the browser on this laptop (`Intel Core i7-1195G7`, `8 GB RAM`, `~835 MB` free RAM, Intel `gen-12lp` WebGPU):
- **Capabilities detected:** `hasNavigatorGpu: true`, `hasShaderF16: true`, `maxBufferSize: 2147483648` (2 GB), `deviceMemoryGB: 8`, `hardwareConcurrency: 8`, `crossOriginIsolated: false`, `sharedArrayBufferAvailable: false`.
- **Selected config:** `device: "webgpu"`, `dtype: "q4f16"` (`onnx/model_q4f16.onnx` = **`1,165.3 MB`**).
- **Measured result:** **`TIMEOUT` at `+90.22s`** — downloaded only **`173.5 / 1,165.3 MB` (`15%`)** (~`1.96 MB/s` effective download speed).
- **Verdict — Unsuitable for public CareBridge deployment:**
  - At ~1.96 MB/s, downloading weights alone takes **~10 minutes** on a typical broadband connection (and much longer/unusable on mobile data in Pakistan).
  - Requires **1.5–2.0 GB VRAM** (WebGPU) or **1.8–2.5 GB RAM** (WASM CPU), risking tab crashes on 4–8 GB laptops and phones.
  - HF Static Spaces do not permit custom `COOP`/`COEP` headers, so `SharedArrayBuffer` / multi-threaded WASM fallback is unavailable.
  - Keeping inference server-side on FastAPI preserves **mandatory `validate_llm_payload()` grounding validation** before displaying any clinical output.

---

## Separate Restricted Access Tokens (Principle of Least Privilege)

Never reuse a single broad token across services:

| Token | Where Stored | Scope | Purpose |
|---|---|---|---|
| **`HF_SPACE_TOKEN`** | Local laptop only (never Render/GitHub) | HF fine-grained: **Write** to `Safa05/carebridge-ai` ONLY | Upload static `deploy/hf-static/` build |
| **`HF_DATASET_TOKEN`** | Render env var (`sync: false`) | HF fine-grained: **Read** to `Safa05/carebridge-catalog-data` ONLY | Download read-only `.sqlite3.gz` files on Render boot |
| **`LLM_API_KEY`** | Render env var (`sync: false`) | Provider-scoped inference key ONLY (Cloudflare Workers AI / Groq / OpenRouter) | Server-side Qwen chat completions |
| **`CAREBRIDGE_API_KEY`** *(optional)* | Render env var (`sync: false`) | Random secret string | Optional `X-API-Key` guard for `POST /pharmacist` and `POST /prescription/review` (never embed in public static browser JS) |

---

## API Security & Rate Limiting

`backend/main.py` enforces built-in protections with zero extra dependencies:
- **Per-IP sliding-window rate limiting** (reads first IP from `X-Forwarded-For` behind Render; returns HTTP `429` + `Retry-After`):
  - General routes: `RATE_LIMIT_PER_MIN=120`
  - `POST /pharmacist`: `PHARMACIST_RATE_LIMIT_PER_MIN=20`
  - `POST /prescription/review`: `PRESCRIPTION_RATE_LIMIT_PER_MIN=10`
- **Optional API key guard** (`CAREBRIDGE_API_KEY`, verified via constant-time `hmac.compare_digest` on `X-API-Key`).
- **Health/preflight exemptions:** `GET /`, `GET /health`, and `OPTIONS` preflight bypass rate limiting and API-key checks.
- **Security headers** on every response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **Strict CORS allowlist:** configured via `CORS_ORIGINS` (never `*`).

---

## Data Redistribution Rights Audit

| Dataset | Scope | Current Status & Guidance |
|---|---|---|
| `medicine_catalog_public.sqlite3` | **1,962 records** (`70` DRAP SmPC incl. `53` extracted PDFs + `1,892` DRAP formulary references; `1.617 MB`) | **No explicit SPDX/CC open-data license** on DRAP filings or the formulary CSV. Suitable as factual, non-commercial academic reference with attribution/links; obtain formal permission before commercial redistribution. |
| `medicine_catalog.sqlite3` | **250,277 records** (`249 MB`) | **Keep LOCAL ONLY.** Contains third-party dataset rows; do not upload to GitHub or public Spaces. |
| `healthcare_directory.sqlite3` | **49 hospitals, 4,842 doctors** (`7.3 MB`) | Compiled from public official hospital sites & provincial registries with zero embedded copyrighted photos and direct links back to official profiles. Private hospital websites often restrict bulk scraping/commercial republication in their Terms of Use — keep private/non-commercial for academic demo and seek written consent (or use official government registry APIs only) before public commercial redistribution. |

---

## Individual Setup Guides

### Part A — Hugging Face Setup
1. **Confirm Space (`Safa05/carebridge-ai`):** Ensure it uses the **Static** SDK (already staged in `deploy/hf-static/README.md`).
2. **Create a Private Dataset Repo:** e.g. `Safa05/carebridge-catalog-data` (visibility: **Private**).
   - After approval, upload gzipped read-only files:
     - `medicine_catalog_public.sqlite3.gz` (1,962-record subset)
     - `healthcare_directory.sqlite3.gz` (if approved for academic demo hosting)
3. **Create Two Separate Fine-Grained Tokens** at `https://huggingface.co/settings/tokens`:
   - `carebridge-space-upload`: **Write** access to `Safa05/carebridge-ai` only (keep local).
   - `carebridge-render-dataset-read`: **Read** access to `Safa05/carebridge-catalog-data` only (paste into Render as `HF_DATASET_TOKEN`).

### Part B — GitHub Setup
1. Create a **new empty repository** on GitHub (Private recommended while finalizing academic permissions).
2. Verify `.gitignore` excludes `backend/private-data/`, `backend/indexes/*.sqlite3*`, `deploy/`, `frontend/dist/`, `references/`, `backup/`, `.env`, `node_modules/`, and `backend/venv/`.
3. After approval, add the remote and push only the clean baseline/deployment commits (`git remote add origin <repo-url>` and `git push -u origin main`).

### Part C — Render Setup (Free Native Python, No Docker)
1. In Render (`https://render.com`), choose **New → Blueprint** and select your GitHub repo (`render.yaml` is ready), or **New → Web Service** with:
   - **Root Directory:** `backend`
   - **Runtime:** Python `3.11.9`
   - **Build Command:** `pip install -r requirements-deploy.txt`
   - **Start Command:** `python bootstrap_deploy_db.py --ensure-runtime-dbs && uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
   - **Plan:** Free
2. Fill the `sync: false` environment variables in Render Dashboard (`LLM_BASE_URL`, `LLM_MODEL_ID`, `LLM_API_KEY`, `HF_DATASET_TOKEN`, `CATALOG_HF_REPO`).
3. Verify `https://<your-service>.onrender.com/health` returns `"status": "ok"` and `"model.status"` is `"connected"` or `"configured"` (Cloudflare Workers AI).
4. Test `POST /pharmacist` with a synthetic query (e.g., `Panadol 500mg`) to confirm grounded JSON + server-side validation.

### Part D — Build & Stage Frontend for HF Static Space
```powershell
cd C:\Users\HP\CareBridge\frontend
$env:EXPO_PUBLIC_API_URL = "https://<your-service>.onrender.com"
npm run build:web
npm run prepare:hf-static
```
After approval, upload the contents of `C:\Users\HP\CareBridge\deploy\hf-static\` to `Safa05/carebridge-ai` using `HF_SPACE_TOKEN`.

---

## Known Free-Tier Limitations
- **Render Free Sleep:** Spins down after 15 minutes idle; first request after idle takes ~30–60s to wake.
- **Render Ephemeral Disk:** `bootstrap_deploy_db.py --ensure-runtime-dbs` re-downloads read-only SQLite DBs automatically on boot.
- **Tesseract OCR:** Not installed natively on Render Python free tier; image prescriptions prompt honest manual entry while `.txt` and embedded-text `.pdf` work via `pypdf`.
- **Provider Quotas:** If daily free AI quotas (e.g. 10,000 Cloudflare Neurons/day or Groq daily limit) are exhausted, CareBridge falls back cleanly to deterministic, grounded reference responses without inventing clinical claims.
