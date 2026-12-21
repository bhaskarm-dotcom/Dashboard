# 07 — Phased Implementation Checklist

Rule: a phase is "done" only when its tests pass and the work is committed. Tick boxes only after verifying.

## Phase 1 — Foundation
- [x] Supabase project created, migration applied, RLS on
- [x] Next.js + Tailwind + shadcn/ui + Lucide, dark/light, collapsible sidebar, 10-item nav
- [x] Auth: signup, login, logout, middleware protection
- [x] Projects CRUD (create, edit, duplicate, archive, delete, history)
- [x] File upload with magic-byte validation, signed download
- [x] Dashboard stats from `project_stats` and real events (no demo data)
- [x] Unit tests (validation, file sniffing) + RLS integration tests against the real project
- [x] `lint`, `tsc`, `build` clean
- [ ] Not yet verified: visual rendering in a real browser (no browser tooling until Phase 6), email-confirmation signup flow, sign-out button
- [x] Committed

## Phase 2 — OpenRouter
- [x] Encrypted key storage (AES-256-GCM, owner-bound), write-only in UI, test connection, dynamic model catalogue + capability flags
- [x] Default / per-agent / fallback model, temperature, max tokens, timeout, retry (`chat()` in `lib/server/openrouter.ts`)
- [x] Usage + cost tracking per call (metadata only: no prompts, responses or keys stored)
- [x] Unit tests (crypto, retry/fallback, catalogue mapping) + RLS/API integration tests
- [x] Verified live: key save + test connection, real model call through the default model, usage row logged (cost, tokens)
- [ ] Not yet verified: fallback and retry against real OpenRouter failures (unit-tested only); Settings UI beyond manual use
- [x] Committed

## Phase 3 — Skill engine
- [x] Skill is bundled with the app (users never import skills): `lib/server/skill.ts` loads `skills/original/*.skill` through a safe in-memory parser; `/agents` shows the 9 agents, their instructions and assigned models
- [x] Phase 3b: `agent_runs` table, `POST /api/projects/:id/runs` runs Agent 1 (Design Review) inline with the user's JWT, Start button + output on the project page
- [ ] Redis + BullMQ, agent worker, orchestrator state machine from SKILL.md §4
- [ ] Gates, checkpoints, pause/resume/cancel/retry, run logs
- [ ] Needs: Redis available (local `brew install redis` or hosted)

## Phase 4 — Design processing
- [x] 4a: `design-data/v1` Zod schema, Figma API extractor (`POST /api/projects/:id/extract`, user's OAuth token), stored in `design_extracts`; Agent 1 reads it; human approval gate (`/gates/design_review`)
- [x] 4b-1: `.fig` parser (`lib/server/fig-parse.ts`: zip + kiwi + zstd/deflate, emits Figma-API-shaped nodes into the same `normaliseFigma`); verified on BeWealth.fig (1548/1548 text layers, 236 with mixed-colour runs, <1 s)
- [ ] 4b-2: colour check (variables vs. styles vs. thumbnail), asset download from `images/`, PDF.js, image analysis, asset download, hover/state variants, mobile/tablet frames
- [ ] Colour verification + text runs preserved, Agent 1 review + approval screen

## Phase 5 — WordPress
- [x] 5a: Bridge plugin `wordpress-plugin/d2e-bridge` v0.1 (read-only: `/status`, `/globals`, `/widgets-config`; App Password + HMAC + replay window + lockout), `wordpress_connections` table, SSRF-guarded client, per-project WordPress site card on the project page
- [x] 5b-1: Kit (global colours + fonts): plugin v0.2 (`POST /kit` preview/apply, backups, audit, idempotency, write lock, writes OFF until the site admin enables them, rollback), `planKit()` proposal from design data, preview/apply/rollback UI; apply needs an approved review (+ typed site name for live sites)
- [ ] 5b-2: documents (pages, header/footer, templates) with the same dry-run → backup → apply → audit cycle; media upload; menus; Kit extras (buttons, forms, breakpoints, logo)
- [ ] Bridge plugin (PHP) with security controls, connection UI, version detection
- [ ] Widget mapping engine, Kit/globals, document generation, media
- [ ] Needs: a dev/staging WordPress with Elementor Pro for real integration tests

## Phase 6 — Preview and QA
- [ ] Playwright worker, five viewports, measured diff, QA issues, 5→6→7 loop

## Phase 7 — Export and production
- [ ] Template/page/kit export, manifest, reports, backup/rollback, security test, deployment
