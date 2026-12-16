# 05 — Script Migration Assessment

Rule: original scripts stay in `skills/original/` until the replacement passes an equivalent test.
Server = Linux container with Node 22+, Playwright, ffmpeg, no PowerShell, no Edge.

| Script | Agent | Class | Replacement | Test that must pass before retiring |
|---|---|---|---|---|
| `fig-extract.ps1` | 0 | Rewrite TS | `workers/file/fig-extract.ts` (zip unpack; thumbnail, images by hash, videos). FigCraft dependency dropped | same image hashes + thumbnail on the sample `.fig` |
| `fig-to-nodes.ps1` | 0 | Rewrite TS | Parse `.fig` (kiwi binary) directly, or Figma REST `GET /v1/files/:key/nodes`; emit Figma-API-shaped nodes. **Keep** variable-colour repair from component masters and thumbnail cross-check | colours match thumbnail within tolerance; frame/page list equals `-List` output |
| `fig-text-runs.ps1` | 0 | Rewrite TS | Port the kiwi + zstd decoder (already self-contained, no token) | identical run list on sample |
| `extract-tokens.ps1` | 1 | Rewrite TS | token counter over node JSON | counts equal |
| `figma-dump.ps1`, `figma-components.ps1`, `xd-page-dump.ps1` | 1/3/4/5 | Rewrite TS | pure JSON → text; become read-only agent tools (`design.dump`, `design.components`) | output diff vs. original on sample |
| `xd-to-nodes.ps1`, `xd-export-svg.ps1` | 0X | Rewrite TS (Phase 4, optional) | XD is a zip of JSON; port as-is | sample `.xd` |
| `nodes-preview.ps1` | 0/0X | Replace with Playwright | render node JSON to HTML, screenshot | renders sample |
| `clean-svg.ps1` | 2 | Rewrite TS | regex/SVGO pass (`viewBox`, `currentColor`, no clip paths) | golden SVGs |
| `xd-example-prep-images.ps1` | 2 | Rewrite TS | `sharp` | crop parity |
| `compress-video.ps1` | 2 | Replace | `ffmpeg` (H.264, no audio, target MB) in worker | size and playback |
| `wp-login.ps1`, `save-elementor.ps1`, `new-template.ps1`, `publish-docs.ps1`, `deploy-theme.ps1`, `make-menus.ps1`, `upload-media.ps1`, `controls.ps1` | 2–7 | **Replace by Bridge plugin (PHP)** | REST endpoints, no cookie login or admin-form scraping. `upload-media` hash→manifest→upload-once logic is preserved server-side; `controls.ps1` becomes `GET /widgets-config` | integration test against a real WP + Elementor |
| `build-kit.ps1` | 2 | Rewrite TS + Bridge | Kit settings generator (TS) → `PUT /kit`, built from a backup of the current Kit | Kit round-trip |
| `build-docs.ps1`, `build-pages2.ps1` | 3 | Rewrite TS library | helper vocabulary (`Con`, `Wd`, `Heading`, `Btn`, `Section`, `Dim` using `0px`, `GCol`/`GF` globals) as `elementor-builder` | builds the documented layouts; JSON validates against site schema |
| `cdp.ps1`, `shot.ps1` | 5 | Replace with Playwright | viewport, full-page, hover, reduced-motion, console-error capture, `evaluate` | all five viewports render |
| `qa-figma-diff.ps1` | 5 | Rewrite TS on Playwright | same measured checks (font size, line-height, weight, letter-spacing, case, colour/opacity, x/y per section, wrap, button/image size) | reports same mismatches on a seeded bad page |
| `xd-example-lib.php` | 2–7 | Reuse in Bridge | `save_doc()` via `Document::save()`, `ensure_template()` go into the plugin | plugin integration test |
| `xd-example-setup-globals.php`, `xd-example-build-home.php`, `xd-example-build-pages.php` | 2/3 | Retain as documented examples | reference only | — |

**Port-first order:** `.fig` extraction chain (Phase 4) → Bridge (Phase 5) → Playwright QA (Phase 6).
Windows-only code (`compress-video`, WinRT, Edge) has no Linux path and is replaced, never ported.
