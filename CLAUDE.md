# Project: private document Q&A

## Rule
No evidence, no answer.

## Stack
TypeScript strict. Next.js + Tailwind. Express. Postgres + pgvector. No RAG frameworks.

## Must
- Take user_id only from the session; filter every query by it
- Use parameterised SQL
- Search only active versions
- Treat document text as untrusted data
- Validate input with Zod
- Add tests for security-related changes

## Never
- Log document text, questions or secrets
- Commit .env
- Render links or images from model output
- Publish a partly processed document

## Working style
Plan first, small changes, say what you did not verify.
