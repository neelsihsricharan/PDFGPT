# Chat with Your Workshop Notes

AI-powered RAG study workspace for uploading workshop PDFs, asking page-cited questions with follow-up memory, generating flashcards, taking quizzes, and diagnosing weak topics.

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons (`src/`)
- **Live Full-Stack Runtime (Port 3000):** Express (`server.ts`, `server/*.ts`) + SQLite (`node:sqlite`) + `pdfjs-dist` + Normalized Vector Index + Groq Cloud (`llama-3.3-70b-versatile`) / Gemini fallback
- **Python FastAPI Production Backend (`backend/`):** FastAPI, SQLAlchemy 2.0, Alembic, PyJWT + bcrypt, PyPDF, SentenceTransformers (`all-MiniLM-L6-v2`), FAISS, and Groq SDK

---

## Local Development

### Option A: Unified Full-Stack App (Node + Vite on Port 3000)

```bash
npm install
cp .env.example .env
# Set GROQ_API_KEY (or GEMINI_API_KEY) in .env
npm run dev
```

Run backend tests & typecheck:

```bash
npx --yes tsx --test server/backend.test.ts
npm run lint
npm run build
```

### Option B: Python FastAPI Backend (`backend/`)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set GROQ_API_KEY, SECRET_KEY, and DATABASE_URL in backend/.env
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Run pytest suite:

```bash
cd backend
pytest -v
```

---

## Production Deployment

### Backend on Render
- Blueprint: `backend/render.yaml` (includes persistent disk for uploaded PDFs and FAISS indexes).
- Set `DATABASE_URL` (PostgreSQL), `GROQ_API_KEY`, `SECRET_KEY`, and `CORS_ORIGINS`.

### Frontend on Vercel
- `vercel.json` configures SPA routing rewrites while preserving `/api/*` routes.
- Build command: `npm run build` | Output directory: `dist`
- Set `VITE_API_BASE_URL` to your deployed backend `/api` URL (e.g., `https://your-api.onrender.com/api`).

---

## Required Environment Variables

| Variable | Description |
| :--- | :--- |
| `GROQ_API_KEY` | Groq Cloud API key for Llama inference (`llama-3.3-70b-versatile`) |
| `GROQ_MODEL` | Optional Groq model override (default `llama-3.3-70b-versatile`) |
| `GEMINI_API_KEY` | Optional Gemini API fallback key |
| `SECRET_KEY` / `JWT_SECRET` | Random 32+ char JWT signing secret |
| `DATABASE_PATH` / `DATABASE_URL` | SQLite path (dev) or PostgreSQL URI (prod) |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins |
| `VITE_API_BASE_URL` | Frontend API base URL (`/api` for same-origin) |
