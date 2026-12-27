# Deploying Diecast-to-3D (Vercel Frontend + Render Backend + BYOK)

This project splits cleanly into:
- **Render Web Service (`pipeline/server.py`):** Runs the Python FastAPI + `trimesh` + `Pillow` 3D pipeline, Hot Wheels Wiki search, and persistent `.glb` storage with BYOK multi-provider adapters (**Gemini**, **ChatGPT / OpenAI**, **Claude / Anthropic**, **Grok / xAI**).
- **Vercel (`web/`):** Serves the Next.js 16 + Three.js WebGL UI and forwards API requests + user-supplied `X-AI-*` headers over HTTPS to Render.

---

## 1. Deploy the Backend on Render

1. Push the repository to GitHub/GitLab.
2. In Render Dashboard, create a **New Blueprint** (using [`render.yaml`](./render.yaml)) or **New Web Service** with:
   - **Root Directory:** `.` (repository root)
   - **Build Command:** `pip install -r pipeline/requirements.txt`
   - **Start Command:** `uvicorn pipeline.server:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
   - **Persistent Disk (Starter plan+):** Mount `/var/data` (1 GB+). On first boot, `pipeline/server.py` automatically seeds any starter models from `./library` into `LIBRARY_DIR`.
3. Configure Render Environment Variables:
   - `PYTHON_VERSION=3.12.8`
   - `LIBRARY_DIR=/var/data/library`
   - `WORK_DIR=/tmp/work`
   - `ALLOW_SERVER_DEMO_KEY=false` *(strict BYOK mode — users supply their own key; set `true` and add `GEMINI_API_KEY` only if offering a shared demo fallback)*
   - `ALLOWED_ORIGINS=https://<your-vercel-app>.vercel.app,http://localhost:3000`
4. Wait for deploy and copy your Render URL (e.g. `https://diecast-3d-backend.onrender.com`).

---

## 2. Deploy the Frontend on Vercel

1. In Vercel Dashboard, click **Add New Project** and import the same repository:
   - **Root Directory:** `web`
   - **Framework Preset:** Next.js
   - **Install Command:** `bun install`
   - **Build Command:** `bun run build`
2. Add Vercel Environment Variables (Production + Preview):
   - `NEXT_PUBLIC_API_BASE_URL=https://diecast-3d-backend.onrender.com`
   - `BACKEND_API_URL=https://diecast-3d-backend.onrender.com`
   - Do **not** configure provider API keys on Vercel.
3. Click **Deploy**, copy your live Vercel URL, and confirm `ALLOWED_ORIGINS` on Render includes it.

---

## 3. Using Multiple AI Models (BYOK)

Users click **API key & model** inside the **Build 3D model via Cloud AI** panel (or before using **Scan card**):
- Choose **Gemini (Google)**, **ChatGPT (OpenAI)**, **Claude (Anthropic)**, or **Grok (xAI)**.
- Pick or type any vision-capable model ID (`gemini-2.5-flash`, `gpt-4.1`, `claude-sonnet-4-20250514`, `grok-2-vision-1212`, etc.).
- Paste their personal API key. Keys stay strictly in browser `localStorage`, travel only via HTTPS headers (`X-AI-Provider`, `X-AI-Model`, `X-AI-Api-Key`) to the backend, and are redacted from server error messages.
