# LexiSearch — AI-Powered Legal Research Platform

> **Educational Use Disclaimer:** LexiSearch is an educational AI legal research platform built to demonstrate retrieval-augmented generation (RAG), hybrid search, and citation provenance verification. Outputs do **not** constitute professional legal advice. Always verify citations independently against primary legal authorities.

LexiSearch is a full-stack legal research platform where users upload legal PDFs (judgments, statutes, contracts, regulations, and briefs), extract and chunk text with preserved page-level provenance, run hybrid keyword + semantic search, compare documents, and ask natural-language questions supported by **verifiable, source-grounded quotations**.

---

## Problem Statement

General-purpose LLMs frequently hallucinate case citations, conflate holdings across jurisdictions, or omit exact page references. Legal research requires:
- **Exact keyword precision** for statutory sections, citations, and defined terms (`Article 21`, `SHA-256`, `Section 69B`).
- **Semantic recall** for conceptual questions ("four-part proportionality test", "metadata retention cap").
- **Auditability** so every citation displays its exact supporting excerpt, document title, section heading, and page reference — and clearly distinguishes **quote verification** from factual entailment.

---

## Key Features

- **Authentication & Data Isolation:** Register/login with `bcryptjs` password hashing (12 rounds), signed JWT bearer tokens, protected routes, strict per-user ownership isolation across all queries/deletions, `helmet`, CORS, `express-rate-limit`, Zod validation, and secret-redacting structured logging.
- **Legal Document Ingestion:** PDF upload with Multer size limits and `%PDF-` magic-byte checks, page-preserving text extraction (`pdfjs-dist` locally; optional Python FastAPI + `pypdf` microservice), legal text cleaning (ligatures, soft hyphens, standalone page numbers, repeated running headers/footers), section-aware chunking with overlap, inline PDF viewer, and cascading deletion.
- **Hybrid Search (Reciprocal Rank Fusion):** Combines keyword search (Okapi BM25 / Elasticsearch) and semantic vector search (Gemini embeddings / Milvus) via RRF (`k = 60`), with filters (`documentType`, `jurisdiction`, `documentIds`), XSS-safe highlighted React `<mark>` snippets, and graceful fallback to BM25 when `GEMINI_API_KEY` is unconfigured.
- **AI Research Assistant (RAG + Citation Verification):** Persistent multi-turn conversations, source-document scoping, `<untrusted_document_passage>` prompt-injection isolation, complete supporting excerpts (no arbitrary 500-character truncation), multi-page chunk page-number resolution, `matchMethod` (`exact` / `normalized` / `token-overlap`) badges, explicit `insufficientEvidence` handling, and bounded timeouts with elapsed-time loading UX.
- **Legal Document Intelligence & Comparison:** Deterministic extractive baseline metadata upon upload + fast on-demand Gemini structured analysis (`GEMINI_FAST_MODEL` with low/minimal thinking and bounded timeout). Document comparison explicitly separates **Exact Concept Matches**, **Exact Statutory Citations**, and **Semantically Related Themes (AI-Identified)**.
- **Research Dashboard:** Real MongoDB-aggregated metrics (documents, pages, chunks, searches, AI Q&As, vector coverage, corpus breakdown, recent searches, activity log, and runtime engine status).
- **Responsive Accessible UI:** React 18, Vite 6, TypeScript, Tailwind CSS with responsive sidebar navigation, mobile drawer, high-contrast light and dark modes.

---

## Integration & Verification Status

| Component | Technology | Verification Status |
| --- | --- | --- |
| Backend API | Node.js, Express, TypeScript, Zod, Multer, JWT, bcryptjs | **Manually & automatically verified** (end-to-end smoke tested + Vitest) |
| Database | MongoDB 9.0 (local) / Mongo 8.0 (Docker & CI) via Mongoose | **Verified live** against local MongoDB |
| Google Gemini API | `@google/genai` (`gemini-helium` / `gemini-3.5-flash-lite` + `gemini-embedding-001`) | **Manually smoke tested** with user's configured key; automated tests use deterministic mock provider |
| PDF Extraction (Local) | `pdfjs-dist` (Node.js) | **Verified live** on synthetic legal PDFs |
| Keyword Search (Local) | `LocalBm25KeywordAdapter` (in-process Okapi BM25) | **Verified live** end-to-end |
| Vector Search (Local) | `LocalMongoVectorAdapter` (MongoDB-persisted cosine similarity) | **Verified live** end-to-end |
| Frontend | React 18, Vite 6, TypeScript, Tailwind CSS | **Verified live** + production build + Vitest |
| Elasticsearch | `ElasticsearchKeywordAdapter` (`@elastic/elasticsearch`) | Implemented & unit/mock-tested only — **NOT live-tested** on a running Elasticsearch cluster |
| Milvus | `MilvusVectorAdapter` (`@zilliz/milvus2-sdk-node` HNSW/COSINE) | Implemented & unit/mock-tested only — **NOT live-tested** on a running Milvus cluster |
| Python PDF Microservice | FastAPI + `pypdf` (`services/pdf-processor`) | Implemented/scaffolded only — **NOT live-tested** (Python not installed on dev host) |
| Docker Compose | `docker-compose.yml` & `docker-compose.lightweight.yml` | Configuration authored — **NOT live-tested** (Docker not installed on dev host) |

---

## Architecture Diagram

```mermaid
flowchart LR
    U[User Browser] --> FE["React + Vite + Tailwind\n(frontend/)"]
    FE -->|REST / JWT| API["Express + TypeScript API\n(backend/)"]

    API --> MONGO[("MongoDB\nUsers, Docs, Chunks,\nConversations, Audit")]
    API --> PDF["PDF Extraction\npdfjs-dist (verified) |\nFastAPI + pypdf (Docker)"]
    API --> KW["Keyword Search\nLocal BM25 (verified) |\nElasticsearch (adapter)"]
    API --> VEC["Vector Store\nLocal Mongo Cosine (verified) |\nMilvus HNSW (adapter)"]
    API --> GEM["Google Gemini API\n@google/genai\n(gemini-helium, gemini-3.5-flash-lite,\ngemini-embedding-001)"]
```

### RAG Pipeline & Hybrid Search (RRF)

1. **Upload & Validation:** Multer accepts `.pdf` uploads and checks the `%PDF-` magic-byte signature.
2. **Extraction & Cleaning:** Page-by-page text extraction; normalizes ligatures/hyphens and removes standalone page numbers and repeated running headers/footers.
3. **Section-Aware Chunking:** Splits along legal headings (`SECTION`, `ARTICLE`, `CLAUSE`, `RULE`, `CHAPTER`) with overlap while preserving `pageStart`, `pageEnd`, and `sectionHeading`.
4. **Dual Indexing:** Chunks are indexed for keyword search and, when `GEMINI_API_KEY` is configured, embedded and persisted to the vector store.
5. **Hybrid Retrieval (RRF):** Combines keyword and semantic rankings using **Reciprocal Rank Fusion** ($k = 60$):
   $$\text{RRF}(d) = w_{\text{kw}} \cdot \frac{1}{k + \text{rank}_{\text{kw}}(d)} + w_{\text{vec}} \cdot \frac{1}{k + \text{rank}_{\text{vec}}(d)}$$
6. **Prompt-Safe Generation & Citation Verification:** Retrieved chunks are placed inside `<untrusted_document_passage>` delimiters with boundary-tag neutralization. Every proposed citation is verified against retrieved chunk IDs, document IDs, and quote support (`exact`, `normalized`, or strict `>= 80%` `token-overlap` with `>= 4` tokens). Complete supporting excerpts are preserved without mid-sentence truncation, and verification explicitly notes it validates **quotation provenance**, not full legal entailment.

---

## Local Setup (8 GB RAM Mode)

### Prerequisites
- Node.js `>= 20.0.0` and npm
- MongoDB running locally on `mongodb://127.0.0.1:27017`

### 1. Configure Environment Variables

```bash
cp .env.example backend/.env
cp frontend/.env.example frontend/.env
```

Edit `backend/.env`:
- `JWT_SECRET`: strong random string (32+ characters).
- `GEMINI_API_KEY`: API key from [Google AI Studio](https://aistudio.google.com/app/apikey).
- `GEMINI_MODEL=gemini-3.5-flash-lite` (default generation model for RAG Q&A & comparison; configurable)
- `GEMINI_FAST_MODEL=gemini-3.5-flash-lite` (fast structured document analysis)
- `GEMINI_THINKING_LEVEL=minimal` (model-aware: sent only to models known to support it; automatically downgraded to `low` for Gemini 4 / 3.8 Flash and omitted for `gemini-helium` or unknown models)
- `GEMINI_TIMEOUT_MS=40000` (overall backend deadline shorter than the 60s frontend timeout; returns HTTP `504` on expiry and HTTP `429` on quota exhaustion)
- Keep `SEARCH_BACKEND=local`, `VECTOR_BACKEND=local`, and `PDF_PROCESSOR_MODE=local`.

> Never commit `backend/.env` or any file containing real credentials.

### 2. Install & Run

```bash
npm --prefix backend install
npm --prefix frontend install

# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend UI (http://localhost:5173)
npm run dev:frontend
```

### 3. Synthetic Sample Legal Documents

Three **original, synthetic educational sample PDFs** (not real court rulings or proprietary content) are included in `sample-docs/`:
- `01-apex-court-constitutional-privacy-judgment.pdf`
- `02-model-software-licensing-and-data-agreement.pdf`
- `03-digital-evidence-and-procedure-act-extract.pdf`

Regenerate with `npm --prefix backend run generate:samples`.

---

## Screenshots Guidance (For Portfolio Presentation)

To capture clean screenshots for this README after launching locally:
1. `docs/screenshots/dashboard.png` — Research Dashboard showing real document counts, corpus chart, and engine status (light or dark mode).
2. `docs/screenshots/search.png` — Hybrid Search results with highlighted passages and RRF score badges.
3. `docs/screenshots/assistant.png` — AI Research Assistant showing an expanded **Quote Verified** citation card with complete supporting excerpt and page reference.
4. `docs/screenshots/compare.png` — Compare Docs view showing **Exact Concept Matches**, **Exact Statutory Citations**, and **Semantically Related Themes** in dark mode.

*(No fabricated screenshots are committed to this repository.)*

---

## REST API Overview

All routes except `/api/health*` and `/api/auth/register|login` require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` / `/api/health/ready` | Liveness and readiness + active backend info |
| `POST` | `/api/auth/register` / `/api/auth/login` | Account creation and JWT login |
| `GET` | `/api/auth/me` | Authenticated user profile |
| `POST` | `/api/documents/upload` | Upload & process PDF (`file` field) |
| `GET` | `/api/documents` | List documents with filters |
| `GET` | `/api/documents/:id` | Document detail & extracted pages |
| `GET` | `/api/documents/:id/chunks` | Paginated chunks with page provenance |
| `GET` | `/api/documents/:id/file` | Stream original PDF inline |
| `DELETE` | `/api/documents/:id` | Delete document, PDF, chunks & index entries |
| `POST` | `/api/documents/:id/analyze` | Fast Gemini structured intelligence analysis |
| `POST` | `/api/documents/:id/reindex` | Re-run lexical & vector indexing |
| `POST` | `/api/documents/compare` | Compare 2–5 documents (`extractive` or `ai`) |
| `POST` | `/api/search` | Hybrid / keyword / semantic search |
| `POST` | `/api/chat/ask` | Citation-verified RAG question answering |
| `GET` | `/api/chat/conversations` | List saved conversation threads |
| `GET` | `/api/chat/conversations/:id` | Load conversation transcript |
| `DELETE` | `/api/chat/conversations/:id` | Delete conversation thread |
| `GET` | `/api/dashboard/summary` | Real MongoDB analytics summary |

---

## Testing & Retrieval Evaluation

```bash
npm run typecheck
npm run build
npm run eval:retrieval
npm test
```

Latest verified benchmark (`npm run eval:retrieval` on the 3 synthetic sample PDFs, 4 queries):
- **Recall@5:** `1.00`
- **Mean Reciprocal Rank (MRR):** `1.00`
- **Average Keyword Coverage:** `1.00`

*(Note: This is a small synthetic smoke benchmark. Larger public-domain legal corpora should be added before drawing generalization conclusions.)*

---

## Known Limitations

- **Scanned image-only PDFs:** OCR is not integrated; PDFs without embedded text return `400`.
- **Live external services:** Elasticsearch, Milvus, Docker Compose, and the Python FastAPI PDF service are implemented/configured but **not live-tested** on the 8 GB Windows host.
- **Quote vs. claim verification:** Automated verification proves the cited quotation exists in the retrieved chunk and maps to the cited document/page; it does not mathematically prove semantic entailment of every legal inference drawn by the LLM.
- **Small evaluation corpus:** Retrieval metrics reflect the 3 synthetic sample PDFs.
