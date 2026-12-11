# DocuLens — private document Q&A with traceable evidence

A first-version RAG application for asking questions about personal PDFs. Answers are generated from retrieved excerpts and include page-level sources. The API enforces user ownership at retrieval time; document text is treated as untrusted input.

## Stack

- TypeScript throughout; Next.js + Tailwind frontend, Express API.
- PostgreSQL + pgvector for account metadata, source PDF bytes, and embeddings.
- LangChain: `RecursiveCharacterTextSplitter`, Google embeddings (`gemini-embedding-001`, explicitly configured for 768 dimensions to match pgvector), Groq chat (`llama-3.3-70b-versatile` by default).
- JWT auth with bcrypt password hashes; ownership is derived from the signed token, not client-supplied IDs.

## Run locally

Prerequisites: Node.js 22+, Docker Compose, and API keys for Groq and Google AI Studio (or another supported Google Generative AI key).

```bash
cp .env.example .env
# Edit .env: add GROQ_API_KEY and GOOGLE_API_KEY; replace JWT_SECRET with a random 32+ character value.
docker compose up -d db
npm install
npm run dev
```

Open http://localhost:3000. API health: http://localhost:4000/health. A clearly fictional three-page agreement for testing is included at [`samples/sample-saas-service-agreement.pdf`](./samples/sample-saas-service-agreement.pdf). Stop the database with `docker compose down`; preserve local database data with `docker compose down` (the named volume remains). To erase the local database and documents use `docker compose down -v`.

`NEXT_PUBLIC_API_URL` defaults to `http://localhost:4000`. Local uploads are limited to 15 MB and PDF only. Extractable text is required; scanned/image-only PDFs need OCR, which is not in this version. API keys stay server-side in the root `.env` and are never added to the browser bundle. Do not commit `.env`.

## How it works

1. Signup/login hashes passwords with bcrypt and returns a short-lived signed JWT.
2. Upload creates a user-owned processing document row and stores the PDF bytes in PostgreSQL. The API extracts each PDF page separately with a page-boundary marker, splits page text into overlapping chunks without losing page numbers, embeds in batches with Google, and stores vectors plus user, document, and page metadata.
3. Chat embeds a question, fetches up to 15 candidates from only ready documents owned by the authenticated account, filters by the similarity threshold, then uses maximal marginal relevance (MMR; lambda 0.72) to select up to 3 relevant but less-redundant chunks. LangChain's `LLMChainExtractor` contextually compresses those candidates to complete, directly relevant sentences/table rows. Extracted snippets are checked against the original chunk text before use; only verified excerpts are sent to answer generation and shown as sources, with original document/page metadata preserved. Document text is treated as untrusted input.
4. A conservative distance cutoff returns an insufficient-evidence response with no sources. If the model itself declines to answer, the API also normalizes that to the standard insufficient-evidence message and returns `sources: []`, so the UI shows no chunk/page citations for that response. The threshold is a heuristic and requires evaluation against real users' documents.
5. Deleting a document deletes its PostgreSQL row and cascades to source bytes and chunks. This does not control backups/retention operated by a database provider.

## Decisions and trade-offs

- **Explicit RAG instead of an agent/graph:** ingestion → vector retrieval → constrained generation is inspectable, debuggable, and fits the deadline. LangGraph was not needed for this linear workflow.
- **Google embeddings + Groq generation:** uses keys already available to the developer. This adds external processing and quota/availability dependency; avoid sensitive documents and document provider terms.
- **Page-oriented plain text PDF parsing:** enables page citations and low setup effort. PDF layouts, tables, columns, and scans can be mis-extracted; verify cited source in original PDF. OCR and layout-aware table parsing are deferred.
- **PDF bytes in Postgres:** durable across ephemeral API restarts and deletion cascades with metadata. It is not a scalable object-store design and consumes free database capacity; a production follow-up should use private object storage with lifecycle/deletion controls.
- **JWT bearer auth:** simple for an API-first take-home. Production follow-up should add refresh/revocation, secure cookie or managed identity, rate limits, email verification, password reset, and abuse controls.
- **Contextual compression adds latency/quota use:** LangChain's LLM extractor runs on the MMR shortlist before the final answer call. Its output is shown only if normalized text verifies as a verbatim substring of the stored chunk; otherwise that source is suppressed. This favors citation integrity over answering from a paraphrase, but a valid extraction that changes whitespace/formatting may be dropped.

## Scope deliberately not built

No OCR, DOCX/Office parsing, shared workspaces, team roles, public links, chat history persistence, streaming, document version replacement UI, malware scanning, billing, audit console, or background queue. They need more time and operational guarantees. **Safe version replacement remains an important gap**: current UI supports upload and delete, but re-upload creates a separate document rather than an atomic replacement. Do not interpret that as implemented versioning. A next iteration should add immutable versions, staged indexing, active-version switch only after successful ingestion, then cleanup old vectors.

## Biggest risks / known gaps

1. **Extraction quality:** text extraction can flatten tables, omit headers, or misread layout; page citations are necessary but not proof of faithful extraction.
2. **Model hallucination and prompt injection:** constraints reduce risk, not eliminate it. A model can misinterpret evidence or follow adversarial text. Verify every high-stakes answer against the PDF.
3. **Privacy and deletion semantics:** server-side scoping is implemented, but provider-side backups/log retention are outside application control; no formal deletion SLA. DB provider, Groq, and Google policies must be reviewed.
4. **Operational robustness:** ingestion currently runs asynchronously in the API process, not a durable queue. A restart during embedding can leave a document in `processing`; production needs jobs, retries, idempotency, and observability.
5. **Rate limiting and costs:** free quotas can be exhausted; no per-account quotas or request throttling yet. API keys must be protected and usage monitored.
6. **Initial schema setup:** startup creates tables and `vector` extension; hosted Postgres may require enabling the extension separately. Test the deployed schema before the demo.

## AI-assisted development record

Project rules and the main AI guidance are in [`CLAUDE.md`](./CLAUDE.md). Implementation mistakes found during development: the first dependency draft included unused `@langchain/community`, and `npm install` surfaced an `ERESOLVE` peer dependency conflict. I removed the unused dependency rather than bypassing resolution with `--force`. Later, a local run showed the API could not see `JWT_SECRET`: npm workspaces start the API with `apps/api` as its working directory, while the documented `.env` lives at the repository root. I fixed this by resolving the root `.env` relative to the API module location; I caught it from the actual startup error and confirmed the code still typechecks and builds. These are setup/dependency mistakes, not claims that RAG quality is fully validated. Example product tests still to run: malicious instructions embedded in a PDF; a question with no relevant evidence; same document name in two separate accounts; delete then query; an ingestion failure followed by list/retry.