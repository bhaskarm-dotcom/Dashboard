# 03 — Database Schema

Source of truth: `supabase/migrations/*.sql`. Supabase project `design-to-elementor` (ap-southeast-2).
Single-tenant-per-user in v1 (`owner_id = auth.uid()`); `organizations` is deferred until a team need exists.
Every table has RLS enabled; policies use `(select auth.uid())`. Secrets are never stored as plaintext columns.

## Phase 1 — implemented (migration `20261216000001`)

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | 1:1 with `auth.users`, created by trigger | `role in (user, admin)`; users can update only `display_name` (column grant) |
| `projects` | Conversion projects | name 1–120; `input_type in (figma_url, figma_file, pdf, image)`; `figma_url` must be `https://*.figma.com/` and required for `figma_url`; status enum; `pages_generated >= 0`; soft archive via `status='archived'` |
| `project_files` | Uploaded files | unique `storage_path`; path must be `{uid}/{project_id}/…` (enforced in RLS); size > 0 |
| `project_events` | Append-only activity log | select + insert only for owners |
| `project_stats` (view) | Dashboard counts | `security_invoker`, so each user sees only their own rows |
| Storage bucket `project-files` | Private; 50 MB limit; png/jpeg/webp/pdf/zip/octet-stream | policies: first path folder = caller's uid |

## Later phases (created by their own migrations, not before)

| Phase | Tables |
|---|---|
| 2 OpenRouter | `model_configurations` (default + per-agent model, fallback, params), `model_usage` (tokens, est. cost, per run), `provider_secrets` (OpenRouter key, **encrypted** with pgsodium/Vault or app-level AES-GCM; never selectable by the browser role) |
| 3 Skill engine | `skill_packages` (original ZIP ref + sha256), `skill_versions` (extracted file manifest, status), `agents`, `agent_runs`, `agent_logs`, `agent_checkpoints`, `approvals` (gate decisions, Q-NN answers, CB-NN decisions), `registered_tools` (admin-approved) |
| 4 Design | `design_pages`, `design_sections`, `design_components`, `design_tokens`, `design_assets` (+ normalised JSON in Storage) |
| 5 WordPress | `wordpress_connections` (URL, HMAC secret + app password **encrypted**), `wordpress_backups`, `elementor_documents` |
| 6 QA | `qa_reports`, `qa_issues` |
| 7 Delivery | `exports` |

Retention: `agent_logs` and `model_usage` get a configurable retention job; screenshots and temp worker
files are cleaned after project completion; `project_events` is kept.
