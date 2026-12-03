# SEC-AUDIT — Security Vulnerabilities

## Phase 0 gate — 2026-07-24

Scope: scaffold only (settings, docker-compose, nginx, entrypoint, base template). No feature code yet.

SEC-001: nginx `/media/` presigned-URL signature will not verify
Verdict: ✅ Resolved in Phase 2 (T2.2) — see Phase 2 gate below. Verified: unsigned 403, signed 200.
Action Needed: nginx proxies `/media/<key>` → `minio:9000/onboard-media/<key>`, rewriting the path and forwarding `Host $host`. SigV4 signs the canonical path + host, so a URL signed against `<domain>/media/<key>` won't match what MinIO recomputes for `/onboard-media/<key>`. Presign must sign against the same host+path nginx sends (e.g. presign directly to the bucket path, or make the proxy preserve the signed URI), or every media fetch 403s. Not exploitable in Phase 0 (no uploads/presign yet) but the proxy is Phase 0 code — flag now.

SEC-002: `.env` with real secrets sits in project root, no `.gitignore`
Verdict: ⚠️ Pending
Action Needed: repo isn't git-initialized yet; before any `git init`, add `.gitignore` excluding `.env` (and `*.sqlite3`, `staticfiles/`). `web/.dockerignore` already excludes `.env`, so it's kept out of the image — this is only about future VCS leakage.

SEC-003: deploy-hardening headers absent (HSTS, SSL redirect)
Verdict: ⚠️ Pending (planned for Phase 5 / T5.1)
Action Needed: no `SECURE_HSTS_SECONDS`, `SECURE_SSL_REDIRECT`, `SECURE_HSTS_INCLUDE_SUBDOMAINS`. `manage.py check --deploy` will warn. Acceptable to defer to T5.1 as planned; not a Phase 0 blocker.

SEC-OK: verified-good (no action)
- No hardcoded secrets: `DJANGO_SECRET_KEY`, DB and MinIO creds are env-only; `SECRET_KEY` uses `os.environ[...]` (fails closed, no insecure fallback).
- `DEBUG` defaults False; `SESSION_COOKIE_SECURE`/`CSRF_COOKIE_SECURE` on when not DEBUG.
- `ALLOWED_HOSTS` / `CSRF_TRUSTED_ORIGINS` env-driven; compose `:?` guards force `POSTGRES_PASSWORD`/`MINIO_ROOT_*`.
- web:8000 and minio not published; only nginx:80 exposed. No public MinIO bucket.
- CSRF middleware active; htmx CSRF token wired via `hx-headers` on `<body>`.

Gate verdict: PASS to Phase 1. No blocking vulnerability. SEC-001 is the one to not forget when Phase 2 lands.

---

## Phase 2 gate — 2026-07-24

Scope: `core/storage.py`, storage settings, `nginx/default.conf` `/media/` rewrite. Focus: presign / expiry / private bucket.

SEC-001 (resolved): presign now signed against the public host + bucket path; nginx rewrites `/media/`→`/onboard-media/` and forwards `Host $host`, so MinIO recomputes the same canonical request. Verified in-container: unsigned object GET **403**, signed GET **200**, `X-Amz-Expires=900`.

SEC-004: app signs objects with MinIO **root** credentials (least-privilege)
Verdict: ⚠️ Pending (hardening — defer to Phase 5 / T5.1)
Action Needed: `MinioMediaStorage` and `ensure_bucket` use `MINIO_ROOT_USER/PASSWORD`. A web-container compromise then yields full MinIO admin (all buckets, policy changes), not just `onboard-media`. Create a dedicated MinIO service account scoped to `onboard-media` (get/put/delete only) and give the app those keys; keep root creds for bootstrap only. Not a Phase 2 blocker (single bucket, MinIO not exposed), but the right hardening before prod.

SEC-005: presigned URLs are bearer tokens in the query string
Verdict: ✅ Acceptable (informational)
Action Needed: none for MVP. A `/media` URL grants read to anyone who has it for ≤15 min (it lands in Cloudflare/nginx access logs and browser history). Mitigated by the 900s expiry and low sensitivity (onboarding PDFs/MP4s). If truly sensitive material is ever added, shorten expiry / add per-user gating. No code change now.

SEC-OK: verified-good (no action)
- Bucket private: created with no anonymous policy; unsigned GET/list → 403. MinIO still unpublished (only nginx:80 exposed); no `AWS_S3_CUSTOM_DOMAIN` public-URL leak — every `.url()` is presigned (never unsigned).
- `url()` override cannot emit an unsigned URL; `AWS_DEFAULT_ACL=None` keeps objects private; `AWS_S3_FILE_OVERWRITE=False` avoids key-collision overwrite.
- nginx `/media/` can't escape the bucket: nginx normalizes `../` before location match, so `/media/../other` won't route here; ListObjects through the proxy still needs SigV4 → anonymous 403.
- Forged `Host` on `/media/` just breaks the attacker's own signature (403); no cache to poison.

Carry-forward (unchanged): SEC-002 (`.gitignore` for `.env` before `git init`), SEC-003 (HSTS/SSL-redirect → T5.1).

Gate verdict: PASS to Phase 3. No blocking vulnerability. SEC-004 is a pre-prod hardening item, not a blocker.

---

## Phase 3 gate — 2026-07-24

Scope: `core/views.py`, `core/urls.py`, auth + quiz templates. Focus: authz boundary, CSRF, injection, disclosure.

SEC-006: no login brute-force throttle
Verdict: ✅ Acceptable for MVP (defer — pairs with P14)
Action Needed: none in code now. `LoginView` has no rate limit/lockout; unlimited password guesses are possible. Intended mitigation is Cloudflare Access in front of the app (P14, README deploy step). If the app is ever exposed without Access, add `django-axes` or an nginx `limit_req` on `/login/`. Tracked, not a Phase 3 blocker.

SEC-OK: verified-good (no action)
- Authz: `@login_required` on all three joiner views; unauth `/` → 302 `/login/` (verified). Admin gated by `is_staff` — joiner (`is_staff=False`) `/admin/` → 302 (verified).
- No IDOR: quiz submit only touches `request.user`'s progress; material lookups are `is_active=True` only and every active material is intentionally visible to every joiner (P3).
- CSRF: `{% csrf_token %}` on login, quiz, and logout (logout is POST) forms; `CsrfViewMiddleware` active; `hx-headers` token on `<body>`.
- No XSS: all user/admin content (title, question/choice text, username) rendered through Django auto-escaping; no `|safe`, no `mark_safe`.
- No answer disclosure: quiz GET template emits only choice `id`/`text`, never `is_correct` — correct answers aren't shipped to the client.
- Presigned `src` in `<iframe>`/`<video>` is this user's short-lived URL; no unsigned/public media path. Login `next` redirect validated by Django's host allow-list (no open redirect).

Carry-forward (unchanged): SEC-002 (`.gitignore` before `git init`), SEC-003 (HSTS/SSL-redirect → T5.1), SEC-004 (MinIO root creds → scope service account, T5.1).

Gate verdict: PASS to Phase 4. No blocking vulnerability. SEC-006 mitigated by the planned Cloudflare Access.

## Phase 4 gate — 2026-07-24

Scope: T4.1 `JoinerProgress` CSV export admin action (`core/admin.py`).

SEC-007: CSV formula (spreadsheet) injection
Verdict: ✅ Fixed & verified
Action Needed: none — resolved. Exported cells (name, email, material title) could begin with `= + - @` (or a leading control char) and be executed as formulas when opened in Excel/Sheets. Added `_csv_safe()` which prefixes a single quote to such cells; applied to every field before `writerow`. Verified via inline asserts (`=1+2`→`'=1+2`, `@cmd`→`'@cmd`, benign values unchanged). Export stays admin-only (`is_staff`), no new auth surface.

Gate verdict: PASS to Phase 5. SEC-007 fixed. Carry-forward SEC-002/003/004 → Phase 5 hardening (T5.1).

## Final gate — 2026-07-24

Scope: whole codebase pre-deploy (all lists). Security items below.

SEC-002: no `.gitignore` — `.env` holds secrets
Verdict: 🚫 Open — fix before `git init`
Action Needed: repo is not yet git-initialized; the moment it is, `.env` (real POSTGRES/MINIO/SECRET_KEY) would be committable. Add `.gitignore` covering `.env`, `__pycache__/`, `*.pyc`, `staticfiles/` before any `git init`/commit.

SEC-003: HSTS / SSL redirect
Verdict: ✅ Resolved (T5.1) — `if not DEBUG:` SECURE_SSL_REDIRECT + HSTS 1yr/subdomains/preload. `check --deploy` clean (only W009 placeholder key).

SEC-004: app uses MinIO root credentials
Verdict: ⚠️ Accepted for MVP — documented (README prod notes)
Action Needed: pre-real-deploy, create a bucket-scoped MinIO service account and swap `MINIO_ROOT_*` in app/ensure_bucket for it. Not a code blocker.

SEC-006: no login throttle — Verdict: ⚠️ Accepted — mitigated by Cloudflare Access (P14, README). Unchanged.
SEC-007: CSV formula injection — Verdict: ✅ Fixed (Phase 4). Unchanged.

SEC-OK (verified good): `@login_required` on all joiner views; admin gated by `is_staff`; CSRF on every form incl. logout/quiz; presigned private media (unsigned 403); no `|safe`/`mark_safe`; quiz never ships `is_correct`; compose secrets via `.env` with `:?` guards; nginx never exposes MinIO.

Gate: SEC-002 is the one open security action (cheap). SEC-004/006 accepted+documented.

### Final-gate fixes applied — 2026-07-24
- SEC-002 ✅ Fixed — `.gitignore` added (`.env`, `__pycache__/`, `*.pyc`, `web/staticfiles/`).

## Phase 2 re-audit (post CODE-001 nginx change) — 2026-07-24

Scope: presign / expiry / private bucket, after nginx `/media` was templated from `MINIO_BUCKET` (envsubst).

SEC-008: nginx envsubst could blank the presign-signing `Host` header
Verdict: ✅ Fixed
Action Needed: none — resolved. Presign verifies because nginx forwards `Host $host`; the image's envsubst substitutes *all* env vars, so a future container env var named `host` would blank `$host` and silently break every signature. Pinned `NGINX_ENVSUBST_FILTER=MINIO_BUCKET` so only the bucket segment is templated; runtime vars stay intact.

SEC-OK (verified good, unchanged):
- `MinioMediaStorage.url()` presigns via public-endpoint client, 900s expiry; bucket segment rewritten `/<bucket>/`→`/media/` and nginx rewrites `/media/`→`/${MINIO_BUCKET}/` — both now derive from the same `MINIO_BUCKET`, no drift (CODE-001).
- Private bucket (`AWS_DEFAULT_ACL=None`); unsigned GET 403, signed 200 (verified prior).
- `parameters` into `generate_presigned_url` are internal (name only), not attacker-controlled; no key traversal escapes the bucket namespace.

Carry-forward: SEC-004 (MinIO root creds → service account, Phase 5), SEC-005 (15-min bearer URL, accepted).

Gate verdict: PASS. SEC-008 fixed; no new blocker.

## Post-Phase-5 audit — review gate + compose changes — 2026-07-27

Scope: published MinIO console port, vendored PDF.js, `material.html` fallback iframe, `mark_complete` endpoint.

SEC-009: MinIO **console** published on host `:9001` with root credentials
Verdict: 🚫 Blocking for deploy (LAN/prod), ⚠️ acceptable on a dev laptop
Action Needed: `docker-compose.yml` maps `9001:9001` on all interfaces, so the console login is reachable from the whole LAN (and any port-forward), guarded only by `MINIO_ROOT_USER/PASSWORD` — the same unrotated root creds as SEC-004. Compromise = every material plus the ability to rewrite them. Fix: bind loopback only (`127.0.0.1:9001:9001`) or drop the mapping and use `docker compose exec minio mc` / an SSH tunnel when the console is needed. Combine with SEC-004 (bucket-scoped service account for the app).

SEC-010: PDF fallback renders an uploaded file **same-origin** in an unsandboxed iframe
Verdict: ⚠️ Open — staff→joiner stored XSS path
Action Needed: `/media/` is proxied on the app's own origin, so when PDF.js fails the fallback `<iframe src="{{ file_url }}">` executes whatever the file is. An HTML/SVG uploaded through the admin (staff-only, so not a joiner-reachable escalation) then runs script in the app origin — same-origin iframe can read the parent DOM, the session-bound CSRF token, and act as the viewing joiner. Two cheap fixes, apply both:
- `frame.sandbox = ''` on the fallback iframe (no `allow-scripts`; native PDF viewing still works).
- `add_header X-Content-Type-Options nosniff always;` in the nginx `/media/` location so the browser honours MinIO's stored Content-Type instead of sniffing HTML.

SEC-011: vendored PDF.js provenance unrecorded
Verdict: ✅ Correct — no action beyond a note
Action Needed: `static/vendor/pdf.min.mjs` / `pdf.worker.min.mjs` are pdf.js **4.6.82** (Mozilla, Apache-2.0), i.e. after the CVE-2024-4367 font-handler RCE fixed in 4.2.67 — not vulnerable. No version or checksum is written down anywhere. Record "pdf.js 4.6.82" in `README.md` alongside htmx/Alpine so future upgrades are auditable.

SEC-OK (verified good):
- `mark_complete` — `@login_required` + `@require_POST` + CSRF token; scoped to `request.user`; 404s on quiz materials; no IDOR.
- `JoinerLoginForm` blocks `is_staff` on the joiner login route (admin surface separated).
- `{{ file_url|escapejs }}` / `{{ material.title|escapejs }}` correctly escaped inside the JS module; no `|safe`, no `mark_safe`.
- PDF.js is a same-origin module + worker (no CDN); no external URLs in templates/CSS.
- Presign/private-bucket surface unchanged since the Phase 2 re-audit; nginx still never exposes `:9000`.

Carry-forward unchanged: SEC-004 (root creds → service account), SEC-005 (15-min bearer URLs, accepted), SEC-006 (login throttle → Cloudflare Access).

Gate verdict: **FAIL for LAN/prod deploy on SEC-009** (one-line compose fix), SEC-010 open (two one-line fixes). No RCE/crash-class issue in app code.

### Fixes applied — 2026-07-27
- SEC-009 ✅ Fixed — MinIO console bound to `127.0.0.1:9001:9001` (verified: `docker compose port minio 9001` → `127.0.0.1:9001`). README notes the SSH-tunnel workflow.
- SEC-010 ✅ Fixed — fallback iframe gets `frame.sandbox = ''` (no `allow-scripts`) **and** nginx `/media/` sends `X-Content-Type-Options: nosniff always`. `nginx -t` passes.
- SEC-011 ✅ Recorded — pdf.js 4.6.82 (+ htmx/Alpine) listed in `README.md` production notes.

## QA check — admin joiner export (T6.2 / T6.3) — 2026-07-28

Scope: `c2335de` + `da914f6` — `Joiner` proxy admin, three CSV export paths (bulk action, changelist-wide `core_joiner_export`, per-joiner `core_joiner_export_one`), the two custom `get_urls` endpoints, and the joinerprogress→joiner redirect. Joiner flow, storage/presign and auth were untouched and are not re-audited here.

SEC-012: CSV export checks `view_joiner` but never `view_joinerprogress`
Verdict: ⚠️ Open — low (staff-only, no joiner-reachable path)
Action Needed: `export_one_view`/`export_all_view` gate on `has_view_permission` for the **Joiner** model only, then `_csv()` reads `JoinerProgress` rows unconditionally. Verified: a staff account holding just `core.view_joiner` downloads every joiner's email, per-material status, score and pass flag. Nothing in the deployment grants that split today (HR is superuser), so this is a latent least-privilege gap, not a live leak. Fix: in `_csv()` (single choke point, all three callers) `if not request.user.has_perm("core.view_joinerprogress"): raise PermissionDenied` — needs `request` threaded through, ~3 lines. Same-file note: `export_one_view` runs `get_object_or_404` **before** the permission check, so an unprivileged staff user distinguishes "joiner exists" (403) from "doesn't" (404); swap the two lines while you're in there.

SEC-013: unhandled `IncorrectLookupParameters` on the changelist-wide export → HTTP 500
Verdict: ⚠️ Open — robustness, not a disclosure
Action Needed: `export_all_view` calls `get_changelist_instance(request)` directly; Django's own `changelist_view` wraps that call in `try/except IncorrectLookupParameters` and redirects to `?e=1`. Here it propagates. Verified: `GET /admin/core/joiner/export-csv/?is_active__exact=bogus` → **500**. `DEBUG=False` means no traceback reaches the browser, so the impact is a broken export link (any stale/hand-edited filter querystring) plus 500s in the log, not information disclosure. Fix: wrap the call, `except IncorrectLookupParameters: return redirect("admin:core_joiner_changelist")`.

SEC-014: arbitrary local-field lookups reach the export queryset (`?password__startswith=…`)
Verdict: ✅ Accepted — inherited Django behaviour, no privilege gain
Action Needed: none required. The export reuses the ChangeList queryset, and `ModelAdmin.lookup_allowed()` returns True for any single-part local field, so `?password__startswith=pbkdf2` filters the export. Verified as a working presence oracle (`pbkdf2` → 1 row, `zzzz` → 0), i.e. a staff user can walk a joiner's password **hash** character by character. This is identical to what Django already permits on `/admin/auth/user/?password__startswith=…` for anyone with changelist access, so the export adds no new capability — the boundary is "who is staff", which P14/SEC-006 puts behind Cloudflare Access. Close it properly by overriding `lookup_allowed` on `JoinerAdmin` to an allowlist (`is_active`, `username`, `email`, plus the search fields) if the staff set ever widens beyond HR/IT.

SEC-OK (verified good):
- Both new endpoints wrapped in `admin_site.admin_view` — anonymous and joiner sessions get 302 → `/admin/login/`; staff without model perms get **403** on both (verified).
- `export_one_view` resolves the pk against `get_queryset()` (which filters `is_staff=False`), so a staff/superuser pk **404s** — no staff PII leaks through the joiner export (verified).
- `_csv_safe()` still applied to every cell on all three export paths (SEC-007 holds); `Content-Disposition` filename is a constant, not interpolated.
- Exports are read-only GETs with no state change; a forced cross-origin request can't be read back, so the missing CSRF token is correct, not an omission.
- `{{ request.GET.urlencode }}` in `change_list.html` is auto-escaped; no `|safe` in either new template.
- `admin.site.get_app_list` monkeypatch is display-ordering only — it re-calls the original, so per-app permission filtering is unchanged.
- `0004_joiner` is proxy-only; the `joinerprogress` → joiner 301 is a static `pattern_name` redirect with no user input in the target.

Gate verdict: **PASS** — no blocker, no joiner-reachable issue. Two one-liners open (SEC-012, SEC-013), one accepted (SEC-014). Carry-forward unchanged: SEC-004, SEC-005, SEC-006.

### Fixes applied — 2026-07-28
- SEC-012 ✅ Fixed — `_require_export_perm(request)` requires **both** `view_joiner` and `core.view_joinerprogress`; called from `_csv()` (the choke point all three export paths reach) and again at the top of `export_one_view` **before** `get_object_or_404`, so the 403-vs-404 existence oracle is closed. Verified: `view_joiner`-only staff → 403 on all three paths and 403 for a non-existent pk; both perms → 200; staff pk still 404.
- SEC-013 ✅ Fixed — `export_all_view` wraps `get_changelist_instance` in `try/except IncorrectLookupParameters` → 302 to the joiner changelist. Verified: `?is_active__exact=bogus` → **302 /admin/core/joiner/** (was 500).
- SEC-014 — unchanged, accepted as inherited Django behaviour. Revisit with a `lookup_allowed` allowlist if staff access widens past HR/IT.
- Regression cover: `core/tests.py` gains `test_export_needs_progress_permission` + `test_export_survives_a_bad_filter_value`. `manage.py test core` **27/27**. `check --deploy` (DEBUG=False) clean except W009 (placeholder SECRET_KEY = operator value).

## QA check — locked materials (T6.5) — 2026-09-14

SEC-015: presigned file URL issued before a material was locked stays valid until expiry
Verdict: ✅ Correct — accepted, informational
Action Needed: none. A URL handed out before HR ticks "locked" works for ≤15 min (`X-Amz-Expires=900`). The lock is about completion order, not confidentiality, and no new URL is generated while the material is locked.

SEC-OK (verified good):
- Every material endpoint goes through `_open_material`: `material_view` (GET), `mark_complete` (POST), and `quiz` (GET + POST). No path reaches `source_url`/presign, scoring or progress writes before the lock check. Tests assert 403 on all three.
- The locked tile renders no `href`, file URL or link URL, only the title (autoescaped) and type.
- No existence oracle: inactive/unknown → 404 before the lock check, and active locked → 403. Active materials are already listed to every joiner on the checklist, so nothing new is revealed.
- Authorization is scoped to `request.user`, so one joiner's progress can't unlock another's. There's no new joiner input (the lock state is computed only), no raw SQL, and `pk` uses the `<int:>` converter.
- Admin: `locked` sits behind the existing `change_material` permission. CSRF on `mark_complete`/quiz POST is unchanged.

Gate: **PASS**, no vulnerabilities, no blocker.

## QA check — locked materials scoped per chapter (T6.5) — 2026-09-14

SEC-OK (verified good):
- The gate hasn't moved: `material_view`, `mark_complete` and `quiz` still call `_open_material` before any presign, scoring or progress write. The only change is an extra ORM filter, `chapter=self.chapter`, whose value comes from the DB row, not from the request. There's no raw SQL.
- No new joiner input and no new template output (the tile text is static). Authorization is still scoped to `request.user`.
- Relaxing the scope doesn't let a joiner skip their own chapter. A locked material still needs every unlocked material in its chapter completed, checked server-side.

Gate: **PASS**, no vulnerabilities, no blocker.

## QA check — isolated admin/frontend sessions (T6.6) — 2026-09-14

SEC-016: admin and frontend shared one session cookie → admin login carried into the joiner frontend
Verdict: ✅ Correct (fixed)
Action Needed: none. `SplitSessionMiddleware` gives `/admin/` its own `admin_sessionid` cookie (`Path=/admin/`, HttpOnly, SameSite=Lax, Secure when `DEBUG=False`); the frontend `sessionid` is dropped from admin requests before the session loads, so a joiner cookie can't authenticate admin (test-verified). Session expiry, save and delete logic is still Django's own (the subclass only swaps the cookie name). Login still cycles the session key, so fixation protection is unchanged. CSRF protection is the standard cookie-based token (`CSRF_USE_SESSIONS` was later removed by ROB-001); forms and htmx use `{{ csrf_token }}`.

Gate: **PASS**, no vulnerabilities, no blocker.

## QA check — infra after RUN-001/003/004/005 (gunicorn, nginx, DB, cookies) — 2026-09-14

SEC-017: with TLS terminated in front of nginx (the README's documented setup), `DEBUG=False` gives an endless redirect loop
Verdict: ✅ Correct (fixed)
Action Needed: nginx sets `X-Forwarded-Proto $scheme`. When Cloudflare, a tunnel or a host proxy terminates https and forwards plain http to `:8080`, `$scheme` is `http`. Django (`SECURE_SSL_REDIRECT`) then answers every request with a 301 to https, forever. Verified: forwarded proto `http` → `301 https://…/admin/login/`, `https` → 200. The practical risk is operators "fixing" it by running `DEBUG=True` in production, which turns off Secure cookies, HSTS and the SSL redirect (STATUS already records DEBUG=True as a workaround for LAN).
- [x] SEC-017a nginx: keep an upstream `https` and fall back to `$scheme` otherwise (`map $http_x_forwarded_proto $fwd_proto { default $scheme; https https; }` → `proxy_set_header X-Forwarded-Proto $fwd_proto;`). A client talking to `:8080` directly could only claim https for its own connection: no redirect, Secure cookies that it then won't send back. No cross-user impact.
- [x] SEC-017b README Production step 1: correct the "nginx already passes X-Forwarded-Proto" line, and advise publishing `127.0.0.1:8080:80` when the TLS proxy/tunnel runs on the same host, so `:8080` isn't reachable around it.

SEC-018: nginx advertises its exact version (`Server: nginx/1.31.3`)
Verdict: ✅ Correct (fixed)
Action Needed: `server_tokens` is at its default (on), which helps attackers match CVEs. Low severity.
- [x] SEC-018a add `server_tokens off;` to the `server` block in `nginx/default.conf.template`.

SEC-019: slow-request DoS against the longer 120s timeouts / 3 sync workers
Verdict: ✅ Correct
Action Needed: none. nginx buffers request bodies before proxying (`proxy_request_buffering` default on) and enforces its default 60s client header/body timeouts, so a slow client only holds a cheap nginx connection, not a gunicorn worker. gunicorn `:8000` isn't published. Long upstream requests (upload, CSV export) need an authenticated admin with permissions.

SEC-OK (verified good):
- Cookies with `DEBUG=False` settings (tested in a rolled-back transaction; `qa-probe-*` users leftover = 0):
  - `admin_sessionid`: Secure, HttpOnly, SameSite=Lax, `Path=/admin/`
  - `sessionid`: Secure, HttpOnly, Lax, `Path=/`
  - `csrftoken`: Secure, Lax
  - The middleware's rename keeps every flag.
- Clients can't spoof `X-Forwarded-Proto` today: nginx `proxy_set_header` overwrites whatever the client sends.
- Any `Host` value is passed through to Django, which validates it against `ALLOWED_HOSTS`. On `/media/`, a forged Host only breaks the presign signature (403).
- No app code reads `REMOTE_ADDR` or `X-Forwarded-For`, so a forged XFF has no effect.
- Only nginx `:8080` and the MinIO console on `127.0.0.1:9001` are published; gunicorn, Postgres and MinIO `:9000` stay internal.
- Response headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`.
- `exec gunicorn` and `conn_health_checks` add no attack surface.

Fix (2026-09-14), verified live:
- SEC-017: nginx `map $http_x_forwarded_proto $fwd_proto` (keep `https`, else `$scheme`), and `location /` forwards `$fwd_proto`. Tested end to end with a throwaway `DJANGO_DEBUG=False` gunicorn behind the real nginx map: upstream `X-Forwarded-Proto: https` → 200 (no loop); junk or missing → falls back to `http` → 301 to https. The probe container and temp conf were removed afterwards. README Production step 1 is corrected and now recommends `127.0.0.1:8080:80` when the proxy runs on the same host. The compose port is unchanged, because LAN access is in use.
- SEC-018: `server_tokens off`. The header is now `Server: nginx` with no version.
- `nginx -t` OK; `/login/` 200.

Gate: **PASS**, no vulnerabilities, nothing pending.

## QA check — COM-007..012 changes (Open PDF link, unlock hint, login markup, log rotation) — 2026-09-14

SEC-020: the plain presigned file URL still serves an upload's stored Content-Type, so a disguised HTML file renders as a same-origin page if opened directly
Verdict: ✅ Correct (fixed)
Action Needed: `file_url` (used by PDF.js and `<video>`) is presigned without a forced type. Verified live: an HTML body stored as `qa-probe/evil2.pdf` with `text/html` → plain presign `200 text/html`. The sandboxed fallback iframe and nosniff (SEC-010) cover the in-page paths, but a top-level navigation to that URL (it's visible in the page source) runs script on the app's origin. The new Open PDF link is **not** affected: it forces `application/pdf`.
- [x] SEC-020a in `Material.source_url`, presign PDFs with `ResponseContentType=application/pdf` and videos with `ResponseContentDisposition=attachment` (`<video>` and PDF.js fetch ignore disposition; a top-level visit downloads instead of rendering). Trade-off: a non-PDF mis-typed as "pdf" (an image, `.md`) no longer displays in the fallback iframe; it shows the browser's PDF error. Use type Link, or a correct upload, for those.

SEC-021: presigned URLs are written to nginx access logs
Verdict: ✅ Correct (accepted)
Action Needed: none. `docker compose logs nginx` holds full `/media/…X-Amz-Signature=…` request lines (5 present). Each is a 15-minute GET bearer token for one object (SEC-005). Logs are host-only (Docker socket/root) and rotate at 10m×5 (COM-012). Anyone who can read them already controls the stack.

SEC-OK (verified good):
- The forced type can't be tampered with. Editing `response-content-type=application%2Fpdf` → `text%2Fhtml` gives **403**, and dropping the parameter gives **403** (SigV4 signs every query parameter).
- The Open PDF link has `target="_blank" rel="noopener"`, so there's no `window.opener` handle. The new tab is same-origin, so `Referrer-Policy: same-origin` sends only `/material/<pk>/` to MinIO, not the signed URL.
- No new XSS sink:
  - `aria-label="{{ material.title }} (PDF)"` and `href="{{ pdf_open_url }}"` are auto-escaped attributes.
  - The canvas `aria-label` interpolates only integers.
  - The hint text is static.
  - `role="alert"` wraps Django's own escaped form error.
- Log rotation doesn't touch secrets or change network exposure. The export audit-trail cap is noted in COM-012.

Fix (2026-09-14), verified live:
- SEC-020: `Material.source_url` presigns PDFs with `ResponseContentType=application/pdf` and videos with `ResponseContentDisposition=attachment`, so every file URL (PDF.js, `<video>`, Open PDF link) carries the forced type. The separate `pdf_open_url` was removed; the link reuses `file_url`.
  - An HTML body stored as a "pdf" is now served `200 application/pdf`.
  - A video range request returns `206 video/mp4` + `content-disposition: attachment`; `<video>` ignores the disposition.
  - The PDF.js sandboxed-iframe fallback is **removed**, so the SEC-010 in-page path no longer exists. Agreed trade-off: mis-typed non-PDFs aren't displayed.
- Probe objects deleted (`qa-probe/` empty). Tests 37/37 (`test_file_urls_force_safe_response_type`).

Gate: **PASS**, no vulnerabilities, nothing pending.

---

## T6.11 Image material type: security check (2026-09-15)

SEC-021: Image uploads (JPEG/PNG)
Verdict: ✅ Correct
Action Needed: None.
- Allowlist by extension plus magic-byte check on new uploads. `.svg` (can run scripts) and HTML disguised as `.jpg` are rejected (tested).
- Presigned URL forces `image/jpeg` / `image/png`, so even a stored non-image can't render as a same-origin page (SEC-020 pattern). Bucket stays private; URLs are still 15-min presigned.
- Template uses auto-escaped `title` for `alt`. No new view, URL, or permission path, and completion/lock rules are unchanged.

Gate: **PASS**, nothing pending.

---

## T6.12 extension check + image description: security check (2026-09-15)

SEC-022: image description (HR free text shown to joiners)
Verdict: ✅ Correct
Action Needed: None. Rendered only in `alt="{{ material.description|default:material.title }}"` with autoescape. Probe `" onerror="alert(1)" x="<script>{{7*7}}` → `&quot; onerror=&quot;…&lt;script&gt;{{7*7}}`, which can't break out of the attribute. It isn't evaluated by Django (single render) or Alpine (not in an `x-` / `:` attribute). Max 300 is enforced by the form and the DB (`varchar(300)`). Only staff with change permission can edit it.

SEC-023: extension allowlist bypass attempts
Verdict: ✅ Correct
Action Needed: None. `a.png.html`, `a.pdf.html`, `a.png.` (trailing dot), `a.png ` (trailing space) and `a.svg` are rejected. `a.html.png` with real PNG bytes is accepted, but it is served `image/png` (SEC-021), so it can't render as a page. The extension is checked on the lower-cased `splitext`, the same value `source_url` uses for the forced content type.

Gate: **PASS**, no vulnerabilities.

## T6.14 fix: stale file dropped on switch to Link/Video: security check (2026-09-15)

SEC-024: object deletion path
Verdict: ✅ Correct
Action Needed: None. Deletion is reachable only through the admin change form (staff, change permission, CSRF). The object key comes from the DB row, not the request, so there's no arbitrary or path-traversal delete. `URLField` still limits URLs to http(s)/ftp(s), so no `javascript:` in the iframe.

## T6.15 hide "Image description" in admin: security check (2026-09-15)

SEC-025: excluded field can't be set by a crafted POST
Verdict: ✅ Correct
Action Needed: None. With `exclude`, the ModelForm has no `description` field, so a posted `description=...` is dropped (verified: the form is valid and `description` isn't in `cleaned_data`). No new endpoint or permission change; alt output is still auto-escaped.

Gate: **PASS**, no vulnerabilities.

## T6.16 joiner page: incomplete materials + full progress table: security check (2026-09-15)

SEC-026: progress data no longer gated by `view_joinerprogress` (least-privilege regression)
Verdict: ✅ Correct (fixed 2026-09-15, was ⚠️ Pending)
Action Needed: The old `ProgressInline` was a `JoinerProgress` inline, so Django hid it from staff without `core.view_joinerprogress`. `incomplete_materials` and `progress_table` are plain read-only fields on `JoinerAdmin`, so only `view_joiner` is checked. Verified (rolled-back transaction): a staff account with only `view_joiner` gets 200 and sees statuses, scores and completion times. This is the same gap SEC-012 closed for CSV export.
- [x] SEC-026a `JoinerAdmin.get_readonly_fields`: drop `incomplete_materials` and `progress_table` unless `request.user.has_perm("core.view_joinerprogress")`, the same rule as `_require_export_perm`.
- [x] SEC-026b extend `test_export_needs_progress_permission`: the change page for the `view_joiner`-only clerk has no `field-progress_table`.

SEC-027: output escaping and object scope
Verdict: ✅ Correct
Action Needed: None. Titles go through `format_html_join`, so a material titled `<script>alert(1)</script>` renders as `&lt;script&gt;`. Values come from `display_for_value`, and no `mark_safe` is used on DB data. Queries are scoped to `obj.progress` (the joiner in the URL) and active materials, with no request input. A staff user's pk still redirects out (`get_queryset` filters `is_staff=False`). GET-only, no new endpoint.

Gate: **⚠️ PASS with 1 pending (SEC-026)**. No exploitable vulnerability with current accounts; fix before any staff account gets `view_joiner` without `view_joinerprogress`.
- Verified: tests 41/41. On the live stack (rolled back), a `view_joiner`-only clerk gets 200 on the joiner page with no progress table and no incomplete list. The superuser still sees both (17 rows, matching `9 / 17`).

## Found while fixing BUS-026 (2026-09-15)

SEC-028: joiner change page is an editable User form (privilege escalation)
Verdict: ✅ Correct (fixed 2026-09-15, was 🚫 Blocking)
Action Needed: `JoinerAdmin` sets `readonly_fields` but not `fields`, so the joiner page (`/admin/core/joiner/<id>/change/`) also shows the rest of the `auth.User` form as **editable**: password (raw hash), superuser status, staff status, groups and user permissions, with a Save button. This has been there since T6.2 (`c2335de`). Verified (rolled-back transaction): a staff account with only `view_joiner` + `change_joiner` (no `auth.change_user`) POSTs `is_superuser=on` and lily.chen becomes **superuser + staff**. Anyone who can view the page also sees the password hash.
- [x] SEC-028a `JoinerAdmin.get_fields` → return only `get_readonly_fields(...)`, so there are no form fields, no hash and no permission widgets.
- [x] SEC-028b `JoinerAdmin.has_change_permission` → `False`. The page becomes view-only with no Save; accounts are managed in the Users admin, as with add/delete.
- [x] SEC-028c test: a `change_joiner` staff POST can't change `is_superuser`, and the page has no `name="password"`.
- Verified: tests 42/42 (new `test_joiner_page_is_view_only`). On the live stack (rolled back), the `change_joiner` clerk's page has no password, superuser, staff, groups or permissions inputs, and the escalation POST is now **403** (lily.chen unchanged). The superuser still sees the progress table (17 rows = `9 / 17`). "Export selected as CSV" still returns `200 text/csv`. SEC-026 gating is unchanged.

## BUS-026 lock marking + SEC-028 view-only joiner page: security check (2026-09-15)

SEC-029: SEC-028 fix holds on every write path
Verdict: ✅ Correct
Action Needed: None. Verified on the live stack (rolled back) with a staff account holding view/change/add/delete joiner + view_joinerprogress:
- change POST (is_superuser / is_staff / password / groups / permissions) → **403**, joiner unchanged;
- delete GET/POST and add GET/POST → 403;
- bulk `delete_selected` isn't offered (the only action is `export_as_csv`) and a forged POST is a no-op redirect, with the joiner still present;
- no `list_editable` inputs.

The superuser gets the same: POST 403, and the page has no password hash and no Save button. The history page is read-only (200). A staff pk still redirects out of the Joiner admin. `JoinerAdmin` is the only admin built on `auth.User` (Material/Quiz/Question are the others; `auth.User` keeps Django's own `UserAdmin`).

SEC-030: carry-forward, `?password__startswith=` lookup on the Joiners list
Verdict: ✅ Correct (fixed 2026-09-15, was ⚠️ Pending, accepted)
Action Needed: Still 200 on `/admin/core/joiner/?password__startswith=pbkdf2`. This is stock Django `lookup_allowed` behaviour, and the same lookup already works on `/admin/auth/user/`, so there is no privilege gain for superuser-only HR. Close with a `lookup_allowed` allowlist if non-superuser staff get Joiner access.

Gate: **PASS**, no vulnerabilities.

## BUS-029 refactor (`Material.locked_ids`): security check (2026-09-15)

SEC-031: lock gate still blocks every endpoint
Verdict: ✅ Correct
Action Needed: None. In the same 60 randomized scenarios (rolled back), each of the 24 materials locked for the joiner was probed on all endpoints: `GET /material/<pk>/`, `POST /material/<pk>/complete/`, and `GET` and `POST /material/<pk>/quiz/`. All returned 302 home, and no `JoinerProgress` row was created or changed. Inactive materials returned 404.

SEC-032: another joiner's progress can't unlock a material
Verdict: ✅ Correct
Action Needed: None. In every scenario a second joiner had **completed every material**. The test joiner's lock state still matched their own progress only: `done` comes from `JoinerProgress.objects.filter(user=user, ...)` in `is_locked_for`, from `request.user.progress` in `checklist()`, and from `obj.progress` in the admin. `locked_ids` takes no request input, so there's nothing to inject or tamper with.

Gate: **PASS**, no vulnerabilities.

## SEC-030 fix (2026-09-15)

- Fixed: `JoinerAdmin.lookup_allowed` accepts only lookups on `is_active`, the sidebar filter. Any other URL filter (`password__startswith`, `is_superuser__exact`, `username__startswith`, `progress__score__gte`, …) raises `DisallowedModelAdminLookup` and returns **400** on both the Joiners list and the CSV export. The export is protected too, because it builds its queryset through the same changelist.
- Verified live with the superuser: no params, search `?q=`, sort `?o=`, `?is_active__exact=1/0`, `?_facets=True` and pagination all return 200 on the list and the export; the probe lookups return 400. Tests 43/43 (new `test_only_sidebar_filter_lookups_allowed`).
- Trade-off: hand-typed URL filters such as `?username__startswith=` no longer work on Joiners. Use the search box, which covers username, name and email.
- Correction to SEC-014: `/admin/auth/user/?password__startswith=pbkdf2` already returns 400 on Django 5.2.4 (stock `UserAdmin` blocks it), so the earlier "same lookup works on Users admin" note is out of date. With this fix, no admin list accepts the hash probe.

## SEC-030 fix (Joiners lookup allowlist): security check (2026-09-15)

SEC-033: allowlist bypass attempts
Verdict: ✅ Correct
Action Needed: None. Probed as superuser on the Joiners list and the CSV export (rolled back):
- **400**: `password__startswith`, `PASSWORD__startswith` (case), `password=` (bare field), `%70assword__startswith` (URL-encoded), `progress__user__password__startswith` (reverse relation), `groups__name`, `_to_field=password&_popup=1`, and the `export_as_csv` action POSTed to `?password__startswith=…`.
- **302 to `?e=1`** (IncorrectLookupParameters, SEC-013 path, no data): `is_active__password__startswith`, `is_active__exact__password`, `is_active___exact`. A boolean can't be traversed, so no relation can be reached through the `is_active` prefix.
- **200** (harmless, boolean only): `is_active__in`, `is_active__isnull`, `is_active__regex`, `_to_field=id`, `q=pbkdf2` (search covers only username, name and email: 0 rows), `o=99`, `e=1`, `all=`.
- Access: anonymous → login 302, joiner → login 302, staff without Joiner permissions → 403, all before the lookup check.

SEC-034: no hash oracle left
Verdict: ✅ Correct
Action Needed: None. With `DEBUG=False`, `?password__startswith=<lily's real 15-char prefix>` and `?password__startswith=zzzz` return byte-identical 400 bodies on both the list and the export. The lookup is rejected before any query runs. (With `DEBUG=True` the bodies differ only in debug-page request details, not in anything that depends on the hash; see SEC-035.)

SEC-035: live stack runs `DJANGO_DEBUG=True` (pre-existing operator config)
Verdict: ✅ Correct (fixed 2026-09-15 via option b, was ⚠️ Pending)
Action Needed: `.env` has `DJANGO_DEBUG=True`, and `DJANGO_CSRF_TRUSTED_ORIGINS` includes `https://onboard.mymaples.com`. Verified via nginx: **anonymous** `GET http://localhost:8080/nope-xyz/` returns Django's debug 404, which lists every URL pattern. Staff-reachable errors (e.g. the new 400) render the full traceback and settings page; Django masks names containing SECRET/PASSWORD/KEY/TOKEN, but paths, installed apps and request META are shown. It is also set because `SESSION_COOKIE_SECURE`/`CSRF_COOKIE_SECURE = not DEBUG` break login over plain-http LAN (see the LAN/CSRF note in STATUS).
- [ ] SEC-035a (still applies once TLS is in front: set `DJANGO_HTTPS=True`) when served over HTTPS (Cloudflare → `onboard.mymaples.com`): set `DJANGO_DEBUG=False` and `docker compose up -d`. HSTS, SSL redirect and Secure cookies then turn on (T5.1).
- [x] SEC-035b if plain-http LAN access must keep working: instead of `DEBUG=True`, add a separate env flag for Secure cookies and SSL redirect (e.g. `DJANGO_SECURE_COOKIES=False`) so DEBUG can stay off. This is a code change; confirm with the user first.

Gate: **PASS** for the SEC-030 fix, no vulnerabilities in the code. SEC-035 is a deployment setting to change before public exposure.

## SEC-035 fix, option b (2026-09-15)

- Code: `settings.py` has a new `DJANGO_HTTPS` switch that controls `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_SSL_REDIRECT` and HSTS, which were previously tied to `not DEBUG`. It fails secure: unset or any value other than `false` means on (verified: `DJANGO_HTTPS=bogus` → Secure cookies + SSL redirect on). `.env.example` adds `DJANGO_HTTPS=True`. README config table, LAN example, production step 2 and troubleshooting now say to keep `DJANGO_DEBUG=False` and use `DJANGO_HTTPS=False` only for a plain-http pilot.
- Live `.env` (operator file, gitignored; backup taken first): `DJANGO_DEBUG=False`, `DJANGO_HTTPS=False`. The web container was rebuilt and is healthy.
- Verified via nginx `:8080`: anonymous 404 is the plain page (no URL patterns); `/login/` 200 with a non-Secure `csrftoken`; the login POST passes CSRF over http; hashed static CSS 200 (whitenoise manifest); `/admin/login/` 200; no HSTS or https redirect over http, as intended. With `DJANGO_HTTPS=True`: Secure cookies, SSL redirect and HSTS 31536000 are all on, and `check --deploy` shows only W009. Tests 43/43 with DEBUG off.
- Remaining when TLS goes live on `onboard.mymaples.com`: set `DJANGO_HTTPS=True` (SEC-035a). While `False`, the https domain (if reachable) also gets non-Secure cookies and no HSTS.

SEC-036: live `DJANGO_SECRET_KEY` is weak (W009)
Verdict: ⚠️ Pending (operator config)
Action Needed: `check --deploy` on the live `.env` flags W009. The key is 27 characters (Django wants ≥ 50 random), not the placeholder. It signs sessions, CSRF tokens and password-reset links; a short key is brute-forceable offline from any signed value.
- [ ] SEC-036a generate one with `docker compose run --rm web python -c "from django.core.management.utils import get_random_secret_key as g; print(g())"`, put it in `.env`, then run `docker compose up -d`. Side effect: every joiner and admin is logged out once, and outstanding password-reset links stop working.

## QA check — XSS + CSRF (2026-10-07)

Scope: all joiner templates, admin customisations (`format_html`, custom views, widget, change list/form overrides), `Material.url` → `iframe src`, uploaded-file serving via `/media/`, CSRF wiring incl. `SplitSessionMiddleware`. Verified on the live stack (`:8001`, `DJANGO_DEBUG=False`, `DJANGO_HTTPS=False`) with ad-hoc probes inside a rolled-back transaction (no test files added; 0 probe rows left behind).

SEC-037: stored XSS via HR/admin-entered text (title, question, choice, user name)
Verdict: ✅ Correct
Action Needed: none. Payload `<script>…</script>"'><img onerror=…>{{7*7}}${7*7}` in material title, question, choice and joiner first name rendered escaped on checklist, material, quiz, admin joiner list/change, material list and quiz change (all 200). No `|safe`, `mark_safe` or `autoescape off` in the codebase. Admin HTML uses `format_html`/`format_html_join` only. No server data sits inside Alpine `x-*`/`@*` expressions (where HTML escaping would not protect). The only JS-context value (`file_url` in the PDF.js module) uses `escapejs`.

SEC-038: `javascript:`/`data:` URL in Link/Video `url` → iframe XSS
Verdict: ✅ Correct
Action Needed: none. `URLField` rejects `javascript:`, `JaVaScRiPt:`, leading-space `javascript:`, `data:text/html` and `vbscript:`. `embeddable()` only rewrites to `https://www.youtube.com/embed/<id>`.

SEC-039: XSS via uploaded files and `/media/` responses
Verdict: ✅ Correct
Action Needed: none. SEC-020 overrides still apply (PDF → `application/pdf`, image → magic-checked JPEG/PNG type, video/other → `attachment`). A MinIO error page with `<script>` in the key/query comes back as `application/xml` with the input XML-escaped, plus `nosniff`.

SEC-040: CSRF coverage on every state-changing endpoint
Verdict: ✅ Correct
Action Needed: none. With no token or a wrong token, POST returns 403 on `mark_complete`, quiz submit, `/logout/`, `/login/`, `/admin/login/`, admin `remove-file`, admin change form and admin bulk action. Cross-origin POST through nginx with a valid token but `Origin: http://evil.example` → 403; same-origin → 200. `CSRF_TRUSTED_ORIGINS` is an explicit list (no wildcard). `sessionid` and `admin_sessionid` are both `HttpOnly; SameSite=Lax`, and admin is path-scoped to `/admin/`. Export CSV GETs are read-only. Logout is POST-only.

SEC-041: no Content-Security-Policy header (defence in depth)
Verdict: ⚠️ Pending (not exploitable today, no XSS found)
Action Needed: nothing would limit the damage if an escaping bug were ever introduced. A strict CSP currently clashes with: inline `<script>` (checklist, login, material), inline `onload`/`onerror` attributes, inline `<style>`/`style=`, and the standard Alpine build (needs `'unsafe-eval'`). Needs user confirmation (new element):
- [x] SEC-041a (low effort, no breakage) add a header in nginx `location /`: `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`. Leave `frame-src` open, because Link materials embed any HR URL.
- [ ] SEC-041b (larger, optional) full `script-src 'self'`: move inline scripts to static files, replace `onload=`/`onerror=` flags, and switch to the `@alpinejs/csp` build.

SEC-042: Link / URL-video `<iframe>` is not sandboxed
Verdict: ⚠️ Pending (low; URL is staff-entered)
Action Needed: a third-party page embedded as a Link runs unsandboxed, so it can open popups and, after a user click, navigate the joiner's top window (for example to a fake login page). Needs user confirmation:
- [x] SEC-042a add `sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"` to the iframe in `material.html` (no `allow-top-navigation`). Then re-check that YouTube embeds and fullscreen still work.

SEC-043: `GET /material/<id>/` changes state (creates progress, Not started → Viewed)
Verdict: ✅ Accepted (user decision 2026-10-07, finalize.md D17)
Action Needed: `SameSite=Lax` sends the session on a cross-site top-level GET, so a link can mark a material "Viewed" for a logged-in joiner. Impact is minimal: "Viewed" is not completion (completion needs POST + CSRF token or a passed quiz), and the joiner sees the material open. This is by design (P3/P5: progress is created on first view).
- [x] SEC-043a accepted. Option kept for reference: accept and record it as a decision, or move the view-tracking into a POST fired by the page.

Carry-forward (unchanged): SEC-035a, cookies are not `Secure` while `DJANGO_HTTPS=False` (http LAN); SEC-036a, rotate the weak `DJANGO_SECRET_KEY` (it signs session data).

Gate: **PASS**. No exploitable XSS or CSRF. Three hardening items are pending user decision (SEC-041/042/043), none blocking.

## SEC-041a / SEC-042a fixes + SEC-043 accepted (2026-10-07)

- SEC-041a ✅ `nginx/default.conf.template` `location /` now sends `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'` (`always`, so 4xx/5xx get it too). Verified via `:8001` on `/login/`, `/admin/login/`, `/`, and the 404 page; not added on `/media/`. Login POST still works under `form-action 'self'`. SEC-041 stays ⚠️ for the optional 041b (`script-src`).
- SEC-042a ✅ Link/URL-video iframe in `material.html` now has `sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"`. Verified in Chromium: a YouTube Link material still plays (player present, no error) and Mark complete unlocks on load; a sandboxed frame calling `top.location=` → `SecurityError`, and the page stays put. Caveat: `allow-scripts` + `allow-same-origin` only protects cross-origin embeds. A Link that points at this app's own origin would not be confined, so Link URLs should be external (staff-entered).
- SEC-043 ✅ accepted by the user (finalize.md D17).
- Tests pass, `web` rebuilt, `nginx` recreated (`nginx -t` ok). The temporary browser-check joiner was deleted (0 rows left).

Gate: **PASS**. Open: SEC-041b (optional), carry-forward SEC-035a / SEC-036a.

## Phase 7 gate — multi-country isolation (2026-10-12)

Scope: T7.1–T7.5. Four instances on one host and **one origin** (`/`, `/vn/`, `/th/`, `/id/`), shared Postgres/MinIO/nginx. Probed live through nginx `:8001`; the probe rows were deleted afterwards.

SEC-044: database isolation between countries
Verdict: ✅ Correct
Action Needed: None. Each country has its own role `onboard_<cc>` (NOSUPERUSER/NOCREATEDB/NOCREATEROLE) that owns only `onboard_<cc>`, and CONNECT is revoked from PUBLIC on every database. Verified: the web-vn role is refused on `onboard`, `onboard_th` and `postgres`. Database *names* are still visible in `pg_database`, which is accepted (no data).

SEC-045: object-store isolation between countries
Verdict: ✅ Correct
Action Needed: None. Each `onboard-<cc>` MinIO user has a policy covering only its own bucket (Get/Put/Delete object, List/Location bucket). Verified: the VN key lists `onboard-vn`, and gets AccessDenied on `onboard-media` and `onboard-th` and on CreateBucket. A Malaysia presign replayed under `/vn/media/` → 403 (signature is bound to its bucket path). A VN presign under `/media/` or `/th/media/` → 403. Unsigned → 403. Traversal (`../`, `%2e%2e`, `..%2f`) → 404.

SEC-046: session / CSRF cookie separation on a shared origin
Verdict: ✅ Correct
Action Needed: None. Each instance's cookies have its own names (`sessionid_vn`, `csrftoken_vn`, `django_language_vn`, `admin_sessionid_vn`) and are scoped to `Path=/vn/` (admin `/vn/admin/`). Malaysia keeps Django's defaults, so live sessions survived the deploy. Malaysia's `Path=/` cookies do reach `/vn/`, but the VN instance ignores them by name. Verified: a VN session → 200 on `/vn/`, and 302 to login on `/` and `/th/`.

SEC-047: all countries share one browser origin
Verdict: ⚠️ Pending (accepted for the temporary single-domain setup, user decision 2026-10-12)
Action Needed: Cookie `Path` is not a security boundary between same-origin pages. Script running in one country's pages (an XSS) could `fetch()` another country's pages and admin with the victim's cookies, and `localStorage` is shared. That's why separate *names* (SEC-046) were needed and why the congrats popup key is per prefix. Mitigations in place: the XSS probes in this file pass, CSP is on every path, all cookies are HttpOnly, and one codebase serves every country. **SEC-047a** — when the temporary single-domain (Caddy) setup ends, move to one hostname per country (`onboard-vn.<domain>` etc.). That needs only env changes plus an nginx `server_name` per host; no code changes.

SEC-048: Malaysia's instance still holds root credentials
Verdict: ⚠️ Pending
Action Needed: `web` (Malaysia) still uses the Postgres superuser and MinIO root keys (D2 / SEC-004), so a compromise of Malaysia reaches every country's data. Isolation only works in one direction. **SEC-048a** — give Malaysia a scoped DB role and a bucket-scoped MinIO user the same way as the other countries. This is now cheap: settings already read `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY`, and the runbook is in README "Add another country". Do it with `DATABASE_URL` pointing at a role that owns `onboard` (needs `ALTER DATABASE onboard OWNER TO onboard_my` + table ownership), in a maintenance window.

SEC-049: language switch (`/<cc>/i18n/setlang/`) and language cookie
Verdict: ✅ Correct
Action Needed: None. The switch is POST-only with a CSRF token (403 without one), and an off-site `next` is replaced by the instance root. The cookie value is checked against `LANGUAGES`, and a forged value falls back to the instance language. The cookie is HttpOnly and Lax (Secure when `DJANGO_HTTPS`). An unsupported `DJANGO_LANGUAGE_CODE` or `DJANGO_URL_PREFIX` stops startup (`ImproperlyConfigured`).

SEC-050: translated strings are emitted unescaped
Verdict: ✅ Correct (documented)
Action Needed: None in code. `{% translate "literal" %}` output is trusted, the same as the template it came from (that's how `<em>` survives in "Your onboarding <em>checklist</em>"). Variables inside `{% blocktranslate %}` are still escaped (verified: `<b>` → `&lt;b&gt;`). So `.po` files are code: native-speaker edits must come back through a commit and review, never be dropped into the image directly.

SEC-051: per-country secret handling
Verdict: ⚠️ Pending (minor)
Action Needed: `env/<cc>.env` files are mode 600 and gitignored, and the per-country containers get no root credentials. **SEC-051a** — the README runbook `echo`es the new DB/MinIO secrets to the terminal and passes the MinIO secret as a `docker exec -e` value, which shows briefly in the host process list. Acceptable on a single-admin host; clear scrollback after use.

Carry-forward: SEC-035a (all four instances run `DJANGO_HTTPS=False` on the LAN pilot; flip in **every** env file at go-live), SEC-036a, SEC-041b.

Gate: **PASS**. Countries are isolated from each other at the database, object store and cookie level. Open, none blocking: SEC-047a (per-country hostnames when the temporary single-domain setup ends), SEC-048a (scope Malaysia's credentials), SEC-051a.

## QA check — staff accounts on the frontend login (`d2a224d`, 2026-11-23)

Scope: `JoinerLoginForm` staff block removed; `/login/` is Django's default `LoginView`. Verified live on `web` in a rolled-back transaction (superuser + inactive staff fixtures).

SEC-052: frontend session never grants admin access
Verdict: ✅ Correct
Action Needed: None. Superuser signed in at `/login/` gets only `sessionid` (path `/`); `GET /admin/` → 302 `/admin/login/`. `SplitSessionMiddleware` strips the frontend cookie on `/admin/` paths; admin login sets `admin_sessionid` scoped to `/admin/`. T6.6 isolation holds for staff.

SEC-053: default `LoginView` keeps the account checks
Verdict: ✅ Correct
Action Needed: None. Inactive staff (`is_active=False`) rejected (re-rendered, no session). Off-site `?next=https://evil.test/` → `/` (`url_has_allowed_host_and_scheme`). Session key rotated on login (Django default). CSRF on the form unchanged.

SEC-054: staff passwords now also accepted at `/login/`
Verdict: ⚠️ Pending (accepted, no new exposure)
Action Needed: None in code. Superuser credentials could already be guessed at `/admin/login/` with the same (absent) throttle, so attack surface is unchanged — still covered by **SEC-006** (Cloudflare Access / login throttle at go-live). **SEC-054a** — superuser passwords are now typed into a frontend page, whose CSP has no `script-src` yet (SEC-041b: inline + Alpine eval); the login page renders no HR/joiner content, so skimming risk is low. Revisit together with SEC-041b.

Gate: **PASS**. No blocker. Open: SEC-054a (tied to SEC-041b), SEC-006 carry-forward.

SEC-055: StaffFilter vs SEC-030 lookup allowlist
Verdict: ✅ Correct
Action Needed: None. `lookup_allowed` now permits `is_active` + `staff` only; `?password__startswith=` / `?is_superuser__exact=` still 400 (test green). Exporting staff rows (`?staff=include|only`) still requires `view_joinerprogress` (SEC-012); unknown `staff` values fall back to joiners-only. Joiner page for a staff user stays view-only with restricted fields (SEC-028).

## QA check — Security after Phase 7 removal (`1e8dd4f`, 2026-11-23)

Scope: revert of 0f531e6 + 5640690 (country instances + i18n) and the live teardown. Verified live through nginx `:8001` and on `web` with the Django test client in a rolled-back transaction; one throwaway MinIO object written and deleted. No test files added.

SEC-056: country routes and i18n endpoint are gone
Verdict: ✅ Correct
Action Needed: None. `/vn/ /th/ /id/`, `/vn`, `/vn/media/x`, `/vn/admin/`, `/onboard-vn/`, `/i18n/setlang/` (GET + POST) → 404. No `LocaleMiddleware`, no `FORCE_SCRIPT_NAME`, no `locale/` dir in the image; `Accept-Language: vi` still renders `lang="en"`.

SEC-057: session / CSRF / admin cookie split after cookie names went back to defaults
Verdict: ✅ Correct
Action Needed: None. `sessionid` Path=/ HttpOnly Lax; `admin_sessionid` Path=/admin/ HttpOnly; frontend session on `/admin/` → 302 admin login; admin session on `/` → 302 login (T6.6/SEC-052 hold). `?next=https://evil.test/` → `/`. Login and joiner POST without token → 403. `LOGIN_REDIRECT_URL="/"`, `DEBUG=False`.

SEC-058: presign + `/media/` proxy on the single bucket
Verdict: ✅ Correct
Action Needed: None. Presign is `/media/<key>` (no bucket in path, 900 s). End-to-end via nginx: signed 200 + `nosniff`; tampered signature, unsigned, and same signature on another key → 403. `/media/` listing 403; `..`/`%2e%2e` traversal 404. Bucket `onboard-media` anonymous access `private`.

SEC-059: country credentials fully removed
Verdict: ✅ Correct
Action Needed: None. Postgres: only role `onboard`, no objects owned by any `onboard_<cc>` role. MinIO: no users, no service accounts, country policies removed. `env/` deleted; `env/*.env` never committed (git history clean); no copies under `~`. `.env` stays mode 600.

SEC-060: Postgres `CONNECT` back to PUBLIC default on this host
Verdict: ✅ Correct (SEC-060a done 2026-11-23: revoked live, `datacl` PUBLIC = TEMP only; README restore step 4 re-applies it)
Action Needed: `datacl` of `onboard` / `postgres` is default (PUBLIC may CONNECT). Harmless now: `onboard` is the only role. The Phase 7 revoke existed for cross-country isolation. **SEC-060a** (optional, needs user OK): `REVOKE CONNECT ON DATABASE onboard, postgres FROM PUBLIC` as defence in depth, plus a README backup/restore line.

SEC-061: `web` back on root Postgres + MinIO credentials
Verdict: ⚠️ Pending (accepted design, SEC-004/D2)
Action Needed: None now. `web` env holds `POSTGRES_PASSWORD`, `MINIO_ROOT_USER/PASSWORD` as before Phase 7. Scoped keys were only wired for countries; **SEC-048a** (scope Malaysia's creds) stays open as a hardening option. SEC-047a, SEC-051a, COM-035a/036a no longer apply.

SEC-062: stale `:8080` in nginx comment
Verdict: ✅ Correct (SEC-062a done 2026-11-23: comment now `:8001`)
Action Needed: **SEC-062a** — `nginx/default.conf.template` SEC-017 comment says "direct :8080 client"; host port is `8001`. Comment-only.

Out of scope, noted: host `0.0.0.0:8000` is another Compose project (`dimension_check`), host `127.0.0.1:5432` is a host Postgres — neither belongs to onboard.

Carry-forward: SEC-006 (login throttle / Cloudflare Access at go-live), SEC-035a (`DJANGO_HTTPS=False` — now only `.env`), SEC-036a, SEC-041b / SEC-054a (strict `script-src`), SEC-048a.

Gate: **PASS**. No blocker. SEC-060a + SEC-062a fixed; open: carry-forwards above.

## QA check — T6.19 topbar profile (2026-12-03)

SEC-063: topbar name/email/initials output escaping
Verdict: ✅ Correct
Action Needed: None. `_topbar.html` prints `first_name`, `last_name`, `get_full_name`, `get_username` and `email` through Django autoescape only (no `|safe`, no `mark_safe`, no inline JS or attributes built from them). `test_topbar_shows_avatar_name_email` stores `<script>x</script>` as a last name and confirms it renders escaped in both the name and the initials (`A&lt;`).

SEC-064: data exposure and new surface
Verdict: ✅ Correct
Action Needed: None. The topbar shows only the logged-in user's own name and email, from `request.user` (no lookup by id, no other user's data). No new view, URL, model, migration, upload, dependency or external request (initials avatar, no Gravatar). CSP/nginx unchanged.

Gate: **PASS**.

## Phase 8 audit gate — vanilla JS + Tailwind build (2026-12-03)

SEC-065: Tailwind CLI supply chain
Verdict: ✅ Correct
Action Needed: None. `web/Dockerfile` stage `css` fetches `tailwindcss-linux-x64` **v4.3.5** with `ADD --checksum=sha256:e47695ce…d6cc`; the hash matches the release's `sha256sums.txt` and the GitHub asset digest. A tampered or changed binary fails the build. The binary stays in the build stage, and only the compiled `app.css` is copied into the runtime image. To bump it, change both ARGs together.

SEC-066: strict `script-src` (closes SEC-041b / SEC-054a)
Verdict: ✅ Correct
Action Needed: None. nginx CSP is now `script-src 'self'; worker-src 'self'` plus the SEC-041a set. Alpine and htmx are removed, every inline `<script>` and `on*=` handler moved to `static/js/{material,checklist,login}.js`, and PDF.js runs with `isEvalSupported:false`. Django admin has no inline scripts. Headless Chromium on login, checklist, PDF material and admin login showed **0 CSP violations and 0 console errors**.

SEC-067: new JS sinks
Verdict: ✅ Correct
Action Needed: None. `material.js` writes only `textContent`, `hidden`, `disabled` and `data-*` (no `innerHTML`). It reads URLs from server-rendered, autoescaped `data-*` attributes, so `escapejs` is no longer needed. The dynamic `import()` of PDF.js is also limited by `script-src 'self'`. Capture listeners act only on `[data-gate]` elements.

SEC-068: `style-src` still open
Verdict: ⚠️ Pending
Action Needed: **SEC-068a** — templates still carry inline `style=""` attributes. Add `style-src 'self'` once the Tailwind Plus restyle has replaced them. Low risk, because there is no script execution path.

SEC-069: no-JS Mark complete
Verdict: ✅ Correct (behaviour change, noted)
Action Needed: None. The button is now server-rendered `disabled`. Before, a joiner without JS got an enabled button, because Alpine never bound `:disabled`. The gate stays client-side UX only (D8), and the server rules are unchanged.

Gate: **PASS**. Open: SEC-068a, plus carry-forwards SEC-006, SEC-035a, SEC-036a, SEC-048a.

## T9.1 audit gate — login restyle, theme A (2026-12-03)

SEC-070: login form and CSRF unchanged
Verdict: ✅ Correct
Action Needed: None. The change is template + CSS only. The form still posts to Django's `LoginView` with `{% csrf_token %}`. `#login-form` and `login.js` are unchanged, and `next` is still read by `LoginView` from the query string. Live: GET `/login/` 200 with token; a bad login returns 200 with the generic Django error (no username enumeration), auto-escaped inside the `role="alert"` tag.

SEC-071: no new surface, no external resources
Verdict: ✅ Correct
Action Needed: None. No new views, inputs, endpoints or JS. Icons are inline SVG and fonts stay vendored, so the rendered page has 0 `http(s)://` references. CSP header unchanged (`script-src 'self'` …).

SEC-072: SEC-068a progress
Verdict: ⚠️ Pending
Action Needed: **SEC-068a** — `login.html` now has 0 inline `style=""` attributes. Still left: checklist 12, material 10, result 10, quiz 7, `_topbar` 2. Add `style-src 'self'` once those screens are restyled.

Gate: **PASS**. Open: SEC-068a (other screens).

## T9.4 audit gate — top bar restyle, theme A "Brand Band" (2026-12-03)

SEC-073: log out and user data in the bar
Verdict: ✅ Correct
Action Needed: None. Log out is still a POST `<form>` to `{% url 'logout' %}` with `{% csrf_token %}` (CSP `form-action 'self'`). Name, email and initials are autoescaped with no `|safe`. The T6.19 test still passes with `<script>` in the last name, and the extended test checks the POST action and `aria-label`.

SEC-074: no new surface, no external resources
Verdict: ✅ Correct
Action Needed: None. Template + CSS only, plus one line in `checklist.js`: the ribbon container is appended to `.pill` instead of the bar. It is the same element built with `createElement`, so there is no new `innerHTML` sink. No new views, inputs or endpoints. The rendered checklist has 0 `http(s)://` references. Headers are unchanged: CSP `script-src 'self'` …, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`.

SEC-075: SEC-068a progress
Verdict: ⚠️ Pending
Action Needed: **SEC-068a** — `_topbar.html` drops from 2 inline `style=""` to 1: the log-out form's `margin:0` is now the `m-0` class. The remaining one is the pill fill's `--p` custom property, the same as before. It needs a different approach (for example a fixed set of width classes) before `style-src 'self'` can be added. Still left: checklist 12, material 10, result 10, quiz 7.

Gate: **PASS**. Open: SEC-068a (other screens + pill fill).

## T9.6 audit gate — top bar progress → bottom centre, style B "Edge Rail + Chip" (2026-12-03)

SEC-076: template data in the new markup
Verdict: ✅ Correct
Action Needed: None. The only value in an attribute is `--p:{{ topbar.ratio|stringformat:'.3f' }}` on `<header>`: a server-computed float formatted as digits, not user-controlled, and autoescaped. The counts are integers. Name, email and initials are unchanged and still autoescaped (T6.19 `<script>` test passes). Log out is still a POST form with `{% csrf_token %}` (test asserts the action and `aria-label`).

SEC-077: no new surface, no external resources
Verdict: ✅ Correct
Action Needed: None. Template + CSS, plus 3 lines in `checklist.js`: the ribbon anchor moves from `.pill` to `.chip`, and the ribbons are placed with `left: calc(50% ± n px)` and spread to both sides. The values are random numbers, set through `style.setProperty`/`style.left`, the same as before. No new `innerHTML` sink, no new views, inputs, requests or URLs. CSP unchanged (`script-src 'self'`).

SEC-078: SEC-068a progress
Verdict: ⚠️ Pending
Action Needed: **SEC-068a**: `_topbar.html` still has exactly 1 inline `style=""`. The `--p` custom property moved from the pill fill span to `<header>`, where the rail and the ring both inherit it. No change in count. Still blocks `style-src 'self'` together with the other screens.

Gate: **PASS**. Open: SEC-068a (carry-forward).

## T9.8 audit gate — checklist theme B "Banner + Row Cards" (T9.7, 2026-12-03)

SEC-079: template output
Verdict: ✅ Correct
Action Needed: None. `material.title`, `chapter.name` and `get_type_display` are autoescaped (no `|safe`, no `autoescape off`). Links come from `{% url 'material' material.id %}` (integer pk). The class names come from `material.type`, which is a model choice. Locked items render no link, and the server-side gate (T6.5, `LockedMaterialTests`) is unchanged; the test now also asserts that a locked material's URL is not on the page.

SEC-080: no new surface
Verdict: ✅ Correct
Action Needed: None. Template + CSS only. No view, model, form, URL, JS or request changes. `checklist.js` is untouched (congrats `<dialog>` keeps its id and `data-key`). No external resources. CSP unchanged.

SEC-081: SEC-068a progress
Verdict: ⚠️ Pending
Action Needed: **SEC-068a**: `checklist.html` goes from 12 inline `style=""` attributes to 0 (congrats dialog styles moved to `#congrats` rules). A test asserts that the rendered checklist has exactly 1 inline style: the top bar's `--p`. Still left: material 10, result 10, quiz 7, `_topbar` 1.

Gate: **PASS**. Open: SEC-068a (carry-forward).

## T9.10 audit gate — top bar: brand removed, profile on the left (T9.9, 2026-12-03)

SEC-082: template output
Verdict: ✅ Correct
Action Needed: None. Only the order of existing markup changed. Name, email and initials are still autoescaped (the T6.19 `<script>` test passes). The removed brand link was a static `{% url 'home' %}`. Log out is still a POST form with `{% csrf_token %}` (test asserts the action, `aria-label` and order). The verification renders used in-memory user overrides only, with no login, session or `last_login` writes.

SEC-083: no new surface; SEC-068a
Verdict: ⚠️ Pending
Action Needed: None for T9.9: template + CSS only, dead `.topbar .brand/.mark/.word` CSS removed, no JS, view, URL or external resource changes, CSP unchanged. **SEC-068a** carry-forward: `_topbar.html` still has 1 inline style (`--p`). Material, result and quiz pages remain.

Gate: **PASS**. Open: SEC-068a (carry-forward).

---

## T9.12 audit gate: T9.11 material page theme B "Banner + Floating Dock" (2026-12-03)

SEC-084: output escaping and new template data
Verdict: ✅ Correct
Action Needed: None. New output is `material.chapter` (int), `material.get_chapter_display` (fixed choices) and `material.get_type_display`, all autoescaped. `material.title` still reaches the page only through autoescaped text and attributes (`<h1>`, `aria-label`, `title`). No `|safe`, `autoescape off` or `mark_safe`. 0 inline `style=""` in `material.html`; the page has 1 in total (the top bar's `--p`, SEC-068a).

SEC-085: viewer and form unchanged where it matters
Verdict: ✅ Correct
Action Needed: None. The diff leaves the iframe `sandbox` (no `allow-top-navigation`, SEC-042), `referrerpolicy`, the `data-src` / `data-pdfjs` attribute escaping, the image `alt`, and the presigned `file_url` (SEC-020 forced types) as they were. Mark complete is still a POST with `{% csrf_token %}` to the same URL, and the server checks are unchanged (BUS-005 progress row, quiz materials 404). The quiz and "Back to checklist" links use `{% url %}`. No external URLs.

SEC-086: material.js changes, CSP
Verdict: ✅ Correct
Action Needed: None. New code only toggles `hidden` on two server-rendered elements and sets `aria-describedby` to one of three constant ids. No `innerHTML`, no string-built markup, no new event source. The PDF failure path still writes with `textContent` only. Live check with the production CSP (`script-src 'self'`): 0 violations from the page. The "File unavailable" state keeps Mark complete disabled. That is stricter than before, but the gate is still client-side only (BUS-006, unchanged).

Gate: **PASS**. Open: SEC-068a (quiz, result, `_topbar`), carry-forward.

---

## T9.14 audit gate: T9.13 page background theme A "Horizon Band" (2026-12-03)

SEC-087: new surface
Verdict: ✅ Correct
Action Needed: None. CSS only: two pseudo-elements on `body` using existing tokens. No new markup, template data, URL, `url()`, font, image or external request. Templates lost markup (5 `.bgshape`, `#spot`) and gained none; no `|safe`, `autoescape off` or `mark_safe` touched.

SEC-088: JavaScript and CSP
Verdict: ✅ Correct
Action Needed: None. `checklist.js` only lost code: the global `pointermove` handler that wrote `--mx/--my` into `body.style` on every move is gone. The rest (congrats dialog, ribbon burst) is unchanged. The live CSP header is unchanged (`script-src 'self'; worker-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`). `checklist.html` has 0 inline `style=""`; SEC-068a is unchanged (quiz, result, `_topbar`).

SEC-089: build output
Verdict: ✅ Correct
Action Needed: None. The rebuilt `app.css` contains the band and no `bgshape` / `#spot` / `bgfloat` / `radial-gradient` rules. Tailwind adds a plain `var(--primary)` fallback before the `color-mix()` band fill; browsers without `color-mix()` (pre-2023) would show a solid teal band, a cosmetic-only issue, accepted. Tests 46/46 (checklist test extended: no `bgshape`, no `id="spot"`).

Gate: **PASS**. Open: SEC-068a (quiz, result, `_topbar`), carry-forward.

---

## T9.17 audit gate: T9.15 Firefox chip ring + T9.16 top bar overhang (2026-12-03)

SEC-090: change surface
Verdict: ✅ Correct
Action Needed: None. CSS only, 3 declarations in `assets/tailwind.css` (two `px` units, one `html{overflow-x:clip}`). No template, JS, URL, header or data change. The CSP is unchanged. `overflow-x:clip` can't hide or overlay content from another origin (no iframe or positioning change), and the `#login-loading` overlay and `<dialog>` still render above the page (fixed and top layer are not clipped). Tests 46/46.

Gate: **PASS**. Open: SEC-068a (quiz, result, `_topbar`), carry-forward.
