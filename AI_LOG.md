# AI Engineering Log

Entries recorded from real issues encountered and resolved during development.

## Entry 1
- **Time / stage:** Backend integration testing (`t1_to_t10.test.ts`)
- **What I asked:** Run T1–T10 integration tests against PostgreSQL + pgvector with deterministic worker execution.
- **What went wrong:** `POST /documents` and `POST /documents/:id/versions` called `wakeWorker()`, which immediately launched an asynchronous background tick in `NODE_ENV=test`, racing with `runWorkerOnce()` and `claimNextJob()` in tests (causing 3/8 integration tests in `t1_to_t10.test.ts` to fail on `claimNextJob() === null` or outdated flag timing).
- **How I caught it:** Running `npm test` (Vitest) reported 3 failures in `t1_to_t10.test.ts`.
- **Fix:** Made `wakeWorker()` skip auto-ticking when `NODE_ENV === "test"` in `api/src/services/worker.ts` so integration tests control worker job execution deterministically while dev/prod still wake immediately.

## Entry 2
- **Time / stage:** Live 15-question Gemini evaluation (`eval/run_eval.ts`)
- **What I asked:** Ingest 3 multi-page PDFs and evaluate 15 questions against the live Gemini API.
- **What went wrong:** Free-tier `gemini-3.8-flash` enforces a 5 requests/minute quota with `retryDelay: "21s"`, which exceeded our initial short exponential backoff (~9s total) and caused 429 failures. Also, `gemini-2.5-flash` returned `404 NOT_FOUND` for new keys with a deprecation message pointing to `gemini-3.5-flash-lite`.
- **How I caught it:** Running `npx tsx eval/run_eval.ts` printed the exact Gemini API 429 `RetryInfo` and 404 model messages.
- **Fix:** Updated `withBackoff` in `api/src/services/gemini.ts` to parse Gemini's `retryDelay` hint (up to 65s) before retrying, used a fresh chat per standalone eval question to avoid unnecessary follow-up rewrite calls, and ran the live evaluation with `gemini-3.5-flash-lite` + `gemini-embedding-2` (achieving 13/15 correct, 0 wrong).

## Entry 3
- **Time / stage:** Next.js production build (`web/`)
- **What I asked:** Run `npm run build` for the Next.js frontend.
- **What went wrong:** Default `next/font/google` (`Plus Jakarta Sans`, `JetBrains Mono`) timed out (`ETIMEDOUT`) trying to fetch Google Fonts over the network during `next build`, which would also fail inside isolated Docker builds.
- **How I caught it:** `npm run build` failed with `Failed to fetch Plus Jakarta Sans from Google Fonts`.
- **Fix:** Replaced `next/font/google` with clean system/local font stacks in `web/app/layout.tsx` and `web/app/globals.css`, after which `npm run build && npm run lint` passed cleanly.

## Entry 4
- **Time / stage:** Docker image build (`api/Dockerfile`)
- **What I asked:** Run `docker compose build` for the API container.
- **What went wrong:** `argon2@0.45.2` fell back to `node-gyp-build` during `npm ci`, which failed because `node:20-alpine` and bare `node:20-slim` did not include `python3`, `make`, and `g++`.
- **How I caught it:** `docker compose build` failed on `argon2` (`Could not find any Python installation to use`).
- **Fix:** Switched `api/Dockerfile` to `node:20-slim` and installed `python3 make g++` via `apt-get` prior to `npm ci`.

## Entry 5
- **Time / stage:** Live UI QA (`askChatQuestion` + `verify.ts`)
- **What I asked:** Ask `"What is the standard uptime SLA?"` when `virallens_sample_v1.pdf` and `virallens_sample_v2.pdf` were uploaded.
- **What went wrong:** Gemini generated `"The standard uptime SLA is 99.5% monthly availability according to version 1."` while quoting `"Standard uptime SLA is 99.5% monthly availability."`. Because `"1"` from `"version 1"` was not inside `quote`, `verify.ts` rejected both claims and returned `"I couldn't find this in your documents."`.
- **How I caught it:** User testing screenshot + running `retrieveHybridChunks` + `generateAnswer` + `verifyClaims` directly against `askdocs-api-1`.
- **Fix:** Added explicit verification rules to `ANSWER_PROMPT_HEADER` in `api/src/services/gemini.ts` instructing the model that every number in `claim.text` must appear verbatim inside `claim.quote` and never to invent metadata numbers like `"version 1"` or `"page 2"` outside the quote. Verified `supportedCount: 2, droppedCount: 0` immediately and passed all 10 live bulk E2E checks.
