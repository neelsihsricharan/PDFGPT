# Phase 1: Project Planning & System Architecture

## 1. Project Objectives & Target Users

**Chat with Your Workshop Notes** enables students, bootcamp participants, and self-learners to convert static technical PDFs, lecture slides, and workshop handouts into an interactive, citation-grounded study workspace.

- **Target Users**: University students, workshop attendees, engineering cohorts, and exam candidates managing multiple technical PDFs.
- **Core Goal**: Deliver factual, page-referenced answers strictly grounded in each student's uploaded PDFs, paired with active-recall flashcards, adaptive MCQs, and weak-topic diagnostics.

---

## 2. Functional & Non-Functional Requirements

### Functional Requirements
1. **Authentication & User Isolation**: Student registration, login, logout, password hashing (`bcrypt`/`bcryptjs`), JWT + HttpOnly session validation, strict `user_id` ownership enforcement on every resource.
2. **PDF Ingestion Pipeline**: Multi-PDF upload with MIME/extension and file-size validation, page-preserving text extraction (`PyPDF` / `pdfjs-dist`), empty/scanned PDF detection, ~500-token chunking with overlap, status tracking (`processing`, `ready`, `failed`), search, and deletion.
3. **RAG Retrieval & Conversational Memory**:
   - **All Notes** mode (search across all documents owned by the authenticated user).
   - **Selected Document** mode (restrict search to one chosen `document_id`).
   - Top 3–5 relevant chunks filtered by cosine similarity threshold.
   - Bounded recent conversation history window (last 6 messages) for resolving follow-ups while re-running semantic retrieval on every factual turn.
   - Strict source grounding refusal: `"Sorry, this information was not found in your uploaded workshop notes."`
4. **Personalized Learning**:
   - Flashcard generation (All Notes or Selected PDF), flip review, Known / Need Revision tracking, persistence.
   - Quiz generation (4-option MCQs), grading, source-grounded explanations for wrong answers, quiz history.
   - Weak-topic aggregation (`accuracy`, `attempt_count`, study recommendations).

### Non-Functional Requirements
- Parameterized SQL queries (SQLite for local dev, PostgreSQL-compatible schema for production).
- Single-instance embedding initialization and persisted vector index with safe `vector_id -> chunk_id` mapping and full index reconstruction.
- API key isolation (server-side only), CSRF protection on cookie-authenticated mutations, zero tokens in browser storage.
- Responsive UI (`1440px` desktop workspace + mobile navigation), WCAG AA contrast, tabular numeric alignment.

---

## 3. System Architecture Diagram

```text
+-----------------------------------------------------------------------+
|                         React + Vite Frontend                         |
|  Auth | Dashboard | Documents | RAG Chat | Flashcards | Quiz | Stats  |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / REST JSON (Bearer + HttpOnly)
                                    v
+-----------------------------------------------------------------------+
|                     API Gateway & Auth Middleware                     |
|  - Live Preview Runtime: Express (server.ts) on :3000                 |
|  - Production Python Option: FastAPI (backend/app/main.py) on :8000   |
+------+------------------------+-----------------------+---------------+
       |                        |                       |
       v                        v                       v
+--------------+      +-------------------+    +-----------------------+
| PDF & Chunk  |      | Vector Index      |    | LLM Inference Service |
| Processor    |      | (FAISS / Cosine   |    | - Groq Llama 3.3 70B  |
| - Page texts |      |  Persisted Store) |    | - Gemini 4 Hydrogen   |
| - ~500 tok   |      | - User isolated   |    |   fallback in sandbox |
+------+-------+      +---------+---------+    +-----------+-----------+
       |                        |                          |
       +------------------------+--------------------------+
                                |
                                v
+-----------------------------------------------------------------------+
|              Relational Database (SQLite / PostgreSQL)                |
| users | documents | document_chunks | conversations | messages        |
| flashcards | quiz_results | weak_topics | vector_entries              |
+-----------------------------------------------------------------------+
```

---

## 4. Database Schema

- **users**: `id`, `name`, `email` (unique, indexed), `password_hash`, `created_at`
- **documents**: `id`, `user_id` (FK -> users, indexed), `filename`, `file_size`, `page_count`, `upload_date`, `processing_status`, `error_message`
- **document_chunks**: `id`, `document_id` (FK -> documents CASCADE, indexed), `user_id` (indexed), `chunk_index`, `chunk_text`, `page_number`, `token_count`
- **vector_entries**: `id`, `user_id` (indexed), `document_id` (FK -> documents CASCADE, indexed), `chunk_id` (FK -> document_chunks CASCADE), `embedding_json`
- **conversations**: `id`, `user_id` (FK -> users, indexed), `document_id` (nullable FK), `title`, `created_at`, `updated_at`
- **messages**: `id`, `conversation_id` (FK -> conversations CASCADE, indexed), `role` (`user`|`assistant`), `content`, `sources_json`, `created_at`
- **flashcards**: `id`, `user_id` (FK -> users, indexed), `document_id` (nullable FK), `topic`, `question`, `answer`, `status` (`unreviewed`|`known`|`needs_revision`), `created_at`
- **quiz_results**: `id`, `user_id` (FK -> users, indexed), `document_id` (nullable FK), `topic`, `score`, `total_questions`, `details_json`, `created_at`
- **weak_topics**: `id`, `user_id` (FK -> users, indexed), `topic`, `correct_count`, `total_attempts`, `accuracy`, `attempt_count`, `updated_at`

---

## 5. REST API Design

| Domain | Method & Path | Description |
| :--- | :--- | :--- |
| Auth | `POST /api/auth/register` | Register student account, hash password, issue session |
| Auth | `POST /api/auth/login` | Verify credentials, issue JWT & HttpOnly cookie |
| Auth | `POST /api/auth/logout` | Clear session cookie |
| Auth | `GET /api/auth/me` | Return authenticated student profile |
| Documents | `POST /api/documents/upload` | Upload 1+ PDFs, extract pages, chunk, embed, index |
| Documents | `GET /api/documents` | List user's documents (supports search & pagination) |
| Documents | `DELETE /api/documents/:id` | Delete document, chunks, and vector entries |
| Chat | `POST /api/chat` | RAG Q&A (`all` or `document` scope) with citations & memory |
| Chat | `GET /api/conversations` | List user's conversations (paginated) |
| Chat | `GET /api/conversations/:id` | Fetch conversation & messages |
| Chat | `DELETE /api/conversations/:id` | Delete conversation |
| Flashcards | `POST /api/flashcards/generate` | Generate grounded flashcards via structured JSON |
| Flashcards | `GET /api/flashcards` | List saved flashcards |
| Flashcards | `PATCH /api/flashcards/:id` | Update mastery status (`known` / `needs_revision`) |
| Flashcards | `DELETE /api/flashcards/:id` | Remove flashcard |
| Quizzes | `POST /api/quiz/generate` | Generate 4-option MCQ quiz from selected/all notes |
| Quizzes | `POST /api/quiz/submit` | Grade answers, generate source explanations, update weak topics |
| Quizzes | `GET /api/quiz/history` | List past quiz attempts |
| Analytics | `GET /api/analytics/weak-topics` | Return weak/strong topics & study recommendations |
| Analytics | `GET /api/analytics/progress` | Return dashboard summary metrics & recent activity |
| System | `GET /api/health` | Health & readiness check |

---

## 6. Project Folder Structure

```text
/
├── server.ts                  # Express + Vite runtime server (port 3000)
├── server/                    # Live full-stack TypeScript backend modules
│   ├── db.ts                  # SQLite schema & persistence helpers
│   ├── auth.ts                # bcryptjs + JWT + HttpOnly cookie auth
│   ├── pdf.ts                 # Page-preserving PDF extraction & ~500-tok chunker
│   ├── embeddings.ts          # Normalized embeddings + persisted vector index
│   ├── llm.ts                 # Groq Llama / Gemini prompt templates & JSON validation
│   ├── rag.ts                 # Retrieval modes, follow-up window, source citations
│   ├── routes.ts              # Protected REST API router
│   └── backend.test.ts        # 20+ node:test backend & RAG integration tests
├── backend/                   # Production Python FastAPI + FAISS + SentenceTransformers
│   ├── app/
│   │   ├── main.py, config.py, database.py, models.py, schemas.py
│   │   ├── core/security.py
│   │   ├── services/ (pdf_service.py, embedding_service.py, faiss_service.py, llm_service.py, rag_service.py)
│   │   └── routers/ (auth.py, documents.py, chat.py, flashcards.py, quiz.py, analytics.py, health.py)
│   ├── alembic/               # PostgreSQL / SQLite migrations
│   ├── tests/test_api.py      # pytest + FastAPI TestClient test suite
│   ├── requirements.txt, Dockerfile, render.yaml, .env.example
├── src/                       # React + Vite + Tailwind frontend
│   ├── types.ts, api/client.ts, context/AuthContext.tsx
│   ├── components/ (Layout.tsx, AuthPages.tsx, DashboardView.tsx, DocumentsView.tsx, ChatView.tsx, FlashcardsView.tsx, QuizView.tsx, AnalyticsView.tsx, SettingsView.tsx)
│   └── App.tsx
├── docs/PHASE1_ARCHITECTURE.md
├── DEVELOPMENT_STATUS.md
└── README.md
```
