# CareBridge Deployment Guide (Free, Private, Non-Docker HTTPS)

## Selected Architecture

| Layer | Service | Visibility | Cost | Why |
|---|---|---|---|---|
| **Source Code** | GitHub Repository | **Private** | **\$0** | Source code only — zero DBs, private datasets, `.env`, or tokens. |
| **Frontend (HTTPS)** | Hugging Face Static Space (`Safa05/carebridge-ai`) | **Private** | **\$0** | Serves `frontend/dist` (~10 MB) with SPA route fallbacks (`404.html` + 21 route `index.html` files). |
| **Catalog Storage** | Hugging Face Dataset (`Safa05/carebridge-catalog-data`) | **Private** | **\$0** | Stores read-only gzipped `medicine_catalog_public.sqlite3.gz` (1,962 records) + `healthcare_directory_public.sqlite3.gz` (institutional pointers only, 0 scraped doctors). |
| **Backend API (HTTPS)** | Render Free Native Python Web Service (`render.yaml`) | Private repo deploy | **\$0** | No Docker; Python 3.11 + FastAPI + Uvicorn + SQLite FTS5 RAG + `validate_llm_payload()` grounding + rate limiting. |
| **AI Inference (Qwen)** | **Cloudflare Workers AI** (`10,000 Neurons/day` free) | Server-side only | **\$0** | No credit card required; keeps `LLM_API_KEY` strictly server-side. Local `Qwen2.5-1.5B` Atomic Chat remains unchanged for laptop dev. |

---

## Verified Official Cloudflare Workers AI Qwen Models

Checked against `developers.cloudflare.com/workers-ai/models/`:

| Model ID | Status | Notes |
|---|---|---|
| **`@cf/qwen/qwen3-30b-a3b-fp8`** *(Recommended)* | Verified | MoE FP8 (`4,625 Neurons / 1M input tokens`). Very efficient on the `10,000 Neurons/day` free allowance (hundreds of short grounded RAG calls per day before reset at `00:00 UTC`). |
| `@cf/qwen/qwen3.8-27b` *(Alternative)* | Verified | Dense 27B multimodal/instruct model (`262K` context). Uses more Neurons per call than `qwen3-30b-a3b-fp8`. |
| `@cf/qwen/qwen2.5-coder-32b-instruct` | Verified | Code-specialized (not recommended for clinical pharmacist Q&A). |
| `@cf/qwen/qwq-32b` | Deprecated | Do not use. |

> **Correction:** `@cf/qwen/qwen2.5-7b-chat` is **not** in Cloudflare's official Workers AI catalog and has been replaced with **`@cf/qwen/qwen3-30b-a3b-fp8`**.

### Qwen3 Compatibility (`<think>` Tags & Headroom)
- `backend/rag_service.py` strips `<think>...</think>` blocks inside `_extract_json_object()` **before** parsing JSON, leaving `validate_llm_payload()` clinical grounding checks fully intact.
- `backend/llm_client.py` reads optional `LLM_MAX_TOKENS` (default **`480`** locally for Atomic Chat; set to **`1024`** on Render for Qwen3 headroom).
- When `LLM_BASE_URL` / `LLM_MODEL_ID` are unset locally, CareBridge continues using `http://localhost:1337/v1` and `Qwen/qwen2_5-1_5b-instruct-q4_k_m` unchanged.

---

## Empirical Browser Test Verdict (Why We Do Not Use Browser Inference)

Tested `onnx-community/Qwen2.5-1.5B-Instruct` via `@huggingface/transformers@3` in Chrome on this laptop (`8 GB RAM`, Intel `gen-12lp` WebGPU with `shader-f16`, `crossOriginIsolated: false`):
- Selected `onnx/model_q4f16.onnx` (`1,165.3 MB`).
- **Result: `TIMEOUT` at `+90.22s`** — downloaded only **`173.5 / 1,165.3 MB` (`15%`, ~`1.96 MB/s`)**.
- At that rate, first-load download takes ~10 minutes before allocating 1.5–2.0 GB VRAM/RAM. Server-side Cloudflare Workers AI avoids that download and guarantees `validate_llm_payload()` runs before output reaches the user.

---

## Pre-Deployment Live Synthetic Inference Test

Before uploading anything or deploying to Render, verify your real Cloudflare account and model ID locally using synthetic input only:

```powershell
cd C:\Users\HP\CareBridge\backend
$env:CLOUDFLARE_ACCOUNT_ID = "<your-account-id>"
$env:CLOUDFLARE_API_TOKEN  = "<your-workers-ai-token>"
.\venv\Scripts\python.exe test_cloudflare_inference.py
```

This tests:
1. Direct chat completion probe against Cloudflare's OpenAI-compatible `/ai/v1/chat/completions` endpoint.
2. Full CareBridge RAG + `validate_llm_payload()` pipeline against the **1,962-record** `medicine_catalog_public.sqlite3` (never touches the local 250,277-record database).

---

## Separate Restricted Access Tokens (Least Privilege)

| Token | Stored Where | Scope |
|---|---|---|
| **`LLM_API_KEY`** | Render env var (`sync: false`) | Cloudflare API Token: **Workers AI** permission ONLY (scoped to your account) |
| **`HF_DATASET_TOKEN`** | Render env var (`sync: false`) | HF fine-grained: **Read** to private `Safa05/carebridge-catalog-data` ONLY |
| **`HF_SPACE_TOKEN`** | Local laptop only (never Render/GitHub) | HF fine-grained: **Write** to private `Safa05/carebridge-ai` ONLY |
| **`CAREBRIDGE_API_KEY`** *(optional)* | Render env var (`sync: false`) | Optional `X-API-Key` guard for `POST /pharmacist` and `POST /prescription/review` (never embed in public static browser JS) |

---

## Data Redistribution & Authorization Policy

| File | Records | Hosting Policy |
|---|---|---|
| `medicine_catalog_public.sqlite3` | **1,962** (`70` DRAP SmPC incl. `53` extracted PDFs + `1,892` DRAP formulary refs; `1.617 MB`) | **Private HF Dataset only** (non-commercial academic reference; no explicit SPDX/CC license published by DRAP). |
| `medicine_catalog.sqlite3` | **250,277** (`249 MB`) | **STRICTLY LOCAL** (contains third-party CSV/XLSX rows; never upload). |
| `healthcare_directory_public.sqlite3` | **49** institutional hospital pointers (or **19** public government hospitals via `--public-hospitals-only`), **0 scraped private doctor rows** | Built by `bootstrap_deploy_db.py --build-authorized-directory`. Avoids hosting scraped private-hospital doctor rosters externally. Frontend cleanly shows `"View Official Hospital Website"`. |
| `healthcare_directory.sqlite3` | **49** hospitals, **4,842** scraped doctor profiles (`7.3 MB`) | **Keep LOCAL** unless written consent is obtained from private hospitals. |

---

## API Security & Rate Limiting (`backend/main.py`)
- Per-IP sliding-window rate limiting (`X-Forwarded-For` aware, HTTP `429` + `Retry-After`): `RATE_LIMIT_PER_MIN=120`, `PHARMACIST_RATE_LIMIT_PER_MIN=20`, `PRESCRIPTION_RATE_LIMIT_PER_MIN=10`.
- Optional `CAREBRIDGE_API_KEY` (`X-API-Key` header, constant-time `hmac.compare_digest`).
- `GET /`, `GET /health`, and `OPTIONS` preflight bypass rate limiting and API-key checks.
- Security headers on all responses: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- Strict `CORS_ORIGINS` allowlist (never `*`).

---

## Step-by-Step Account & Token Setup (Do Not Upload Until Approved)

### 1. Cloudflare Workers AI (\$0 Free, No Credit Card)
1. Sign up / log in at `https://dash.cloudflare.com`.
2. Open **AI → Workers AI** from the left sidebar (activates the free `10,000 Neurons/day` tier).
3. Copy your **Account ID** (from the right sidebar on your dashboard/Workers AI page).
4. Go to **My Profile → API Tokens → Create Token → Create Custom Token**:
   - Name: `carebridge-workers-ai`
   - Permissions: **Account → Workers AI → Read** (and **Edit** if prompted by Cloudflare for REST calls; no other permissions).
   - Account Resources: Include → your account only.
5. Copy the generated token immediately (shown once). Never commit or paste it in Git/frontend code.
6. Run `test_cloudflare_inference.py` locally (command above) to confirm genuine Qwen3 inference before deployment.

### 2. GitHub (Private Repository)
1. Log in at `https://github.com` → **New repository** → name `carebridge` → set visibility to **Private** (leave empty, no README/gitignore).
2. Confirm `.gitignore` excludes `backend/private-data/`, `backend/indexes/*.sqlite3*`, `deploy/`, `frontend/dist/`, `references/`, `backup/`, `.env`, `node_modules/`, and `backend/venv/`.
3. Push only after your explicit approval (`git remote add origin <url>` and `git push -u origin main`).

### 3. Hugging Face (Private Space + Private Dataset + 2 Separate Tokens)
1. Open `https://huggingface.co/spaces/Safa05/carebridge-ai/settings` → verify SDK is **Static** and Visibility is **Private**.
2. Create a **Private** Dataset repository at `https://huggingface.co/new-dataset`: e.g. `Safa05/carebridge-catalog-data`, Visibility: **Private**.
3. Go to `https://huggingface.co/settings/tokens` → create **two separate Fine-grained tokens**:
   - `carebridge-dataset-read`: **Read access to contents of selected repos** → select `Safa05/carebridge-catalog-data` ONLY → paste into Render as `HF_DATASET_TOKEN`.
   - `carebridge-space-write`: **Write access to contents of selected repos** → select `Safa05/carebridge-ai` ONLY → keep strictly local for uploading `deploy/hf-static/`.

### 4. Render (Free Native Python Web Service, No Docker)
1. Sign up / log in at `https://render.com` using GitHub (Free plan, no credit card needed for free web services).
2. After pushing the private GitHub repo and uploading the gzipped DBs to `Safa05/carebridge-catalog-data`, choose **New → Blueprint** and select your private `carebridge` repo (`render.yaml` is pre-configured).
3. Enter the `sync: false` environment variables in Render Dashboard:
   - `LLM_BASE_URL` = `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`
   - `LLM_API_KEY` = your Cloudflare Workers AI token
   - `HF_DATASET_TOKEN` = your `carebridge-dataset-read` token
   - `CATALOG_HF_REPO` = `Safa05/carebridge-catalog-data`
   - (`LLM_MODEL_ID=@cf/qwen/qwen3-30b-a3b-fp8`, `LLM_MAX_TOKENS=1024`, `MED_DB_FILENAME`, `DIR_DB_FILENAME`, rate limits, and `CORS_ORIGINS` are pre-filled by `render.yaml`.)
4. Verify `https://<your-service>.onrender.com/health` returns `"status": "ok"` and `"model": {"status": "configured"}`.

### 5. Build & Stage Frontend (After Render URL Is Live & Approved)
```powershell
cd C:\Users\HP\CareBridge\frontend
$env:EXPO_PUBLIC_API_URL = "https://<your-service>.onrender.com"
npm run build:web
npm run prepare:hf-static
```
Then upload `C:\Users\HP\CareBridge\deploy\hf-static\` to private Space `Safa05/carebridge-ai`.

### 6. Alternative Free Frontend: Vercel (from Private GitHub Repo)
1. In Vercel (`https://vercel.com`), click **Add New → Project** and import your private `carebridge` GitHub repository.
2. Set **Root Directory** to `frontend`. Vercel automatically reads `frontend/vercel.json`:
   - `buildCommand`: `npm run build:web`
   - `outputDirectory`: `dist`
   - SPA fallback rewrite excludes `/_expo/`, `/assets/`, and `/favicon.ico` so deep links refresh cleanly.
   - Immutable caching on `/_expo/static/(.*)` plus security headers (`nosniff`, `SAMEORIGIN`, `strict-origin-when-cross-origin`).
3. Optional Environment Variable: set `EXPO_PUBLIC_API_URL` in **Project Settings → Environment Variables** to your live HTTPS backend URL (never put server API keys or HF tokens in `EXPO_PUBLIC_*` variables).
4. Remember to add your assigned `https://<your-project>.vercel.app` origin to the backend `CORS_ORIGINS` allowlist.
