# NoteSphere AI — Chat with Your Workshop Notes

> *Your Notes. Your Knowledge. Your AI Study Partner.*

**NoteSphere AI** is a full-stack, RAG-powered study library designed with an **Obsidian & Terracotta** editorial aesthetic. Students can upload multiple workshop PDFs, ask citation-grounded questions with conversation memory, generate flashcards, take adaptive quizzes, and identify weak topics backed by multi-question evidence.

---

## Architecture & Tech Stack

- **Frontend:** React 18, TypeScript, Tailwind CSS, React Router v6, Lucide Icons, Vite
- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2.0, Alembic migrations, PyJWT + bcrypt
- **PDF & OCR Pipeline:** PyMuPDF (`pymupdf`) page-by-page extraction with `pytesseract` OCR fallback for scanned pages
- **Embeddings & Vector Store:** `sentence-transformers` (`all-MiniLM-L6-v2`) + persistent **ChromaDB** isolated by authenticated `user_id`
- **LLM Inference:** Groq Cloud API (`llama-3.3-70b-versatile` & `llama-3.1-8b-instant`)
- **Database:** PostgreSQL (Supabase / Docker) with SQLite local development fallback

---

## Local Development Setup

### 1. Backend Setup

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` and set:
- `GROQ_API_KEY=gsk_...` (from Groq Console)
- `SECRET_KEY` (a random 32+ character secret)
- `DATABASE_URL` (leave default SQLite for quick local dev, or set your PostgreSQL / Supabase connection URI)

Run database migrations and start FastAPI:

```bash
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to `http://127.0.0.1:8000`.

### 3. Running Backend Tests

```bash
cd backend
pytest -v
```

---

## Production Deployment Guide

### Database (Supabase PostgreSQL)
1. Create a Supabase project and copy the PostgreSQL connection string (`postgresql+psycopg://postgres:<PASSWORD>@db.<PROJECT>.supabase.co:5432/postgres?sslmode=require`).
2. Run `alembic upgrade head` against `DATABASE_URL` (the included Render start command runs this automatically).

### Backend (Render)
- Use `backend/render.yaml` (includes a persistent disk mounted at `/opt/render/project/src/backend/data` for uploaded PDFs and ChromaDB vectors).
- Set environment variables in Render Dashboard: `DATABASE_URL`, `GROQ_API_KEY`, `SECRET_KEY`, `CORS_ORIGINS=https://your-vercel-domain.vercel.app`.

### Frontend (Vercel)
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_BASE_URL=https://your-render-service.onrender.com/api/v1`
- `frontend/vercel.json` handles SPA client-side routing rewrites.

### Optional Docker Compose (Postgres + Backend)
```bash
GROQ_API_KEY=gsk_... docker compose up --build
```
