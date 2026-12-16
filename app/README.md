# Design to Elementor

Next.js 16 + Supabase app that converts Figma / PDF / screenshot designs into Elementor sites, driven by the
`design-to-wordpress` skill (see `../docs`). **Phase 1 (foundation) is implemented**: auth, projects CRUD,
file uploads, dashboard. AI, agents, WordPress and QA come in later phases (`../docs/07-implementation-checklist.md`).

## Run

```bash
cp .env.example .env.local   # set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
npm install
npm run dev
```

If `npm` times out on a network that has broken IPv6, prefix commands with
`NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"`.

Database schema: `../supabase/migrations/` (apply with the Supabase CLI or SQL editor).

## Test

```bash
npm run typecheck && npm run lint
npm test                                   # unit tests, no network
npm run build && npx next start -p 3100 &  # then:
npm run test:integration                   # needs .env.test.local (two confirmed test users) + the running server
```

`.env.test.local` keys: `TEST_USER_A_EMAIL/PASSWORD`, `TEST_USER_B_EMAIL/PASSWORD`. Never commit it.
