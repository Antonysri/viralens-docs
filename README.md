# ViralLens Docs — Private Document Q&A

**Product rule:** *No evidence, no answer.*

ViralLens Docs is a private PDF question-answering application built with **Next.js + Tailwind**, **Express (TypeScript)**, **PostgreSQL + pgvector**, and **Google Gemini** (`@google/genai`) — with zero RAG frameworks. Every claim shown to the user is verified on the server against a verbatim quote and matching numbers from the active version of the user's PDFs.

---

## 1. What It Does & Demo

- **Private multi-user workspace:** Email/password signup and login with `argon2` hashing, SHA-256 hashed `HttpOnly` session cookies, strict `user_id` isolation on every query, and same-origin mutation protection.
- **Page-wise PDF ingestion:** Uploads up to 20 MB / 50 pages per PDF (plus a per-account quota of 15 documents / 50 MB total to protect database storage). Pages are split with `pdf-lib`, transcribed page-by-page to Markdown via Gemini, chunked without crossing page boundaries (preserving and repeating table headers), embedded in 768 dimensions, and published atomically.
- **Grounded Q&A with clickable citations:** Hybrid search (pgvector cosine distance + `tsvector` keyword rank fused with Reciprocal Rank Fusion) retrieves up to 8 chunks from **active versions only**. Every returned claim must pass server-side quote substring and numeric consistency verification (`verify.ts`) or be dropped/refused. Source cards link straight to `/api/documents/:id/file#page=N`.
- **Atomic version replacement & cascade deletion:** Uploading a new version keeps the old version answering until the new one finishes cleanly; on commit, old answers citing that document are flagged `outdated`, and old versions are deleted. Deleting a document removes its file, versions, chunks, citations, and citing answers atomically.

- **Repository:** https://github.com/Antonysri/viralens-docs
- **CI/CD Status:** [![CI/CD Pipeline](https://github.com/Antonysri/viralens-docs/actions/workflows/ci.yml/badge.svg)](https://github.com/Antonysri/viralens-docs/actions/workflows/ci.yml)
- **Live URL:** https://viralens-docs-web.onrender.com
- **API Health Check:** https://viralens-docs.onrender.com/health
- **Demo Video:** https://drive.google.com/drive/folders/1d1AjgL40Z0NMkBtL092xHcaNdsaLwtlS?usp=sharing

---

## 2. Run With One Command

1. Copy the example environment file and add your Gemini API key:
   ```bash
   cp .env.example .env
   # Edit .env and set GEMINI_API_KEY=...
   ```
2. Start PostgreSQL (`pgvector`), the Express API + background worker, and the Next.js frontend:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000`.

> **Privacy note:** Document pages are sent to the configured Gemini API key. Use a paid-tier Gemini API key for confidential documents; Gemini's free tier may use submitted content to improve Google products.

---

## 3. How It Works (Architecture)

```mermaid
flowchart LR
  B[Browser] --> W[Next.js + Tailwind]
  W -->|/api rewrite| A[Express API]
  A --> DB[(Postgres + pgvector)]
  A --> G[Gemini API]
  K[Worker loop inside API] --> DB
  K --> G
```

1. **Upload:** `POST /documents` validates `%PDF-` header, size (<= 20 MB), page count (<= 50), and per-user quota (15 docs / 50 MB), stores the PDF bytes in `versions` (`status='queued'`), and returns immediately.
2. **Ingestion Worker:** Polls `versions` using `FOR UPDATE SKIP LOCKED` (with 10-minute stale lock recovery and up to 3 attempts), splits pages via `pdf-lib`, transcribes 2 pages concurrently to Markdown, chunks per page (~1,500 chars, preserving tables and carrying over headers across pages), computes 768-dim embeddings, and publishes chunks + switches `active_version_id` in one transaction.
3. **Question Pipeline:** Saves the user question, optionally rewrites follow-ups using non-outdated chat history, runs hybrid vector + keyword RRF search scoped by `user_id` and `active_version_id`, asks Gemini for structured JSON claims + quotes, verifies every claim in `verify.ts`, locks cited document rows `FOR SHARE` to confirm active versions didn't change mid-flight, and saves the answer and citations atomically.

---

## 4. Decisions & Trade-Offs

| Decision | Why | Trade-off |
|---|---|---|
| **Postgres for everything (including PDF `bytea`)** | Single transactional boundary for auth, metadata, vectors, and instant cascade delete | Does not scale to multi-GB object libraries; mitigated with 20 MB/PDF and 50 MB/user limits |
| **Next.js `/api` rewrite** | Same-origin `HttpOnly` cookies without CORS complexity | Extra hop through the Next.js server; `API_URL` must be set at Next.js build time |
| **Postgres as job queue (`FOR UPDATE SKIP LOCKED`)** | Zero extra infrastructure (no Redis) and atomic delete cancellation | Lower throughput than a dedicated queue |
| **Exact pgvector search (no ANN index)** | 100% recall when filtered by `user_id` and `active_version_id` | Slower once a single user holds tens of thousands of chunks |
| **Strict quote + number verifier (`verify.ts`)** | Eliminates fabricated quotes and ungrounded numbers | Rejects valid calculated/synthesized answers (e.g., sums or cross-sentence dates); does not prove semantic entailment |
| **Keep old version active while vN+1 processes** | Zero search downtime during replacement, and failed vN+1 never breaks vN | Users briefly see vN answers (labeled *"New version processing; answers use the old one"*) until vN+1 finishes |

---

## 5. Not Built (Out of Scope) & Why

- **OAuth, password reset, email verification, teams, billing:** Excluded to stay focused on core document privacy, grounding, and lifecycle guarantees.
- **Streaming responses:** Verification happens server-side on complete JSON claims before any text is persisted or shown; streaming partial unverified tokens would violate *"No evidence, no answer."*
- **DOCX, images, OCR fallback:** Only text/visual PDFs processed via Gemini page extraction are supported.

---

## 6. Biggest Risks

1. **Extraction errors in complex tables:** Merged cells or dense multi-column layouts can still be misread during Markdown transcription.
2. **Real quote, wrong interpretation:** `verify.ts` proves the quote exists verbatim and contains the claim's numbers, not that the claim logically follows from the quote.
3. **Prompt injection can still distort answers:** Sources are isolated in `<SOURCE>` tags and rendered links/images are stripped on both server and client, but adversarial text could still influence claim phrasing.
4. **Weak at "summarize everything" and arithmetic:** Top-8 chunk retrieval and strict verbatim number matching are optimized for pinpoint factual lookup, not whole-document summaries or derived calculations.
5. **Third-party AI data handling:** Extracted page contents and questions are sent to Google's Gemini API.
6. **Database backups & AI retention:** Deleting a document immediately removes all live database rows (`documents`, `versions`, `chunks`, `citations`, and citing `messages`), but point-in-time database backups and provider-side logs/retention are outside `DELETE`.

---

## 7. Evaluation & Test Results

### Security, Isolation & Grounding Suite (`api/tests/`)

16/16 automated tests pass via `vitest` (`verify.test.ts`, `chunk.test.ts`, `t1_to_t10.test.ts`) against real PostgreSQL 16 + pgvector:

- **T1:** User B receives `404` when opening, replacing, or deleting User A's document.
- **T2:** User B receives refusal (`I couldn't find this in your documents.`) when asking about User A's content.
- **T3:** Unanswerable question returns refusal.
- **T4:** Fabricated quotes and mismatched numbers from model output are stripped/refused.
- **T5:** Multi-page table query retrieves carried-over header and cites exact page 2 value.
- **T6:** Atomic replacement switches `active_version_id` to v2, flags prior answers `outdated`, and removes v1 chunks.
- **T7:** Broken v3 fails cleanly while v2 stays active and continues answering.
- **T8:** Prompt injection inside PDF attempting to emit links/images is neutralized on both backend and `SafeMarkdown`.
- **T9:** Deleting a document removes citing answers and subsequent queries refuse.
- **T10:** Deleting a document while the worker is mid-extraction leaves zero orphaned rows in `documents`, `versions`, or `chunks`.

### 15-Question Live Gemini Evaluation (`api/eval/run_eval.ts`)

Tested against 3 freshly generated 2-page PDFs (`q3_financials.pdf`, `employee_handbook.pdf`, `cloud_sla.pdf`) using `gemini-3.5-flash-lite` and `gemini-embedding-2` (768-dim):

| Metric | Count | Notes |
|---|---|---|
| Total questions | 15 | 14 answerable (including page-2 continuation tables) + 1 unanswerable |
| **Correct** | **13** | 12 answerable questions with verified page citations + 1 expected refusal (Q15) |
| **Refused** | **3** | 1 expected refusal (Q15) + 2 conservative verifier refusals (Q2, Q4) |
| **Wrong / Hallucinated** | **0** | Zero unsupported numbers or fabricated claims shown |

---

## 8. With More Time

- Cross-encoder reranking after RRF fusion.
- PostgreSQL Row-Level Security (RLS) policies in addition to application `WHERE user_id = $n` filters.
- Pre-signed object storage (S3 / R2) for PDF bytes so Postgres stays lean.
- Automated OCR / numeric checksum validation comparing raw PDF text tokens against Gemini Markdown transcription.

---

## Deployment Notes (Neon + Render / Railway)

- **Local:** Keep `DATABASE_URL=postgres://app:app@db:5432/app` in `.env` and run `docker compose up --build`.
- **Cloud (Neon + Render CI/CD):** Create a Neon project with `pgvector`, set `DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require` on the API service (`schema.sql` runs automatically on startup), set `APP_ORIGIN` to the public frontend URL, and pass `API_URL` at `web` build time so Next.js rewrites `/api/*` to the backend service. Pushing to `main` runs `.github/workflows/ci.yml` (`tsc`, Vitest T1–T10 suite against `pgvector`, `next lint`, and `next build`) and triggers Render deploys via `RENDER_API_DEPLOY_HOOK` and `RENDER_WEB_DEPLOY_HOOK`.
