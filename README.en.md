# Context · document chat with citations on scanned pages

[Русский](README.md) · [51-second video](docs/context.mp4) · [Gallery](docs/gallery.md) · [Technical case study](docs/portfolio.md) · [Storybook](#verify) · [Sample PDF](eval/demo/results.pdf) · [CI](https://github.com/ereburg/document-assistant/actions/workflows/check.yml)

**Where do I collect my lab results?** The only mention of room 214 is on the scanned second page of a fictional clinic handout. Click the citation in chat to see the sentence highlighted on the original page. On mobile, the source opens in a bottom sheet.

[Context Web](apps/browser/README.md) is a standalone browser prototype. Once cached, it reads PDFs, runs OCR and searches text offline. Run `bun run check:browser` after installing dependencies and Playwright Chromium, WebKit and Firefox. [Acceptance report and edition comparison](eval/browser-acceptance.md) · [Search benchmark](eval/browser-search.md).

**Stack** · TypeScript, React, Next.js App Router, Node.js, PostgreSQL, pgvector, Tesseract and PDF.js. No API keys are required for the local demo.

![The chat answer and its source on page two of the scanned PDF](docs/screenshots/chat-source-light.png)

[Mobile](docs/screenshots/chat-source-mobile.png) · [Dark mode](docs/screenshots/chat-source-dark.png) · [Document library](docs/screenshots/documents-light.png) · [Usage](docs/screenshots/expenses-light.png)

The video uses a placeholder key to display cloud profiles and the daily quota. The PDF upload, OCR, local search and citation run in **Демо** mode without an external model.

**Evidence.** In a local evaluation, hybrid retrieval placed the expected passage in the top three for 90 of 94 answerable questions. It also returned candidates for 11 of 15 questions with no supporting fact. This is why the suite tests retrieval, answer support and abstention separately. [Evaluation data and methodology](eval/results.md)

## Run locally

Use Bun 1.5.0 and Node.js 22.13 or later in the 22.x series. Start in a clean checkout with no database URL or provider credentials configured.

```sh
bun install --frozen-lockfile
bun run dev
```

The interface and example corpus are in Russian.

1. Open [localhost:3000](http://localhost:3000), click **Попробовать демо** (enter demo) then take the tour or select **Без тура** (skip). Choose **Демо** in the provider selector. This mode extracts sentences locally. Each visitor gets a temporary account with private history and access to six shared documents.
2. Select **Где получить результаты анализов?** and click the citation. Verify **214** on page 2. Try the phone number question in a new chat. The documents contain no reception phone number.
3. To reproduce the video, download the [handout](eval/demo/results.pdf) as `Выдача анализов.pdf`. Upload it under **Документы**. Once marked **Готов**, use **Спросить по файлу** in its menu. Ask the same question and check the file name on the citation. The bundled copy has a verified OCR cache. A new upload runs Tesseract again.

Demo accounts expire after 24 hours. Use a regular account for work you want to keep. The default development database is PGlite in `.pglite`.

### Public demo mode

The default is a full installation. Set `DEMO_MODE=true` in `.env.local` or the Compose `.env` and restart the app for guest-only access. Visitors have 24 hours to try uploads, OCR, local search, history and citations. Use sample documents. Existing provider credentials do not enable external services by themselves.

Set individual switches to `true` to allow email login (`DEMO_ALLOW_EMAIL_LOGIN`), email registration including login (`DEMO_ALLOW_REGISTRATION`), configured social providers (`DEMO_ALLOW_OAUTH`), personal keys for regular accounts (`DEMO_ALLOW_PERSONAL_KEYS`) or the shared server key (`DEMO_ALLOW_OPENROUTER`). OAuth can create an account on first login. Public mode always uses local embeddings. Test with `TEST_PUBLIC_DEMO=1 bun run test:e2e --workers=1`.

### Full installation without external keys

Demo access, email registration, uploads, OCR, local search and citations work without external keys. Auto uses local search. Replay the tour from the demo badge or Profile.

| Integration | Server variables | Visible feature |
| --- | --- | --- |
| GitHub | `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` | GitHub sign-in button |
| Google | `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` | Google sign-in button |
| Shared OpenRouter | `OPENROUTER_API_KEY` | Cloud modes, AI in Auto and the question counter |

Set the relevant entries from [.env.example](.env.example) in `.env.local`, configure [OAuth callbacks](DEPLOY.md) and restart `bun run dev`. Both values enable each OAuth button. Sign in to verify the credentials. Cloud modes are hidden without a server key and stay visible when the quota runs out.

A regular account can save a personal key in **Профиль → Ключи API** even without a shared key. Save it before checking the connection. Temporary demo accounts cannot store keys. Keep secrets out of Git and `NEXT_PUBLIC_*`.

### Optional OpenRouter chat

For `bun run dev`, set `OPENROUTER_API_KEY` and `EMBEDDING_PROVIDER=local` in the ignored `.env.local`. Restart the server. With a key, Auto sends chat history and retrieved passages to an external model. Demo with local indexing keeps inference local. Both server and personal OpenRouter keys use [approved free routes](src/server/llm/profiles.ts) with a zero price ceiling. Leave the personal model field blank for `openrouter/free`. Replace any previously saved paid model. Other providers may charge.

Each key shares a database quota across users, retries and remote embeddings. Defaults are `OPENROUTER_RPM_LIMIT=10` per minute and `OPENROUTER_RPD_LIMIT=50` per UTC day. Set either to zero to block inference. These limits apply inside this app only.

Each account gets five answers per UTC day across server-backed profiles. Failed or cancelled requests, missing sources, local demo and personal keys do not use this allowance. Retries count toward key limits. A new temporary account gets its own allowance. Address-based and shared key limits still apply. The authenticated `GET /api/providers` response includes quota status. Provider checks reuse a saved credential server-side.

## How the evidence reaches the viewer

- **Ingestion.** PDF, DOCX and Markdown uploads enter a [PostgreSQL queue](src/server/ingest/queue.ts). A worker claims a job with a renewable lease. Parsing and OCR happen outside the claim transaction. Each Node.js process handles one uploaded document at a time.
- **Retrieval.** The server limits results to ready documents visible to the session owner and selected for the chat. [Reciprocal rank fusion](src/server/rag/rrf.ts) combines Russian full-text and pgvector rankings. A text-only fallback is available when embeddings fail.
- **Citations.** Extracted words retain page coordinates. [PDF.js](src/features/read-pdf/ui/pdf-page.tsx) renders the original and positions the highlight as the page rotates or scales. Chat and document detail share [page and range logic](src/entities/document/model/reader.ts).
- **Interface.** React, shadcn, Base UI and TanStack Query power the chat, searchable history and library. Oxlint enforces module boundaries. Storybook covers keyboard navigation, reduced motion and both themes at mobile and desktop widths.

[Technical case study](docs/portfolio.md) · [Architecture decisions](docs/decisions.md) · [PostgreSQL experiments](eval/postgres.md) · [UI performance](docs/ui-performance.md) (in Russian)

## Operating modes and limits

- For local generation, start Docker and run `bun run local`. This requires llama-server and compatible GGUF weights already on disk. Set `LOCAL_LLAMA_SERVER`, `LOCAL_GGUF` and `LOCAL_MODEL_ALIAS` for custom paths. Open [127.0.0.1:3190](http://127.0.0.1:3190) and select **Qwen · локально**. The command provisions a separate PostgreSQL volume and keeps local files and keys under `data/transfer`.
- Cloud generation sends the question and selected passages to the provider. A remote embedding service receives text during indexing. Check configuration before using confidential files. Token usage and costs can be estimates. Personal keys still have per-minute limits.
- Defaults include 10 MiB per file, 40 PDF pages and a 400,000-character extraction limit for PDF and Markdown. OCR can miss words in low-quality scans. A paraphrase may have no precise match on the page.
- A persistent deployment needs PostgreSQL with vector, durable uploads and a running Node.js worker. [Backup, recovery and rollback](DEPLOY.md)

## Verify

Run from the repository root with the development server stopped. The local HTTPS smoke tests require OpenSSL. On Linux, add `--with-deps` after `install` in the Playwright command.

```sh
bun run format:check
bun run lint
bun run typecheck
bun run test
bun run build
bun run audit:bundle
node node_modules/@playwright/test/cli.js install chromium firefox webkit
bun run check:storybook
bun run eval --check --scan
bun run test:smoke
bun run perf:ui --reporter=list --repeat-each=5
bun run test:e2e --workers=1
```

Bun runs unit and integration tests. Node.js runs the production build and Playwright. The smoke suite tests the standalone build in Chromium, Firefox and WebKit with disposable data. Run the smoke and performance suites sequentially because they share port 3187. The same `bun run check:storybook` command runs on branches and on pushes to `main` without deployment. It builds the static site in `.cache/storybook/`, checks for private files and credential patterns, and tests both themes under a subpath with API and external requests blocked. Use a clean checkout of the verified main commit without local credentials for release preparation. Run `bun run preview:storybook` to inspect the result at [the local static preview](http://127.0.0.1:6106/catalog/).

Open the interactive catalog with `bun run storybook` at [127.0.0.1:6006](http://127.0.0.1:6006).
