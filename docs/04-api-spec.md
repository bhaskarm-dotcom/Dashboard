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
| POST | `/api/projects/:id/files` | multipart `file` | 201 file row. Validates extension **and** magic bytes vs. allow-list (png, jpg, jpeg, webp, pdf, fig), size ≤ 50 MB |
| DELETE | `/api/projects/:id/files/:fileId` | | 204 |
| GET | `/api/projects/:id/files/:fileId/url` | | short-lived signed URL |
| GET | `/api/stats` | | counts from `project_stats` + recent projects/events |

Auth itself uses Supabase Auth (`signInWithPassword`, `signUp`, `signOut`) via the server client; pages
`/login`, `/signup`; middleware refreshes the session and redirects unauthenticated users.

## Planned (contract only, not built yet)

| Phase | Routes |
|---|---|
| 2 | `GET/PUT /api/settings/ai` (key write-only), `POST /api/settings/ai/test`, `GET /api/ai/models`, `PUT /api/ai/agents/:agent/model`, `GET /api/ai/usage` |
| 3 | `POST /api/skills` (ZIP import), `GET /api/skills`, `POST /api/skills/:id/activate`; `POST /api/projects/:id/runs` (start stage), `POST /api/runs/:id/{pause,resume,cancel,retry}`, `GET /api/runs/:id/events` (SSE/Realtime), `POST /api/projects/:id/gates/:gate` |
| 4 | `POST /api/projects/:id/extract`, `GET /api/projects/:id/design`, `PUT /api/projects/:id/tokens` |
| 5 | `POST/GET /api/wordpress/connections`, `POST …/:id/test`, `GET …/:id/status`, `POST /api/projects/:id/build` (dry-run default), `POST /api/projects/:id/publish` (requires approval) |
| 6 | `POST /api/projects/:id/qa`, `GET /api/projects/:id/qa/issues`, `PATCH /api/qa/issues/:id` |
| 7 | `POST /api/projects/:id/exports`, `GET /api/exports/:id/download`, `POST /api/projects/:id/rollback` |
