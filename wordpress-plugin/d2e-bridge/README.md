# Design to Elementor Bridge (v0.1, read-only)

1. Copy this folder to `wp-content/plugins/` on a **staging** site that has Elementor (Pro) and activate it.
2. Settings > D2E Bridge shows the site URL and the connection secret.
3. Users > Profile > Application Passwords: create one for an administrator.
4. In the dashboard: the project page, WordPress site card > enter the URL, username, Application Password and secret.

Every request needs a logged-in administrator (Application Password) **and** an HMAC-SHA256 signature
(`X-D2E-Timestamp`, `X-D2E-Nonce`, `X-D2E-Signature`; 5-minute window; each nonce works once; 20 failures per IP locks for 10 minutes).
Endpoints: `GET /wp-json/d2e/v1/status`, `/globals`, `/widgets-config[?widget=name]`. Nothing can be changed in 0.1.

Tests: `php tests/signature-test.php` (shares `tests/vector.txt` with `app/tests/bridge.test.ts`).
