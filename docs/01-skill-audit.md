# 01 — Existing Skill Audit: `design-to-wordpress`

Source: `skills/original/design-to-wordpress-v1.skill` (kept byte-for-byte; never modified).
Contents: 1 `SKILL.md` (35 KB), 9 agent files, 9 templates, 11 reference files, 28 scripts.

## 1. What the skill is

An orchestrator (`SKILL.md`) that activates **one agent at a time**, holds two approval gates, and records
everything in `docs/00-project-state.md` plus one output file per stage. Design is the source of truth;
Elementor-first is mandatory (Global Settings → native widgets/containers → responsive controls → CSS
variables → built-in animations → custom CSS → custom JS; the last two need a written exception).

## 2. Pipeline (from `SKILL.md` §4)

| Step | Agent | File (size) | Needs | Output |
|---|---|---|---|---|
| 0 | Design Data | `00-design-data-agent.md` (11 KB) | `.fig` + FigCraft MCP | `docs/00a-design-data.md` |
| 0X | XD Design Data | `00x-xd-design-data-agent.md` (17 KB) | `.xd` | same |
| 1 | Design Review | `01-…` (22 KB) | design data | `01-figma-review.md` (Q-NN questions, tokens) |
| Gate 1 | — | | user answers Q-NN, approves tokens | review = Approved |
| 2 | Global Setup | `02-…` (19 KB) | `01` Approved, WP access | `02-global-setup.md` |
| 3 | Page Build | `03-…` (22 KB) | `02` Done | `03-pages-header-footer.md` |
| 4 | Animation | `04-…` (6 KB) | `03` Done | `04-animation.md` |
| 5 | QA Review | `05-…` (18 KB) | `03` (+`04`) Done | `05-final-review.md` |
| 6 | Issue Triage | `06-…` (4 KB) | `05` Done | `06-changes-bugs.md` (CB-NN) |
| Gate 2 | — | | user marks each CB-NN Approved/Rejected/Deferred | |
| 7 | Resolution | `07-…` (4 KB) | ≥1 approved item | `07-resolution-log.md` |
| — | Orchestrator | `SKILL.md` §7 | | `08-final-summary.md` |

After Agent 7, items loop **5 → 6 → Gate 2 → 7** until sign-off.
Zero-prompt mode (§0a): Gate 1 takes each question's documented default (`Approved (auto)`); Gate 2
approves measured design mismatches, defers the rest to a "Needs you" list. Two safety checks always run
first and are never skipped: **dev/local site?** and **existing theme?**

## 3. Reference documents (kept as versioned knowledge, injected per agent)

`elementor-first-standards`, `elementor-behaviours` (20 KB, numbered gotchas #1–#67), `elementor-known-bugs`,
`quality-rules`, `css-standards`, `assets-media`, `release-standards`, `security-owasp-cve`, `seo-aeo-geo`,
`wordpress-remote`, `client-editing-guide`.

## 4. Findings that shape the product

| # | Finding | Consequence |
|---|---|---|
| F1 | Agents are prompts that expect a Claude session with shell, filesystem and MCP. | The platform must supply a **restricted tool registry** instead (see 02-architecture §4). |
| F2 | All 28 tools are Windows PowerShell 5.1 + `curl.exe` + Edge/CDP; some use WinRT (`compress-video`). | None run on a Linux worker. Migration plan in 05. |
| F3 | Agent 0 depends on **FigCraft MCP** to read `.fig`; only `fig-text-runs.ps1` parses the raw `.fig` (kiwi + zstd) itself. | Cloud path = own TS `.fig` parser + Figma REST API. |
| F4 | WordPress writes use cookie login + `elementor_ajax save_builder` scraping and PHP CLI on a local site. | Replace with the **Bridge plugin** REST API using supported Elementor document APIs. |
| F5 | `build-docs`, `build-pages2`, `xd-example-*` are project-specific examples (Vulcan, Savannah Drywall). | Extract the helper vocabulary (`Con`, `Wd`, `Heading`, `Btn`, `Section`, `Dim`, `GCol`) into a TS builder library; keep examples as reference. |
| F6 | State is markdown tables. | Store state in Postgres; still render the markdown stage files, because agents and users read them. |
| F7 | Agent 5 requires `qa-figma-diff` run "until 0 issues". | Playwright QA worker must implement the same measured checks. |
| F8 | Skill is Elementor-version sensitive (behaviours #1–#67). | Bridge must report versions; control keys come from `get_widgets_config`, never guessed. |
| F9 | Input scope: skill handles `.fig`/`.xd`/PDF/screenshots; the product adds Figma URL/API and multi-image. | Normalised design JSON (02 §5) is the single contract downstream. |

## 5. Rules preserved verbatim into the engine

Design is source of truth · never redesign · never invent business content · reuse existing WP globals ·
custom CSS/JS need an Exceptions-table entry · SEO/a11y/perf standards · gates cannot be bypassed ·
dev-site and existing-theme checks before any write · credentials never written to files.

## 6. Not yet read in full

The nine agent files and 11 reference files were inventoried and structurally checked, not each read line
by line. Phase 3 (skill import) parses them programmatically and the agent engine loads them whole; a full
read happens when each agent is first implemented.
