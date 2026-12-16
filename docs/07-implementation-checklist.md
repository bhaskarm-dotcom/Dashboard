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
- [ ] Encrypted key storage, test connection, dynamic model catalogue + capability flags
- [ ] Default / per-agent / fallback model, params, timeout, retry
- [ ] Usage + cost tracking, response logs without secrets
- [ ] Needs from you: an OpenRouter API key (never pasted into chat; entered in Settings)

## Phase 3 — Skill engine
- [ ] Safe `.skill` import, versioning, agent/template/reference/tool browser
- [ ] Redis + BullMQ, agent worker, orchestrator state machine from SKILL.md §4
- [ ] Gates, checkpoints, pause/resume/cancel/retry, run logs
- [ ] Needs: Redis available (local `brew install redis` or hosted)

## Phase 4 — Design processing
- [ ] Normalised design JSON schema, Figma API + token, `.fig` parser, PDF.js, image analysis
- [ ] Colour verification + text runs preserved, Agent 1 review + approval screen

## Phase 5 — WordPress
- [ ] Bridge plugin (PHP) with security controls, connection UI, version detection
- [ ] Widget mapping engine, Kit/globals, document generation, media
- [ ] Needs: a dev/staging WordPress with Elementor Pro for real integration tests

## Phase 6 — Preview and QA
- [ ] Playwright worker, five viewports, measured diff, QA issues, 5→6→7 loop

## Phase 7 — Export and production
- [ ] Template/page/kit export, manifest, reports, backup/rollback, security test, deployment
