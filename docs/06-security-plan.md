# 06 — Security Plan

| Area | Control | Phase |
|---|---|---|
| AuthN | Supabase Auth (email+password, email confirmation configurable); httpOnly cookie session refreshed in middleware; unauthenticated → `/login` | 1 |
| AuthZ | RLS on every table, owner-only; API also checks the session; `profiles.role` not user-writable; admin-only routes (skills, models, tools) check role server-side | 1+ |
| Secrets | OpenRouter key and WP credentials stored encrypted, decrypted only in workers/server; write-only in UI; masked on read; never in logs or client bundles; only `NEXT_PUBLIC_*` values (URL + publishable key) reach the browser | 1/2/5 |
| Uploads | Allow-list by extension **and** magic bytes, size cap (200 MB; bucket also enforces), random storage names, private bucket, signed URLs ≤ 5 min | 1 |
| ZIP / skill import | Reject entries with `..`, absolute paths, symlinks, > N files, > size, or compression ratio > limit; extract to a sandbox dir; scripts stored as inert files, never executed; admin approves and registers each tool | 3 |
| SSRF | Remote URL fetching (Figma, WP, assets) only over https, DNS-resolved IP must not be private/loopback/link-local/metadata, no redirects to disallowed hosts, size/time caps. Figma URLs are matched against `figma.com` | 1 (validation), 4/5 (fetcher) |
| Prompt injection | Design/PDF/OCR text is quoted data; model has a per-agent tool allow-list; output schema-validated; write tools need an `approvals` row created by a human action; no shell/FS/WP-admin tools | 3 |
| WordPress | Bridge: HMAC + app password, capabilities, `permission_callback`, input sanitisation, no arbitrary PHP/file writes, audit log, dry-run, backup, rollback, explicit production approval | 5 |
| CSRF | SameSite=Lax cookies + Origin check on mutating routes | 1 |
| Rate limiting | Per-user and per-IP on auth and upload routes (Redis-backed once Redis exists; in-memory limiter before) | 1/3 |
| Headers | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, and a CSP limited to `frame-ancestors`/`base-uri`/`object-src`/`form-action`. A full `script-src` CSP needs per-request nonces and is deferred to Phase 7 | 1 (partial) |
| Errors | Generic client messages; details only in structured server logs without secrets or PII | 1 |
| Audit | `project_events` (user-visible); admin/audit log for skill, model, connection and publish actions | 1/3+ |
| Dependencies | Lockfile committed. `npm audit` and automated updates in CI are planned (no CI yet) | 1 (partial) |
| OWASP | Checked per phase against Top 10; `reference/security-owasp-cve.md` from the skill applies to generated WP output | all |

Known gap, stated plainly: Phase 1 has no Redis, so the rate limiter is per-instance memory and will not
hold across multiple web instances. Replaced in Phase 3.
