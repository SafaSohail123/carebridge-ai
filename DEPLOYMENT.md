# CareBridge Deployment Guide (Direct Free Vercel + Local Full-Stack)

This guide covers:
1. **Direct free Vercel deployment (Hobby plan)** for the React Native / Expo Router Web frontend straight from `https://github.com/SafaSohail123/carebridge-ai`.
2. **Local full-stack presentation mode** running **Atomic Chat (`Qwen2.5-1.5B-Instruct`)**, **FastAPI**, and **SQLite FTS5 RAG** on your laptop.

No Cloudflare, Hugging Face, Docker, Render, credit card, or paid services are required.

---

## 1. Direct Free Vercel Deployment (Frontend)

### Import Settings
1. Log in at [https://vercel.com](https://vercel.com) (Hobby free plan).
2. Click **Add New → Project** and import **`SafaSohail123/carebridge-ai`**.
3. Apply these exact project settings:

| Setting | Value |
|---|---|
| **Git Repository** | `https://github.com/SafaSohail123/carebridge-ai` (`main` branch) |
| **Root Directory** | `frontend` |
| **Framework Preset** | `Other` *(configured via `frontend/vercel.json`: `"framework": null`)* |
| **Install Command** | Default (`npm install`) |
| **Build Command** | `npm run build:web` |
| **Output Directory** | `dist` |

4. Click **Deploy**. Vercel reads [frontend/vercel.json](frontend/vercel.json) automatically, configuring:
   - **SPA Deep-Link Rewrites:** `"/((?!_expo/|assets/|favicon\\.ico).*)"` → `"/index.html"` so refreshing `/dashboard`, `/pharmacist`, `/medicines`, `/hospitals`, `/doctors`, `/settings`, etc. works cleanly without breaking static assets or fonts.
   - **Immutable Caching:** `Cache-Control: public, max-age=31536000, immutable` on `/_expo/static/(.*)`.
   - **Security Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin`.

### Environment Variables & Graceful Offline Behavior
- **Static Showcase Mode (Default — `EXPO_PUBLIC_API_URL` unset):**
  - On non-local hosts (such as `https://<your-project>.vercel.app`), [frontend/src/services/api.ts](frontend/src/services/api.ts) detects that no backend URL is configured (`isHostedWithoutBackend()`) and immediately rejects API requests with `ERR_BACKEND_UNCONFIGURED` instead of sending broken mixed-content calls to `http://localhost:8000`.
  - The Medicine Directory, Hospital Directory, Doctor Directory, and AI Pharmacist cleanly display their translated English/Urdu *"Temporarily unavailable"* / *"Could not complete this request"* notices with **Retry** controls. **Zero fake responses or fabricated connection badges are ever shown.**
  - All frontend features — Homepage (ECG animation), Dashboard, EN/UR RTL switching, light/dark/system themes, accessibility settings, responsive layouts, Family/Reminders/Budget/Records/Appointments/Profile/Settings/Help/Legal pages — remain fully usable.
- **Optional Live Backend Connection:**
  - If you later expose an HTTPS FastAPI backend, set **`EXPO_PUBLIC_API_URL`** in **Vercel → Project Settings → Environment Variables** (Production), add your `https://<your-project>.vercel.app` URL to backend `CORS_ORIGINS`, and trigger a redeploy.
  - **Never** place secret tokens, passwords, or API keys in any `EXPO_PUBLIC_*` variable.

---

## 2. Local Full-Stack Mode (University Presentation With Live AI Pharmacist)

To demonstrate live **Qwen2.5-1.5B-Instruct** reasoning, SQLite FTS5 RAG over all **250,277** medicine records, and the **49-hospital / 4,842-doctor** directories during assessment:

1. **Start Atomic Chat** locally and verify `Qwen/qwen2_5-1_5b-instruct-q4_k_m` (`context_length: 4096`) is running on `http://localhost:1337/v1`.
2. **Start FastAPI Backend (`http://localhost:8000`):**
   ```powershell
   cd C:\Users\HP\CareBridge\backend
   .\venv\Scripts\python.exe main.py
   ```
3. **Start Expo Web Frontend (`http://localhost:8082`):**
   ```powershell
   cd C:\Users\HP\CareBridge\frontend
   npx expo start --web --port 8082
   ```
4. **Verify Live Health:**
   ```powershell
   curl.exe http://localhost:8000/health
   ```
   Confirm `"status": "ok"`, `"total_records": 250277`, and `"model": {"status": "connected"}`.

---

## 3. Repository Hygiene Checklist Before Deploying
- Private datasets (`backend/private-data/`), SQLite databases (`backend/indexes/*.sqlite3*`), `.env` files, model weights, `node_modules/`, `backend/venv/`, `dist/`, `deploy/`, `references/`, and `.vercel/` are all excluded via `.gitignore`.
- Use **synthetic test data only** during demonstrations.
- Keep `frontend/vercel.json`, `frontend/package.json`, and `backend/` configurations free of secrets.
