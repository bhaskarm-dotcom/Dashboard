# 04 — API Specification

All routes are Next.js route handlers under `/api`, JSON, cookie session (Supabase Auth). Every handler:
authenticates → validates body/query with Zod → runs the DB call with the **user's JWT** (RLS enforces ownership)
→ returns `{ data }` or `{ error: { code, message } }` with safe messages. Mutating routes check same-origin
(`Origin` header) as CSRF defence and are rate-limited.

## Phase 1 — implemented

| Method | Path | Body / params | Result |
|---|---|---|---|
| GET | `/api/projects` | `?status=&q=&archived=` | list |
| POST | `/api/projects` | `{ name, description?, input_type, figma_url? }` | 201 project + `project.created` event |
| GET | `/api/projects/:id` | | project + files + recent events |
| PATCH | `/api/projects/:id` | `{ name?, description?, figma_url? }` | updated project |
| POST | `/api/projects/:id/duplicate` | | 201 copy (draft, no files) |
| POST | `/api/projects/:id/archive` | `{ archived: boolean }` | project |
| DELETE | `/api/projects/:id` | | 204; also removes Storage objects |
| POST | `/api/projects/:id/files` | multipart `file` | 201 file row. Validates extension **and** magic bytes vs. allow-list (png, jpg, jpeg, webp, pdf, fig), size ≤ 200 MB |
| DELETE | `/api/projects/:id/files/:fileId` | | 204 |
| GET | `/api/projects/:id/files/:fileId/url` | | short-lived signed URL |
| GET | `/api/stats` | | counts from `project_stats` + recent projects/events |

Auth itself uses Supabase Auth (`signInWithPassword`, `signUp`, `signOut`) via the server client; pages
`/login`, `/signup`; middleware refreshes the session and redirects unauthenticated users.

## Phase 2 — implemented

| Method | Path | Body | Result |
|---|---|---|---|
| GET | `/api/settings/ai` | | `{ configured, last4, updated_at, configs[] }` (key never returned) |
| PUT | `/api/settings/ai` | `{ api_key }` | verifies the key with OpenRouter, then stores it encrypted |
| DELETE | `/api/settings/ai` | | removes the key |
| POST | `/api/settings/ai/test` | | tests the saved key (`label`, `usage`, `limit`) |
| GET | `/api/ai/models` | | live catalogue with `tools / structured_outputs / vision / reasoning` flags (10 min cache) |
| PUT | `/api/ai/agents/:agent/model` | `{ model, fallback_model?, temperature?, max_tokens?, timeout_ms?, max_retries? }` | `:agent` is `default` or an agent key; models are checked against the catalogue |
| DELETE | `/api/ai/agents/:agent/model` | | reset an agent to the default |
| GET | `/api/ai/usage` | | per-model summary + last 50 calls |

## Phase 3b–5a — implemented

| Method | Path | Notes |
|---|---|---|
| POST | `/api/projects/:id/extract` | body `{ fileId? }`: uploaded `.fig`, else the Figma link (OAuth) |
| POST | `/api/projects/:id/runs` | Agent 1 (Design Review) on the latest extract |
| PUT | `/api/projects/:id/answers` | `{ runId, note }`: saves the reply, maps it to Q-NN |
| POST | `/api/projects/:id/gates/design_review` | `{ approved }` |
| GET/PUT/DELETE | `/api/projects/:id/wordpress` | one site per project; PUT tests the bridge first and replaces any existing site; secrets are write-only |
| POST | `/api/projects/:id/wordpress/test` | re-checks the saved site |
| POST | `/api/projects/:id/wordpress/kit` | `{ mode: preview\|apply, requestId?, confirm? }`; apply needs an approved review; live sites need the site name typed |
| GET | `/api/projects/:id/wordpress/backups` | last 10 backups on the site |
| POST | `/api/projects/:id/wordpress/rollback` | `{ backupId, confirm? }` |
| GET | `/api/figma/connect`, `/api/figma/callback`; `GET/DELETE /api/settings/figma` | Figma OAuth |

## Planned (contract only, not built yet)

| Phase | Routes |
|---|---|
| 3 | `POST /api/projects/:id/runs` (start stage), `POST /api/runs/:id/{pause,resume,cancel,retry}`, `GET /api/runs/:id/events` (SSE/Realtime), `POST /api/projects/:id/gates/:gate` |
| 4 | `POST /api/projects/:id/extract`, `GET /api/projects/:id/design`, `PUT /api/projects/:id/tokens` |
| 5 | `POST/GET /api/wordpress/connections`, `POST …/:id/test`, `GET …/:id/status`, `POST /api/projects/:id/build` (dry-run default), `POST /api/projects/:id/publish` (requires approval) |
| 6 | `POST /api/projects/:id/qa`, `GET /api/projects/:id/qa/issues`, `PATCH /api/qa/issues/:id` |
| 7 | `POST /api/projects/:id/exports`, `GET /api/exports/:id/download`, `POST /api/projects/:id/rollback` |
