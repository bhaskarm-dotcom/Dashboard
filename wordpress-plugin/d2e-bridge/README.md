# Design to Elementor Bridge (v0.2)

1. Copy this folder to `wp-content/plugins/` on a **staging** site that has Elementor (Pro) and activate it.
2. Settings > D2E Bridge shows the site URL and the connection secret.
3. Users > Profile > Application Passwords: create one for an administrator.
4. In the dashboard, open the project and use the WordPress site card: enter the URL, username, Application Password and secret.
5. To let the dashboard change the site, tick **Allow the dashboard to change this site** under Settings > D2E Bridge. It is off by default.

Every request needs a logged-in administrator (Application Password) **and** an HMAC-SHA256 signature
(`X-D2E-Timestamp`, `X-D2E-Nonce`, `X-D2E-Signature`; 5-minute window; each nonce works once; 20 failures per IP locks for 10 minutes).

| Route | What it does |
|---|---|
| `GET /status`, `/globals`, `/widgets-config[?widget=name]`, `/backups`, `/audit` | read only |
| `POST /kit` | global colours and fonts. `dry_run` defaults to **true** (preview). Applying needs writes enabled and an `idempotency_key`; a backup is made first; only the four system slots and custom entries it names are touched, nothing is deleted |
| `POST /rollback/{backup_id}` | restores the Kit from a backup (and backs up the current state first, so rollback can be undone) |

Tests: `php tests/signature-test.php`, `php tests/kit-test.php` (no WordPress needed; `tests/vector.txt` is shared with `app/tests/bridge.test.ts`).
