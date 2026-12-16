# 02 — Technical Architecture

## 1. System diagram

```text
 Browser (Next.js, React, Tailwind, shadcn/ui)
    │  Supabase Auth cookie session           ▲ Supabase Realtime (job events)
    ▼                                         │
 ┌──────────────── Web app (Next.js) ─────────┴─────┐
 │ Route handlers /api/*  · Server Actions          │   no AI keys, no WP secrets in the browser
 │ Zod validation · authz on every call · RLS       │
 └───────┬───────────────────────┬──────────────────┘
         │ SQL (user JWT, RLS)   │ enqueue (Phase 3)
         ▼                       ▼
 ┌───────────────┐        ┌─────────────┐
 │ Supabase      │        │ Redis       │  BullMQ queues: agent, file, qa
 │  Postgres+RLS │◀──────▶│ (Phase 3)   │
 │  Auth         │        └──────┬──────┘
 │  Storage      │               ▼
 └───────▲───────┘   ┌────────────────────────────────┐
         │           │ Workers (separate container)   │
         │ service   │  agent-worker  : OpenRouter ──▶ restricted tool registry
         └───────────│  file-worker   : .fig / PDF / image → normalised design JSON
                     │  qa-worker     : Playwright screenshots + measured diff
                     └──────────────┬─────────────────┘
                                    │ HTTPS, signed requests
                                    ▼
                  WordPress site: **Design to Elementor Bridge** plugin (REST) → Elementor
```

Principle: **the web app never calls a model or WordPress directly.** It writes intent to Postgres and
enqueues jobs; workers do the work, write events, and the UI reads events (real execution, no simulated
progress).

## 2. Repository layout

```text
app/                    Next.js app (Phase 1+)
  src/app/(auth)/…      login, signup
  src/app/(dashboard)/… the ten navigation sections
  src/lib/supabase/     browser/server clients, middleware helper
  src/lib/validation/   Zod schemas shared by API and forms
  src/components/ui/    shadcn/ui
supabase/migrations/    SQL (source of truth for schema + RLS)
skills/original/        untouched .skill packages; extracted, versioned copies live in Storage/DB (Phase 3)
workers/                (Phase 3+) agent, file, qa workers
wp-plugin/design-to-elementor-bridge/   (Phase 5)
docs/                   these documents
```

## 3. Data flow for one conversion

1. User creates project, uploads design → Storage (`project-files`, path `{user_id}/{project_id}/…`).
2. Stage runs: **Design Data → Design Review → Gate 1 → Global Setup → Page Build → Animation → QA → Triage → Gate 2 → Resolution**.
3. Each stage = one `agent_runs` row, one queue job, N `agent_logs`, checkpoints in `agent_checkpoints`.
4. Stage outputs are stored as structured rows **and** rendered into the skill's markdown stage files
   (`01-figma-review.md` …), because agents consume them as context and users read them.
5. WordPress writes only through the Bridge, only after dry-run + backup (§6).

## 4. Agent execution architecture

- **One agent = one system prompt** assembled from: the agent's own file, `reference/elementor-first-standards.md`
  (every agent reads it first, per the skill), and only the reference files that agent names. Agents are never merged.
- **Orchestrator** is deterministic code, not a model: it encodes SKILL.md §4 (order, prerequisites, gates) as a
  state machine. The model never decides to skip a stage or a gate.
- **Run loop** (worker): load checkpoint → build context → call OpenRouter (agent's model, fallback on
  error/timeout) → if tool calls: execute against the **tool registry** → append result → repeat until the agent
  returns its output → validate output with a Zod schema → persist → emit event → hand off.
- **Tool registry** (allow-list, per agent): e.g. `design.query`, `wp.inspect` (read), `wp.dryRun`,
  `wp.apply` (write, needs approval record), `qa.screenshot`, `qa.measure`. No shell, no filesystem, no raw HTTP.
  Scripts from the skill are never auto-run; only admin-approved, registered tools exist.
- **Checkpoints** after every tool call and stage boundary → pause/resume/cancel/retry work from persisted state.
- **Sequential by default.** Parallelism only across independent read-only work (e.g. per-page design extraction).
- **Untrusted input:** design text, PDF text and model output are data. They are wrapped as quoted data in
  prompts, can never add tools or permissions, and model JSON is schema-validated, then semantically checked
  (e.g. Elementor control keys verified against the site's `get_widgets_config`).

## 5. Normalised design JSON (`design-data/v1`)

All inputs (Figma API, `.fig`, PDF, images) converge on one Zod-defined schema:
`meta`, `source`, `pages[]`, `sections[]`, `components[]`, `text[]` (with style runs), `typography`, `colors`
(with `verified` flag from the colour check), `spacing`, `geometry`, `responsive`, `assets[]`, `interactions[]`,
`animations[]`, `uncertainties[]`, `sourceRefs[]`. Every generated Elementor element carries a `sourceRef`
back to its design node/section. Unknown values are `null` + an `uncertainties` entry — never guessed.

## 6. WordPress Bridge plugin architecture (Phase 5)

- REST namespace `d2e/v1`. Auth: WordPress **Application Password** over HTTPS **plus** HMAC request signature
  with a per-connection secret and timestamp (replay window). Capability checks (`manage_options` or a custom
  `d2e_manage` capability); `permission_callback` on every route; JSON-schema `args` validation + sanitise;
  no `eval`, no arbitrary file writes; uploads limited to an image/video allow-list with size caps.
- Endpoints: `GET /status` (WP, PHP, Elementor, Pro, theme, versions) · `GET /globals` · `GET /widgets-config`
  (real control schemas) · `GET /documents` · `POST /documents/validate` · `POST /documents` (create/update, `dry_run`)
  · `POST /templates` · `POST /theme-builder` · `PUT /kit` · `POST /media` (hash-dedup) · `POST /menus` ·
  `POST /cache/flush` · `GET /export/{id}` · `POST /backups` · `POST /rollback/{id}` · `GET /audit`.
- Writes use Elementor's `Document::save()` / `Plugin::$instance->documents` (the approach already proven in
  `xd-example-lib.php`), gated by version checks. **Every write**: dry-run diff → backup snapshot → apply →
  audit entry → idempotency key. Production host requires an explicit approval row in `approvals`.
- Never installs or activates other plugins.

## 7. Cloud deployment

| Service | Host (suggested) | Notes |
|---|---|---|
| Web | Vercel or any Node host | stateless |
| DB/Auth/Storage | Supabase | project `design-to-elementor` |
| Redis | Upstash or managed Redis | BullMQ |
| Workers | One container (Docker, Linux, Playwright image) on Fly.io/Railway/Render | long-running; not serverless |

Per-project isolated working dir, job timeouts, retry with backoff, concurrency caps, cleanup on completion,
structured JSON logs.

## 8. Key decisions

| Decision | Why |
|---|---|
| Orchestrator is code, agents are models | Gates must not be bypassable by a model. |
| Supabase Postgres + RLS as primary authz | One enforcement point; the browser can't read other tenants' rows even with a bug in the API. |
| User-JWT Supabase client in Phase 1 (no service key) | Least privilege; service role only in workers later. |
| OpenRouter only | User has no Anthropic API key. Models are discovered at runtime, never hardcoded. |
| Keep markdown stage files | They are the skill's contract and the human-readable record. |
