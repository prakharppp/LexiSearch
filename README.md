# LexiSearch — AI-Powered Legal Research Platform

> **Educational Use Disclaimer:** LexiSearch is an educational AI legal research platform built to demonstrate retrieval-augmented generation (RAG), hybrid search, and citation verification. Outputs do **not** constitute professional legal advice. Always verify citations independently against primary legal authorities.

LexiSearch is a full-stack legal research workspace that lets users upload legal PDFs (judgments, statutes, contracts, regulations, and briefs), extract and chunk text with preserved page-level provenance, run hybrid keyword + semantic search, compare documents, and ask natural-language legal questions backed by **verifiable, source-grounded citations**.

---

## Problem Statement

General-purpose LLMs frequently hallucinate case citations, mix holdings across jurisdictions, or omit exact page references. Legal research demands:
- **Exact keyword matching** for statutory sections, citations, and defined terms (`Article 21`, `SHA-256`, `Section 69B`).
- **Semantic understanding** for conceptual queries ("four-part proportionality test", "metadata retention cap").
- **Auditability** so every claim links directly to a verified passage, document title, section heading, and page number—or explicitly flags *insufficient evidence*.

---

## Implemented Features

- **Authentication & Isolation**
  - User registration and login with `bcryptjs` password hashing (12 rounds) and signed JWT bearer tokens.
  - Strict per-user ownership isolation across documents, chunks, search results, conversations, and analytics.
  - Rate limiting (`express-rate-limit`), security headers (`helmet`), CORS configuration, Zod request validation, and secret-redacting structured logging.
- **Legal Document Ingestion & Management**
  - PDF upload with Multer size limits and `%PDF-` magic-byte verification.
  - Page-preserving extraction (`pdfjs-dist` locally; optional Python FastAPI + `pypdf` microservice).
  - Legal text normalization (ligatures, soft hyphenation, standalone page numbers, repeated running headers/footers).
  - Section-aware chunking with configurable overlap and preserved `pageStart`/`pageEnd` and `sectionHeading` metadata.
  - Document listing, filtering, chunk viewer, original PDF inline viewer, and cascading deletion of files + chunks + index entries.
- **Hybrid Search (Reciprocal Rank Fusion)**
  - Supports `hybrid`, `keyword`, and `semantic` retrieval modes.
  - Filters by `documentType`, `jurisdiction`, and `documentIds`.
  - XSS-safe highlighted passages rendered as React nodes (never `dangerouslySetInnerHTML`).
  - Automatic graceful fallback to lexical BM25 retrieval when `GEMINI_API_KEY` is not configured.
- **AI Research Assistant (RAG + Citation Verification)**
  - Multi-turn conversational threads persisted in MongoDB.
  - Scope questions to specific uploaded documents.
  - **Prompt-injection isolation**: uploaded PDF text is wrapped in `<untrusted_document_passage>` tags with boundary-tag neutralization and strict system instructions.
  - **Post-generation citation verifier**: checks every proposed citation against retrieved `chunkId`, `documentId`, and quote overlap, rejecting fabricated or ungrounded citations before responding.
  - Explicit `insufficientEvidence` handling when retrieved passages do not support an answer.
- **Legal Document Intelligence & Comparison**
  - Extractive baseline intelligence immediately upon upload (summary, key concepts, section headings, statutes referenced, parties, court/citation metadata).
  - On-demand **Gemini AI analysis** (`POST /api/documents/:id/analyze`) with structured JSON output.
  - Compare 2–5 ready documents in either **Extractive Baseline** mode or **Gemini AI Comparative Synthesis** mode.
- **Research Dashboard**
  - Real-time metrics aggregated from MongoDB (documents, pages, chunks, searches, AI Q&As, vector coverage, corpus breakdown, recent search history, activity log, and runtime engine status).
- **Responsive UI**
  - React 18, Vite 6, TypeScript, Tailwind CSS with responsive sidebar navigation, mobile drawer, persistent light/dark mode, and accessible components.

---

## Technology Stack & Integration Status

LexiSearch is designed to run comfortably on an **8 GB RAM development machine** while supporting full external service deployments via Docker Compose.

| Layer | Technology | Status in Current Repo |
| --- | --- | --- |
| Frontend | React 18, Vite 6, TypeScript, Tailwind CSS, React Router, Lucide Icons | Implemented & verified (`tsc`, `vite build`, Vitest) |
| Backend API | Node.js, Express.js, TypeScript, Zod, Multer, Helmet, JWT, bcryptjs | Implemented & verified (`tsc`, Vitest) |
| Database | MongoDB 9.0 (local) / Mongo 8.0 (Docker & CI) via Mongoose | Implemented & verified against live local `mongod` |
| LLM & Embeddings | Google Gemini API via `@google/genai` (`gemini-helium` Interactions API + `gemini-embedding-001`/`gemini-embedding-2`) | Implemented; verified with deterministic test provider (requires user's `GEMINI_API_KEY` for live API calls) |
| Keyword Search | `LocalBm25KeywordAdapter` (in-process Okapi BM25) / `ElasticsearchKeywordAdapter` (`@elastic/elasticsearch`) | Local BM25 verified end-to-end; Elasticsearch adapter implemented & tested via client-level mocks (live daemon not installed on dev machine) |
| Vector Database | `LocalMongoVectorAdapter` (MongoDB-persisted cosine similarity) / `MilvusVectorAdapter` (`@zilliz/milvus2-sdk-node` HNSW/COSINE) | Local Mongo vector adapter verified end-to-end; Milvus adapter implemented & tested via client-level mocks (live daemon not installed on dev machine) |
| PDF Processing | `pdfjs-dist` (Node.js) / optional Python FastAPI + `pypdf` (`services/pdf-processor`) | Node `pdfjs-dist` verified end-to-end on real PDFs; Python service scaffolded for Docker deployment |
| Containers & CI | Dockerfiles (backend, frontend, pdf-processor), `docker-compose.yml`, `docker-compose.lightweight.yml`, GitHub Actions CI | Configured & ready |

---

## Architecture Diagram

```mermaid
flowchart LR
    U[User Browser] --> FE["React + Vite + Tailwind (frontend/)"]
    FE -->|REST / JWT| API["Express + TypeScript API (backend/)"]

    API --> MONGO[("MongoDB\nUsers, Docs, Chunks,\nConversations, Audit")]
    API --> PDF["PDF Extraction\npdfjs-dist (local) or\nFastAPI + pypdf"]
    API --> KW["Keyword Search\nLocal BM25 or\nElasticsearch"]
    API --> VEC["Vector Store\nLocal Mongo Cosine or\nMilvus (HNSW)"]
    API --> GEM["Google Gemini API\n@google/genai\n(gemini-helium +\ngemini-embedding-001)"]
```

### RAG Pipeline

1. **Upload & Validation:** Multer accepts `.pdf` uploads and checks the `%PDF-` signature.
2. **Extraction & Cleaning:** Text is extracted page by page; ligatures, hyphenated breaks, standalone page numbers, and repeated running headers/footers are cleaned.
3. **Section-Aware Chunking:** Text is grouped along legal headings (`SECTION`, `ARTICLE`, `CLAUSE`, `RULE`, `CHAPTER`) with overlap while preserving `pageStart`, `pageEnd`, and `sectionHeading`.
4. **Dual Indexing:** Chunks are indexed for keyword retrieval (BM25 / Elasticsearch) and, when `GEMINI_API_KEY` is configured, embedded with Gemini and upserted into the vector store (local Mongo / Milvus).
5. **Hybrid Retrieval (RRF):** Incoming queries run keyword and semantic searches in parallel and fuse rankings using **Reciprocal Rank Fusion**:
   $$\text{RRF}(d) = w_{\text{kw}} \cdot \frac{1}{k + \text{rank}_{\text{kw}}(d)} + w_{\text{vec}} \cdot \frac{1}{k + \text{rank}_{\text{vec}}(d)} \quad (k = 60)$$
6. **Prompt-Safe Generation & Citation Verification:** Retrieved chunks are placed inside `<untrusted_document_passage>` tags to prevent prompt injection. Gemini returns structured JSON containing the answer, `insufficientEvidence`, and proposed citations. Each citation is verified against the retrieved chunk IDs, document IDs, and quote overlap; unsupported citations are stripped.

---

## Quick Start (Local 8 GB RAM Mode)

### Prerequisites
- Node.js `>= 20.0.0` and npm
- MongoDB running locally on `mongodb://127.0.0.1:27017`

### 1. Configure Environment Variables

```bash
cp .env.example backend/.env
cp frontend/.env.example frontend/.env
```

Edit `backend/.env` and set:
- `JWT_SECRET`: a strong random string (32+ characters).
- `GEMINI_API_KEY`: your API key from [Google AI Studio](https://aistudio.google.com/app/apikey). *(Optional to start browsing/uploading/keyword search; required for semantic search, RAG Q&A, and Gemini intelligence analysis.)*
- Leave `SEARCH_BACKEND=local`, `VECTOR_BACKEND=local`, and `PDF_PROCESSOR_MODE=local` for lightweight local development.

> Never commit `backend/.env` or any file containing real credentials. `.gitignore` excludes all `.env*` files except `.env.example`.

### 2. Install Dependencies

```bash
npm --prefix backend install
npm --prefix frontend install
```

### 3. Run Development Servers

In two terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend UI (http://localhost:5173)
npm run dev:frontend
```

### 4. Try Original Sample Legal PDFs

Three original, educational legal PDFs are included in `sample-docs/`:
- `01-apex-court-constitutional-privacy-judgment.pdf`
- `02-model-software-licensing-and-data-agreement.pdf`
- `03-digital-evidence-and-procedure-act-extract.pdf`

You can regenerate them anytime with `npm --prefix backend run generate:samples`.

---

## Docker Deployment Profiles

### Lightweight Stack (MongoDB + Backend, < 1 GB RAM)
```bash
docker compose -f docker-compose.lightweight.yml up --build
```

### Full External-Service Stack (MongoDB + Elasticsearch + Milvus + Python PDF Processor + Backend + Frontend)
```bash
export JWT_SECRET="replace-with-32-plus-char-random-secret"
export GEMINI_API_KEY="your-gemini-api-key"
docker compose up --build
```

---

## REST API Reference

All endpoints except `/api/health*` and `/api/auth/register|login` require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service liveness check |
| `GET` | `/api/health/ready` | Database connectivity & active engine status |
| `POST` | `/api/auth/register` | Create account (returns user + JWT) |
| `POST` | `/api/auth/login` | Authenticate user (returns user + JWT) |
| `GET` | `/api/auth/me` | Current authenticated user profile |
| `POST` | `/api/documents/upload` | Upload PDF (`multipart/form-data` field `file`) |
| `GET` | `/api/documents` | List documents with type/status/search filters |
| `GET` | `/api/documents/:id` | Get document details, metadata & extracted pages |
| `GET` | `/api/documents/:id/chunks` | Paginated chunk list with page provenance |
| `GET` | `/api/documents/:id/file` | Stream original PDF inline |
| `DELETE` | `/api/documents/:id` | Delete document, PDF file, chunks & index entries |
| `POST` | `/api/documents/:id/analyze` | Run Gemini structured intelligence extraction |
| `POST` | `/api/documents/:id/reindex` | Re-run lexical & vector indexing |
| `POST` | `/api/documents/compare` | Compare 2–5 documents (`mode: "extractive" \| "ai"`) |
| `POST` | `/api/search` | Hybrid / keyword / semantic search with RRF ranking |
| `POST` | `/api/chat/ask` | Ask citation-verified RAG question |
| `GET` | `/api/chat/conversations` | List saved research conversations |
| `GET` | `/api/chat/conversations/:id` | Load conversation transcript & citations |
| `DELETE` | `/api/chat/conversations/:id` | Delete conversation thread |
| `GET` | `/api/dashboard/summary` | Real MongoDB-backed analytics & activity summary |

---

## Testing & Retrieval Evaluation

```bash
# Typecheck backend + frontend
npm run typecheck

# Production builds
npm run build

# Run retrieval evaluation benchmark on sample PDFs (Recall@5, MRR, Keyword Coverage)
npm run eval:retrieval

# Run all backend & frontend Vitest suites
npm test
```

Latest verified benchmark output (`npm run eval:retrieval`):
- **Recall@5:** `1.00`
- **Mean Reciprocal Rank (MRR):** `1.00`
- **Average Keyword Coverage:** `1.00`

Latest verified test results:
- **Backend:** 7 test files, 27 tests passed (against local MongoDB 9.0.8)
- **Frontend:** 2 test files, 2 tests passed

---

## Known Limitations

- **Scanned image-only PDFs:** OCR (e.g., Tesseract) is not currently integrated; PDFs without embedded text return a clear `400` validation error.
- **External service verification:** Elasticsearch, Milvus, and the Python FastAPI PDF microservice are implemented and tested via adapters/unit tests, but were not run as live containers on the 8 GB Windows development host (where Docker and Python are not installed).
- **Live Gemini API calls:** Require configuring a personal `GEMINI_API_KEY` in `backend/.env`.

## Future Improvements

- Add OCR pipeline for scanned court judgments.
- Run full live end-to-end tests against Dockerized Elasticsearch and Milvus in CI or a larger dev environment.
- Add streaming SSE responses to the AI Research Assistant.
- Add inline PDF text-box highlighting when clicking a verified citation.
- Expand retrieval evaluation dataset with larger public-domain court judgment corpora.
