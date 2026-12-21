# Design-to-Elementor Dashboard

Turns a Figma design (`.fig` file or Figma link) into an Elementor Pro WordPress site, following the bundled `design-to-wordpress` skill. A Next.js dashboard reads the design, asks review questions, and pushes global settings and draft pages to a WordPress site through a small bridge plugin.

## Status

Working: project creation, design extraction (Figma API and `.fig`), review questions and approval gate, WordPress connection, Elementor Global Colours and Fonts, draft header/footer/pages with backup and rollback.

Not yet at skill standard: the page builder is a geometry heuristic. It does not use Global Colours/Fonts or variables in the output, the Menu or Site Logo widgets, reusable components, or the measured Figma-vs-rendered check. Expect containers and spacing to differ from Figma. See `docs/07-implementation-checklist.md` for the roadmap.

## Layout

| Path | What |
|------|------|
| `app/` | Next.js app (UI and API routes) |
| `wordpress-plugin/d2e-bridge/` | WordPress bridge plugin (PHP). Zip served at `app/public/d2e-bridge.zip` |
| `supabase/migrations/` | Database schema |
| `skills/original/` | The bundled skill |
| `docs/` | Architecture, schema, API spec, security plan, checklist |

## Run locally

```bash
cd app
npm install
npm run dev        # http://localhost:3000
```

Create `app/.env.local` with these variables (values are not in the repo):

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the Supabase project
- `APP_ENCRYPTION_KEY` encrypts stored site secrets and tokens
- `APP_URL` is the public base URL of the dashboard
- `FIGMA_CLIENT_ID`, `FIGMA_CLIENT_SECRET` for the optional Figma OAuth connect
- `SKILL_PATH` overrides the bundled skill location (optional)
- `ALLOW_PRIVATE_WP=true` allows `.local` / private-network WordPress sites. Local testing only.

Never commit `.env.local` or `Credentials.txt`.

## Test

```bash
npm test             # unit tests
npm run typecheck
npm run lint
npm run test:integration
```

## Connect a WordPress site

1. In the dashboard, open a project, go to the WordPress card and download the bridge plugin zip.
2. In WordPress: Plugins > Add New > Upload, install and activate it.
3. Create an Application Password for a user, and copy the plugin's signing secret from Settings > D2E Bridge.
4. Enter the site URL, username, Application Password and secret in the dashboard.
5. Writes stay off until you enable them in Settings > D2E Bridge. Every write is backed up and can be rolled back.

For header/footer drafts the site needs the Hello Elementor theme (a block theme fails with "content area not found") and Elementor Pro.

## Workflow

1. New conversion: upload a `.fig` or give a Figma link, then Extract.
2. Answer the review questions and approve the design review.
3. Apply Global Colours and Fonts.
4. Plan from design, preview, then Save as draft for the header, footer and pages.
5. Open each draft in Elementor, check against Figma, publish the header/footer with an Entire Site condition.

Re-save drafts after any planner change, since existing drafts are not updated automatically.
