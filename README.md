# LexiSearch — AI-Powered Legal Research Platform

> **Educational Use Disclaimer:** LexiSearch is an educational AI legal research platform built to demonstrate retrieval-augmented generation (RAG), hybrid search, and citation provenance verification. Outputs do **not** constitute professional legal advice. Always verify citations independently against primary legal authorities.

LexiSearch is a full-stack legal research platform where users upload legal PDFs (judgments, statutes, contracts, regulations, and briefs), extract and chunk text with preserved page-level provenance, run hybrid keyword + semantic search, compare documents, and ask natural-language questions supported by **verifiable, source-grounded quotations**.

---

## Application Screenshots

### Research Dashboard
Live corpus overview with document/chunk counts, processing readiness, document-type breakdown, recent search history, activity log, and active Gemini/engine configuration.

![LexiSearch Research Dashboard](Screenshots/dashboard.jpg)

### AI Legal Research Assistant (Citation-Verified RAG)
Source-scoped legal Q&A with expandable **Quote Verified** citations showing the exact section heading, page number, `match: exact` provenance badge, complete supporting chunk toggle, model latency (`gemini-3.5-flash-lite · 6.1s`), and explicit quote-only verification notice.

![LexiSearch AI Legal Research Assistant](Screenshots/rag-assistant.jpg)

### Hybrid Legal Search (RRF)
Combines lexical BM25 keyword relevance and semantic vector similarity via Reciprocal Rank Fusion (`local-bm25 + local-mongo-vector`), displaying highlighted passages, page references, document-type/jurisdiction filters, and fused relevance scores.

![LexiSearch Hybrid Legal Search](Screenshots/hybrid-search.jpg)

---

## Problem Statement

General-purpose LLMs frequently hallucinate case citations, conflate holdings across jurisdictions, or omit exact page references. Legal research requires:
- **Exact keyword precision** for statutory sections, citations, and defined terms (`Article 21`, `SHA-256`, `Section 69B`).
- **Semantic recall** for conceptual questions ("privacy safeguards against government surveillance", "four-part proportionality test").
- **Auditability** so every citation displays its complete supporting excerpt, document title, section heading, and page reference — and clearly distinguishes **quote verification** from factual entailment.

---

## Key Features

- **Authentication & Data Ownership:** Register/login with `bcryptjs` password hashing (12 rounds), signed JWT bearer tokens, protected routes, ownership filtering across queries/deletions, `helmet`, CORS, `express-rate-limit`, Zod validation, and secret-redacting structured logging.
- **Legal Document Ingestion:** PDF upload with Multer size limits and `%PDF-` magic-byte checks, page-preserving text extraction (`pdfjs-dist` locally; optional Python FastAPI + `pypdf` microservice), legal text cleaning (ligatures, soft hyphens, standalone page numbers, repeated running headers/footers), section-aware chunking with overlap, inline PDF viewer, and cascading deletion.
- **Hybrid Search (Reciprocal Rank Fusion):** Combines keyword search (Okapi BM25 / Elasticsearch) and semantic vector search (Gemini embeddings / Milvus) via RRF (`k = 60`), with filters (`documentType`, `jurisdiction`, `documentIds`), XSS-safe highlighted React `<mark>` snippets, and graceful fallback to BM25 when `GEMINI_API_KEY` is unconfigured.
- **AI Research Assistant (RAG + Citation Verification):** Persistent multi-turn conversations, source-document scoping, `<untrusted_document_passage>` prompt-injection isolation, complete supporting excerpts (no arbitrary 500-character truncation), multi-page chunk page-number resolution, `matchMethod` (`exact` / `normalized` / `token-overlap`) badges, explicit `insufficientEvidence` handling, and bounded overall request deadlines shorter than the frontend timeout.
- **Legal Document Intelligence & Comparison:** Deterministic extractive baseline metadata upon upload + fast on-demand Gemini structured analysis (`gemini-3.5-flash-lite` with model-aware thinking settings and bounded timeouts). Document comparison explicitly separates **Exact Concept Matches**, **Exact Statutory Citations**, and **Semantically Related Themes (AI-Identified)**.
- **Responsive Accessible UI:** React 18, Vite 6, TypeScript, Tailwind CSS with responsive sidebar navigation, mobile drawer, high-contrast light and dark modes.

---

## Measured Gemini Latency Improvements (Manual Smoke Verification)

During live manual verification on the synthetic legal PDF corpus (`268`-word PDF and multi-page sample documents), switching to `gemini-3.5-flash-lite`, making `thinking_level` model-aware (omitting it on `gemini-helium`), enforcing an overall request deadline (`40s` backend < `60s` frontend), and mapping quota errors to HTTP `429` delivered substantial end-to-end improvements:

| Workflow | Before Optimization | After Optimization |
| --- | --- | --- |
| Gemini Document Analysis | `190.5 s` (190,546 ms) | **`16.2 s`** |
| RAG Chat (with verified quote) | `~91 s` (retried on `thinking_level`, hit `429`) | **`~3–6 s`** *(3–4s in smoke test; 6.1s shown in screenshot)* |
| Gemini Document Comparison | Slow / unoptimized default thinking | **`2.9 s`** |

---

## Technology Stack & Verification Status

| Component | Technology | Verification Status |
| --- | --- | --- |
| Backend API | Node.js, Express, TypeScript, Zod, Multer, JWT, bcryptjs | **Manually & automatically verified** |
| Database | MongoDB 9.0 (local) / Mongo 8.0 (Docker & CI) via Mongoose | **Verified live** against local MongoDB |
| Google Gemini API | `@google/genai` (`gemini-3.5-flash-lite` default, configurable `GEMINI_MODEL`, `gemini-embedding-001`) | **Manually verified live**; automated tests use mocked providers |
| PDF Extraction (Local) | `pdfjs-dist` (Node.js) | **Verified live** on synthetic legal PDFs |
| Keyword Search (Local) | `LocalBm25KeywordAdapter` (in-process Okapi BM25) | **Verified live** end-to-end |
| Vector Search (Local) | `LocalMongoVectorAdapter` (MongoDB-persisted cosine similarity) | **Verified live** end-to-end |
| Frontend | React 18, Vite 6, TypeScript, Tailwind CSS | **Verified live** + production build + Vitest |
| CI Pipeline | GitHub Actions (`.github/workflows/ci.yml`) | **Verified green** on PR #6 |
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
    API --> PDF["PDF Extraction\npdfjs-dist (verified) |\nFastAPI + pypdf (untested)"]
    API --> KW["Keyword Search\nLocal BM25 (verified) |\nElasticsearch (adapter)"]
    API --> VEC["Vector Store\nLocal Mongo Cosine (verified) |\nMilvus HNSW (adapter)"]
    API --> GEM["Google Gemini API\n@google/genai\n(gemini-3.5-flash-lite +\ngemini-embedding-001)"]
```

### RAG Pipeline & Hybrid Search (RRF)

1. **Upload & Validation:** Multer accepts `.pdf` uploads and verifies the `%PDF-` magic-byte signature.
2. **Extraction & Cleaning:** Page-by-page text extraction; normalizes ligatures/hyphens and removes standalone page numbers and repeated running headers/footers.
3. **Section-Aware Chunking:** Splits along legal headings (`SECTION`, `ARTICLE`, `CLAUSE`, `RULE`, `CHAPTER`) with overlap while preserving `pageStart`, `pageEnd`, and `sectionHeading`.
4. **Dual Indexing:** Chunks are indexed for keyword search and, when `GEMINI_API_KEY` is configured, embedded and persisted to the vector store.
5. **Hybrid Retrieval (RRF):** Combines keyword and semantic rankings using **Reciprocal Rank Fusion** ($k = 60$):
   $$\text{RRF}(d) = w_{\text{kw}} \cdot \frac{1}{k + \text{rank}_{\text{kw}}(d)} + w_{\text{vec}} \cdot \frac{1}{k + \text{rank}_{\text{vec}}(d)}$$
6. **Prompt-Safe Generation & Citation Verification:** Retrieved chunks are placed inside `<untrusted_document_passage>` delimiters with boundary-tag neutralization. Every proposed citation is checked against retrieved chunk IDs, document IDs, and quote support (`exact`, `normalized`, or strict `>= 80%` `token-overlap` with `>= 4` tokens). Complete supporting excerpts are preserved without mid-sentence truncation, and verification explicitly notes it checks **quotation provenance**, not full legal entailment.

---

## Automated Tests & Evaluation

```bash
npm run typecheck
npm run build
npm run eval:retrieval
npm test
```

Latest verified test results (CI & local):
- **Backend:** 8 test files, **36 tests passed** (includes production-readiness regression tests for model defaults, model-aware `thinking_level`, overall request deadline enforcement, HTTP `429` quota mapping, complete citation excerpts, and exact concept comparison)
- **Frontend:** 2 test files, **2 tests passed** (`tsc --noEmit` + `vite build`: `274.39 kB` JS, `27.42 kB` CSS)
- **Retrieval Evaluation** (`npm run eval:retrieval` on the 3 synthetic sample PDFs, 4 queries):
  - **Recall@5:** `1.00`
  - **Mean Reciprocal Rank (MRR):** `1.00`
  - **Average Keyword Coverage:** `1.00`

*(Note: Evaluation runs on a small synthetic 3-document smoke benchmark; larger public-domain legal corpora are needed for statistically meaningful generalization claims.)*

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
- `GEMINI_THINKING_LEVEL=minimal` (model-aware: sent only to models known to support it; downgraded to `low` for Gemini 4 / 3.8 Flash; omitted for `gemini-helium` or unknown models)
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

## REST API Overview

All routes except `/api/health*` and `/api/auth/register|login` require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` / `/api/health/ready` | Liveness, readiness & active backend info |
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

## Known Limitations & Honest Disclosures

- **Untested external integrations:** Elasticsearch, Milvus, Docker Compose, and the Python FastAPI PDF service are implemented/configured and unit/mock-tested where applicable, but **have not been live-tested** on the 8 GB Windows development host (where Docker and Python are not installed).
- **Synthetic evaluation data:** All sample PDFs and retrieval evaluation queries (`Recall@5 = 1.00`, `MRR = 1.00`) use a small 3-document synthetic corpus created strictly for educational demonstration.
- **Quote-only citation verification:** Automated verification checks that the cited quotation exists in the retrieved chunk and maps to the cited document/page (`verificationScope: "quote-only"`). It does **not** prove full legal or factual entailment of every inference in the generated answer.
- **Potential account-isolation issue pending investigation:** While automated backend tests verify per-user ownership isolation on document list/view/delete endpoints, a potential cross-account edge-case issue has been flagged for further investigation and dedicated audit across all research/search/conversation endpoints prior to any multi-tenant production deployment.
- **Scanned image-only PDFs:** OCR is not integrated; PDFs without embedded text return `400`.
