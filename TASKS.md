# TASKS

Derived from `finalize.md` (P1–P15). One phase = one audit gate. Phase 0 is scaffold only.
Status legend: ☐ todo · ◐ in-progress · ✅ done · 🚫 blocked. Assignee: `cc` (Claude Code) unless noted.

---

## Phase 0 — Scaffold (make the stack boot) — ✅ DONE
Goal: `docker compose up --build` serves an app on `http://localhost` with migrate + collectstatic + gunicorn green. No features yet.
Verified: web healthy (migrate ✅ collectstatic ✅ 130 files, ensure_bucket ✅ `onboard-media` created, gunicorn up); home 200 "Scaffold is live", admin 200, static/vendor 200; `ALLOWED_HOSTS` correctly 400s bad Host. nginx blocked only by host :80 in use (environment, not code).

- ✅ **T0.1** `web/Dockerfile` — python:3.12-slim, curl, install `requirements.txt`, ENTRYPOINT `entrypoint.sh`. (P15)
- ✅ **T0.2** `requirements.txt` pinned `==` — Django 5.2.4, gunicorn, psycopg[binary], dj-database-url, django-storages[s3], boto3, whitenoise. (P1, P15)
- ✅ **T0.3** `onboard/` project + `core/` app hand-scaffolded (settings/urls/wsgi + apps/models/admin/views/urls/migrations). (P3)
- ✅ **T0.4** `settings.py` env-driven — DATABASE_URL, DJANGO_DEBUG, SECRET_KEY (required), ALLOWED_HOSTS, whitenoise middleware + ManifestStaticFilesStorage, security keys (P12). No hardcoded secrets. (P8, P12)
- ✅ **T0.5** `entrypoint.sh` — `ensure_bucket` mgmt command then `exec "$@"` (compose runs migrate→collectstatic→gunicorn). Idempotent bucket via boto3 head/create. (P11)
- ✅ **T0.6** `nginx/default.conf` — `/media/` → `minio:9000/onboard-media/`, `/` → `web:8000` with X-Forwarded-Proto; whitenoise handles `/static/`. (P2, P8)
- ✅ **T0.7** `base.html` + `home.html`, vendored `htmx.min.js`/`alpine.min.js`, `hx-headers` CSRF on `<body>`. **Deviation:** hand-written `app.css` from DESIGN.md instead of Tailwind — keeps runtime fully offline (Play CDN would break that); less code, no build step. (P7, P9)
- ✅ **T0.8** `web/.dockerignore`, `web` healthcheck (curl `/admin/login/`), `.env.example` gained `MINIO_BUCKET` + `DJANGO_CSRF_TRUSTED_ORIGINS`.

**Gate:** run audit check (Security + Code Quality) before Phase 1. ⬅ NEXT

---

## Phase 1 — Data model + admin — ✅ DONE
Goal: HR/IT can manage content in Django admin. (P3, P4, P5, P6)
Verified: `makemigrations` → `0001_initial` (all 5 models); fresh DB `migrate` OK; `manage.py check` 0 issues.

- ✅ **T1.1** Models in `core/models.py`: Material, Quiz (1:1, pass_mark 80), Question/Choice (single-correct MVP, documented), JoinerProgress (unique (user, material), nullable score/passed/submitted_at/completed_at). (P4, P5, P6)
- ✅ **T1.2** Admin — MaterialAdmin (+QuizInline), QuizAdmin (+QuestionInline), QuestionAdmin (+ChoiceInline), JoinerProgressAdmin read-only (`has_add_permission=False`, all fields readonly). Joiners `is_staff=False` → no admin access (Django default). (P13 CSV export hook deferred to Phase 4.)
- ✅ **T1.3** `core/migrations/0001_initial.py` committed. Fresh DB migrates clean.
  - Note: file generated in-container is `root`-owned on host (no sudo to chown) — cosmetic, git-trackable.

**Gate:** audit check (Code Quality + Business Logic) before Phase 2. ⬅ NEXT

---

## Phase 2 — MinIO storage + presigned URLs — ✅ DONE
Goal: uploaded files stored in MinIO, served to browser via 15-min presigned `/media` URLs only. (P1, P2, P11)
Verified (in-container): upload lands in MinIO; `storage.url()` → `http://<host>/media/<key>?X-Amz-...&X-Amz-Expires=900`; unsigned GET → **403** (private), signed GET → **200** (signature verifies). `check` 0 issues.

- ✅ **T2.1** `STORAGES.default = core.storage.MinioMediaStorage` (django-storages 1.14 `S3Storage`); `AWS_S3_ENDPOINT_URL=http://minio:9000`, bucket from `MINIO_BUCKET`, path-style, private ACL, no-overwrite. Admin FileField uploads land in MinIO, no custom upload code. (P1)
- ✅ **T2.2** `MinioMediaStorage.url()` presigns via a **public-endpoint** client (`MINIO_PUBLIC_ENDPOINT`), expiry 900s, then rewrites bucket segment → `/media/`. nginx rewrites `/media/`→`/onboard-media/` + forwards `Host $host` so the signature verifies. **Resolves SEC-001.** (P2)
- ✅ **T2.3** `ensure_bucket` idempotent; now only creates on 404/NoSuchBucket, re-raises 403/other (**resolves CODE-002**). Bucket private (unsigned 403). No manual `mc`. (P11)

**Gate:** audit check (Security — presign/expiry/private bucket) — ✅ PASS.
Re-audit 2026-07-24 (post CODE-001 nginx templating): CODE-001 bucket drift resolved (`default.conf.template` + envsubst `${MINIO_BUCKET}`, single source of truth); **SEC-008 fixed** — `NGINX_ENVSUBST_FILTER=MINIO_BUCKET` so envsubst can't blank the presign-signing `Host $host` header. Carry-forward unchanged: SEC-004 (root creds → service account, Phase 5), SEC-005 (15-min bearer URLs, accepted). See `SEC-AUDIT.md` / `CODE-AUDIT.md`.

---

## Phase 3 — Joiner flow (auth → checklist → viewer → quiz) — ✅ DONE
Goal: a joiner logs in, sees their checklist, views a material, takes a quiz, completes. (P3, P4, P5, P6, P9)
Verified (Django test client, in-container): unauth `/`→302 `/login/`; login OK; no-quiz view→completed; quiz view→viewed; fail 50%→not passed/stays viewed; retake 100%→completed; checklist shows completed badges; joiner (`is_staff=False`) `/admin/`→302. `check` 0 issues.

- ✅ **T3.1** Django built-in `LoginView`/`LogoutView` (logout POST) + `registration/login.html`, shared `_topbar.html`. `@login_required` on all three joiner views. Unauth → login redirect. (P9)
- ✅ **T3.2** `checklist` view `/` → `checklist.html`: active materials left-joined to this user's progress (dict lookup, no lazy create here); done/in-progress/not-started badges. (P3)
- ✅ **T3.3** `material_view` `/material/<id>/`: `get_or_create` progress; no-quiz → completed+completed_at; quiz + not_started → viewed. pdf `<iframe>` / video `<video controls>` `src=material.file.url` (presigned). (P5, P6)
- ✅ **T3.4** `quiz` `/material/<id>/quiz/`: GET renders radio questions; POST scores `round(correct/total*100)` from prefetched choices (no N+1), `passed = score>=pass_mark`, overwrites progress; unlimited retakes, no cooldown; empty-quiz guard →0. (P4)
- ✅ **T3.5** `result.html`: score, pass/fail, retake/back links. **Deviation:** plain POST `<form>` + `{% csrf_token %}` instead of htmx (native form is simpler; `hx-headers` still on `<body>` for future htmx). (P9)

**Gate:** audit check (Business Logic + Security) before Phase 4. ⬅ NEXT

---

## Phase 4 — HR/IT reporting — ✅ DONE
Goal: HR/IT exports progress. (P13)
Verified: `manage.py check` 0 issues in-container.

- ✅ **T4.1** Admin action "Export selected as CSV" on `JoinerProgress` — stdlib `csv` → `HttpResponse(text/csv)`, `select_related(user, material)`. Columns: joiner name (full name or username), email, material title, status, score, passed, completed_at (ISO). None → empty cell. (P13)

**Gate:** ✅ PASS — Compliance/Accessibility (`COM-AUDIT.md`) + CSV-injection (`SEC-AUDIT.md` SEC-007 fixed).

---

## Phase 5 — Hardening + docs — ✅ DONE
Goal: production security wiring + operator docs. (P10, P12, P14, P15)
Verified: `check --deploy` → only W009 (placeholder SECRET_KEY, operator value); `manage.py test core` 7/7 green.

- ✅ **T5.1** Security settings — already had CSRF_TRUSTED_ORIGINS, SECURE_PROXY_SSL_HEADER, SESSION/CSRF_COOKIE_SECURE, env ALLOWED_HOSTS, DEBUG=False default. Added prod-only (`if not DEBUG`) block: SECURE_SSL_REDIRECT + HSTS (1yr, subdomains, preload). Resolves SEC-003. (P12)
- ✅ **T5.2** `README.md` — configure `.env` table, `docker compose up --build`, `createsuperuser`, CSV export, prod notes (Cloudflare Access on `/admin/` per P14, SEC-004 service account), dev/test commands + rebuild note.
- ✅ **T5.3** `core/tests.py` — 7 tests: csv_safe (2), quiz scoring/state machine incl. BUS-003 (3), no-quiz completion (1), presign URL shape (1). No fixtures/framework bloat. `@override_settings(SECURE_SSL_REDIRECT=False)` on view tests (prod redirect vs http test client).

**Gate:** ✅ final audit PASS — 4 open items found & fixed (SEC-002 .gitignore, COM-003 local fonts, BUS-001 one-correct formset, BUS-002 pass_mark≤100). `test core` 11/11, `check --deploy` clean (W009 = placeholder key). Remaining are operator deploy steps (real secrets, git init, MinIO service account, Cloudflare Access) — no code blockers.
---

## Post-MVP — user-requested changes
Small changes requested after the 6 phases closed. Each is done + tested; no phase gate (no new attack surface beyond what the per-item audit notes cover).

- ✅ **T6.1** Material type **Link** — `Material.type` gains `link`; `url = URLField(blank=True)`, `file` now optional, `clean()` requires exactly one per type (admin-enforced), `source_url` returns the embeddable URL for links / presigned file URL otherwise. `embeddable()` (stdlib `urlparse`) rewrites `youtube.com/watch?v=` and `youtu.be/` → `/embed/<id>`. Rendered in a same-tab `<iframe>` that unlocks **Mark complete** on `load`; `referrerpolicy="strict-origin-when-cross-origin"` overrides Django's `same-origin` default so YouTube gets a `Referer` (its absence = YouTube error 153). Migration `0003_material_url` (additive). Checklist gets a link glyph.
  - **Known limit:** sites sending `X-Frame-Options`/frame-ancestors CSP render blank and this is undetectable cross-origin (the frame still fires `load`). The "Open link" fallback was removed by request → **prefer embeddable URLs** (YouTube, Drive `/preview`, intranet).
  - **Review gate is weak for links** (unlocks on frame load) — attach a quiz if proof of reading matters.
  - Acceptance: `manage.py test core` 18/18; browser-verified YouTube playback. Commit `d889f84`.

- ✅ **T6.2** Admin progress **grouped by joiner** — the flat one-row-per-(user, material) `JoinerProgress` changelist is replaced by a `Joiner` proxy model of `auth.User` (migration `0004_joiner`, no schema change). Changelist: one row per joiner (`is_staff=False`), columns joiner / email / `completed / active-materials` / last activity / active, all sortable; click through to a read-only `JoinerProgress` inline with material, status, score, passed, submitted/completed timestamps. Add + delete disabled (accounts stay in the Users admin). CSV export (T4.1, columns unchanged) moved to `admin:core_joiner_export`; it now exports the progress rows of the joiners matching the current search/filter. `JoinerProgress` unregistered from the admin index.
  - Old `/admin/core/joinerprogress/...` URLs 301 to the joiner changelist (`onboard/urls.py`, before `admin.site.urls`) so existing bookmarks/tabs keep working.
  - Acceptance: `manage.py test core` 24/24 (5 admin tests: one row per joiner + counts, detail inline, export all, export honours search, button rendered; + redirect test). Commit `c2335de`.

- ✅ **T6.3** **Per-joiner CSV export** — `admin:core_joiner_export_one` (`<int:pk>/export-csv/`) + "Export CSV" button in the joiner change-form toolbar (`templates/admin/core/joiner/change_form.html`). Reuses the T6.2 writer and columns. Staff pks 404 (admin queryset is joiners only).
  - Acceptance: `manage.py test core` 25/25. Commit `da914f6`.
  - **QA follow-up (`0fb743c`)** — SEC-012 all export paths require `view_joiner` + `view_joinerprogress`, checked before lookup (no 403/404 oracle); SEC-013 bad filter → 302 not 500; COM-004 every export logged; COM-005 README export/PII section. 27/27 tests. See `SEC-AUDIT.md` / `COM-AUDIT.md`.

- ✅ **T6.4** **Dashboard chapters** — `Material.chapter` (fixed choices: 1 · Internal information, 2 · Security awareness; default 1, so existing materials land in Chapter 1). Migration `0006_material_chapter` (additive). Admin: chapter column + filter. Checklist renders stacked sections per chapter (heading + "done / total" tag); empty chapters hidden; no locking (any order). Adding a chapter = one entry in `CHAPTER_CHOICES`.
  - Acceptance: `manage.py test core` 28/28 (new `ChecklistChapterTests`); `makemigrations --check` clean.

- ✅ **T6.5** **Locked materials** — `Material.locked` checkbox ("locked until the rest of its chapter is completed", default off). A locked material opens only once the joiner has completed every other active, unlocked material **in the same chapter** (locked ones never block each other → no deadlock; all-locked chapter = open). Enforced server-side in `material_view`, `mark_complete`, `quiz` (403 before any progress row is created), so typing the URL can't bypass it. Checklist shows a non-clickable tile with lock icon + "Locked · complete the rest of this chapter first". Admin: `locked` column + filter. Migration `0007_material_locked` (additive).
  - Acceptance: `manage.py test core` 29/29 (new `LockedMaterialTests`); `makemigrations --check` clean.

- ✅ **T6.6** **Isolated admin / frontend sessions** — `core/middleware.py` `SplitSessionMiddleware` (subclass of Django's `SessionMiddleware`, replaces it in `MIDDLEWARE`): `/admin/` uses its own cookie `admin_sessionid` (`Path=/admin/`), frontend keeps `sessionid`. The frontend cookie is stripped from admin requests, so it can never authenticate `/admin/`. CSRF stays cookie-based (`CSRF_USE_SESSIONS` was tried and removed by ROB-001: it wrote a session row for every anonymous login-page GET). Side effect: logging into one portal rotates the CSRF cookie, so a form already open in the other portal needs one reload. Logging in/out on one side leaves the other untouched.
  - QA fixes: ROB-001 dropped `CSRF_USE_SESSIONS` + `clearsessions` on `web` start + README daily cron; BUS-013 admin "View site" link hidden (`site_url = None`). 32/32 tests.
  - One-off: existing admin sessions (old `sessionid`) must sign in to `/admin/` again after deploy.
  - Acceptance: `manage.py test core` 30/30 (new `SessionIsolationTests`; admin tests use `_admin_login`); curl via nginx :8080 shows `admin_sessionid; Path=/admin/` vs `sessionid; Path=/`.

- ✅ **T6.7** **Top bar redesign (option B)** — picked from `topbar.html` playground. `_topbar.html`: full-bleed sticky edge bar (content aligned to `.wrap`), amber "Welcome back" kicker + username, "N of M complete" count, Log out with icon, 3px teal progress rail at the bottom edge. Motion: rail fills + check mark pings twice on load, bar slides away on scroll down / returns on scroll up (Alpine `@scroll.window`, stays visible while it holds focus). Count from `core/context_processors.py` `topbar_progress` (2 COUNT queries, active materials only; skipped for staff/anonymous so admin/login pay nothing). Count hidden <560px. Reduced-motion rule now also covers `::before/::after`.
  - Acceptance: `manage.py test core` 38/38 (new `TopbarProgressTests`); live checklist verified at 1280px + 390px, no horizontal scroll, hide/show on scroll.

- ✅ **T6.8** **Completion congratulations popup** — `checklist.html`: native `<dialog>` ("🎉 Congratulations, you did it! You've completed all your onboarding materials.") rendered only when `topbar.done == topbar.total > 0`, opened with `showModal()` (focus trap, Esc/Close). Shown once per browser via `localStorage` key `onboard-congrats-<user id>-<total>` (a newly added material earns a fresh popup; another device shows it again). No new query, model or dependency.
  - Acceptance: `manage.py test core` 38/38 (`TopbarProgressTests` asserts absent at 1/2, present at 2/2); Chromium 390px: opens on first visit, Esc closes, not shown on reload.

- ✅ **T6.9** **Ribbon burst on completion (option A)** — picked from the `ribbon.html` playground. When the T6.8 popup is due (all active materials complete, once per browser), `checklist.html` spawns 24 `aria-hidden` ribbons at the right end of the top bar's progress rail. They shoot out and flutter down (`tb-burst`, transform/opacity only), the check mark pops, and the popup opens at 1.5s. The ribbons are removed at 3.5s. Colours use existing tokens (primary, accent and their white mixes), with no new tokens. CSS in `app.css` (T6.9 block). Reduced motion: no ribbons, popup opens immediately.
  - Acceptance: `manage.py test core` 38/38; Chromium 1280px + 390px: 24 ribbons at 1.15s, popup open at 1.75s, ribbons gone at 4.2s, no horizontal scroll, no JS errors, nothing on reload; reduced motion opens the popup at 0.2s with 0 ribbons.

- ✅ **T6.10** **Link-material loading dots (option C)** — picked from the `mc-loading.html` playground. On link materials, the "Enables once the page has loaded" hint beside Mark complete is replaced by three bouncing teal dots (`#mc-hint.mc-dots`, `role="status"`), hidden by the existing `x-show="!reviewed"` once the frame loads. Screen readers still hear "Loading, Mark complete enables once the page has loaded" (`.sr-only`); the button keeps `aria-describedby="mc-hint"`. PDF/video hints unchanged (they tell the joiner what to do). CSS in `app.css` (T6.10 block), existing tokens only; reduced motion → static dots.
  - Acceptance: `manage.py test core` 38/38; rendered link page shows dots + sr text, PDF page still shows sentence.
  - QA follow-up: COM-020 accepted; ROB-009 fixed (iframe static `onload` sets `data-loaded`, `x-init` unlocks if the frame loaded before Alpine bound `@load`).
- ✅ **T6.11** **Image material type (JPEG + PNG)**: `Material.type` gains `image` ("Image" in the admin type dropdown). `clean()` accepts `.jpg`/`.jpeg`/`.png` only, and a new upload's first bytes must match (JPEG `FF D8 FF`, PNG signature), so a renamed HTML/SVG file is rejected. `source_url` presigns with a forced `image/jpeg` / `image/png` Content-Type (SEC-020 pattern). Joiner page: full-width `<img alt=title>`; Mark complete unlocks on `load`/`error` (with the ROB-009 onload flag) and shows the hint "Enables once the image has loaded". Checklist card gets an image icon. Migration `0008_material_type_image` (choices only, no schema change).
  - Acceptance: `manage.py test core` 39/39 (`test_image_upload_checks_extension_and_header`); a live PNG upload is served `200 image/png` via nginx presign.
- ✅ **T6.12** **Image QA follow-up (ROB-012, COM-022)**: `Material.clean()` checks the file extension against the type (PDF `.pdf`; video `.mp4/.webm/.mov`; image `.jpg/.jpeg/.png`), so switching type can't keep the wrong file. New optional `Material.description` ("image description", max 300) is used as `<img alt>`, falling back to the title. Migration `0009_material_description` (additive). COM-023 / BUS-020 accepted.
  - Acceptance: `manage.py test core` 40/40; all 17 live materials still pass `full_clean()`; migration 0009 applied on the live stack.
- ✅ **T6.13** **Image-material loading dots (option C, user request)** — the "Enables once the image has loaded" hint is replaced by the T6.10 `mc-dots` (same markup/CSS); sr text "Loading, Mark complete enables once the image has loaded". PDF/video hints unchanged.
  - Acceptance: `manage.py test core` green; rendered image page shows dots, no sentence.
- ✅ **T6.14** **Video material: file or URL (user request)** — `Material.clean()` lets a video have an uploaded file **or** a URL (error "Video materials need a file or a URL." when neither); PDF/image still need a file. New `Material.embeds_url` (Link, or video with no file): `source_url` returns the URL (YouTube rewritten to `/embed/`), joiner page renders it in the Link iframe with loading dots ("…once the video has loaded"). An uploaded file takes priority over the URL. Admin "Remove file" on a video with a URL keeps type Video (others still become Link). Migration `0011_material_url_help` (help text only).
- ✅ **T6.15** **Hide "Image description" in admin (user request)** — `MaterialAdmin.exclude = ("description",)` removes the row for all material types. Column and data kept (no migration); `<img alt>` still uses an existing description, else the title.
  - Acceptance: `manage.py test core` 41/41; `makemigrations --check` clean; URL-only video renders iframe, no `<video>`.
- ✅ **T6.16** **Joiner page lists incomplete materials (user request)** — `JoinerAdmin.incomplete_materials` read-only field on the joiner change page: every active material the joiner hasn't completed, in checklist order, with status ("Not started" also covers never-opened materials that have no progress row, which the progress inline can't show). Escaped via `format_html_join`. No migration.
  - Acceptance: `manage.py test core` 41/41 (`test_change_view_shows_progress_rows` asserts a never-opened material is listed and a completed one isn't).
  - Follow-up (user request): the per-material progress inline only had rows for opened materials, so it wasn't a full list. Replaced by a read-only `progress_table` field listing **every active material** (Material, Status, Score, Passed, Submitted at, Completed at); never-opened ones show "Not started" with blank cells. Inactive materials are not shown (CSV export still includes their rows). Tests 41/41; browser-verified on lily.chen (16 rows).

- ⚠️ **T6.17** **Give officekit its own Cloudflare Tunnel (operator, not code)** — onboard is published via a Cloudflare Tunnel (`prd.md` §Deployment): outbound-only `cloudflared`, zero inbound ports, Cloudflare terminates TLS at the edge and proxies to `nginx`. That is the *only* reason Cloudflare appears in this repo. On 2026-09-17 an unrelated project, `~/Documents/yfyjupiter/Integrations/officekit`, had onboard's `CLOUDFLARE_TUNNEL_TOKEN` copy-pasted into its `officekit-cloudflared-1` container, so two replicas joined the **same** tunnel; Cloudflare load-balanced `onboard.mymaples.com` across both and requests landing on the officekit replica (no route to onboard's nginx) timed out. Mitigated by `docker stop officekit-cloudflared-1` (stays down, `unless-stopped`).
  - Action Needed: issue officekit its **own** tunnel token + hostname in the Cloudflare dashboard, set it in `officekit/.env`, then `docker compose up -d cloudflared` there. Never reuse onboard's token. No change in this repo.
  - Acceptance: both hostnames resolve simultaneously from an off-LAN device; `cloudflared` journal shows no "no recent network activity" retries.

- ✅ **T6.18** **Kuala Lumpur timezone (user request)** — `TIME_ZONE = "Asia/Kuala_Lumpur"` in `web/onboard/settings.py` (`USE_TZ=True` unchanged, so Postgres keeps UTC and only rendering shifts): admin Joiners **Last Login / Completion** and the joiner detail timestamps show +08:00. Joiner CSV export writes `localtime(p.completed_at).isoformat()` (`web/core/admin.py`) instead of the stored UTC value. No migration; image rebuild required (code is baked in, restart alone keeps the old settings).
  - Acceptance: `manage.py test core` 44/44 (new `test_export_timestamps_are_local`: stored 00:30Z → `2026-09-22T08:30:00+08:00`); live DB check — `chris.goh` last login `2026-09-22 01:28Z` renders `Sept. 22, 2026, 9:28 a.m.`, export row shows `2026-09-14T15:49:45+08:00`.

- ✅ **T6.19** **Topbar profile: initials avatar + name + email (user request)** — `_topbar.html`: the brand tick + "Welcome back / username" is replaced by a 36px teal initials avatar (first+last initial, else first 2 of username), full name (fallback username) and email (omitted when blank). Template-only, autoescaped; no model, migration or external request. CSS: `.topbar .avatar/.ident/.mail` in `app.css`; ping + T6.9 burst pop move from `.mark` to `.avatar`; email visually hidden <560px (COM-014 pattern). Fix (2026-12-03): when only one name is set, the avatar uses its first 2 letters instead of a single initial. DESIGN.md §4 gains an Avatar entry.
  - Acceptance: `manage.py test core` passes incl. new `test_topbar_shows_avatar_name_email` (initials, name, email, username fallback, `<script>` escaped); live render for real users (initials CH/JC, name, email); short SEC + COM audit PASS (SEC-063/064, COM-038/039). Visual check in a browser pending the user.

## Phase 7 — Multi-country rollout (VN / TH / ID) — 🗑️ REMOVED 2026-11-23 (user request)
> Removed in full: `web-vn/-th/-id`, nginx `/<cc>/` routes, `env/`, URL prefix/cookies, i18n (locale files, toggle, `InstanceLocaleMiddleware`, `{% translate %}`). Country DBs/roles/buckets/users dropped (were empty). Malaysia-only again. Items below kept as history; COM-035a/036a, SEC-047a/048a no longer apply.

One instance per country on shared infra (plan approved 2026-10-12): one image, `web-<cc>` container + own Postgres DB/role + own MinIO bucket/service account + own **path prefix** on the one shared domain (`/vn/`, `/th/`, `/id/`; Malaysia stays at `/`; user decision 2026-10-12, replaces per-country subdomains); nginx routes by path. No model changes (`prd.md` "no multi-tenant" holds). Malaysia data stays in `onboard` DB / `onboard-media` bucket, untouched. Local-language UI (vi/th/id) + English toggle.

- ✅ **T7.1** **Per-instance settings** — `TIME_ZONE`, `LANGUAGE_CODE` from env (defaults = today's KL / en-us, so Malaysia is unchanged); `LANGUAGES` = instance language + English; `LocaleMiddleware` + `set_language` (POST, CSRF); `GUNICORN_WORKERS` env (default 3).
  - Acceptance: `manage.py test core` green; Malaysia instance renders identically with no new env vars set.
  - Done: `DJANGO_LANGUAGE_CODE` / `DJANGO_TIME_ZONE` (unsupported code → `ImproperlyConfigured` at startup); `core.middleware.InstanceLocaleMiddleware` (cookie or instance default, **ignores Accept-Language**, forged cookie → default, `/admin/` always English); `/i18n/setlang/` POST-only + CSRF, off-site `next` refused; language cookie HttpOnly/Lax/Secure-with-HTTPS. 44/44.
- ✅ **T7.2** **Translate the joiner UI** — `{% translate %}` in joiner templates + `registration/*`; `gettext`/`gettext_lazy` for user-facing strings in `core/views.py`, `core/models.py`; `web/locale/{vi,th,id}/LC_MESSAGES/django.po` (drafted, **native-speaker review by each country's HR before go-live**); `compilemessages` at image build (`gettext` in `Dockerfile`); EN/local toggle in `_topbar.html` + login page (DESIGN.md tokens). Thai falls back to system font stack (font file additions need user OK).
  - Acceptance: tests green; each language renders on login/checklist/material/quiz/result with no untranslated joiner-facing string; no horizontal scroll at 390px.
  - Done: 54 strings in `web/locale/{vi,th,id}` (**DRAFT — native review pending**); `_langswitch.html` (endonym label, icon-only <560px, hidden on single-language Malaysia); `<html lang>` follows the active language; Thai/Vietnamese titles get line-height 1.25 (stacked marks). No font files added (system fallback covers Thai). Material titles/quiz text are HR content, entered per country in its own language. Browser-checked vi at 390px. The 8px sideways scroll at 390px with a desktop scrollbar also happens on the live Malaysia site, so it isn't from this change. 44/44.
- ✅ **T7.3** **Shared-infra compose + path prefix** — `web` (Malaysia, builds `onboard-web:latest`) + `web-vn/-th/-id` (`x-country` anchor, `pull_policy: never`, 2 gunicorn workers), each `env_file: env/<cc>.env` only (no root Postgres/MinIO creds); `env/vn.env.example` committed, `env/*.env` gitignored. Settings: `DJANGO_URL_PREFIX` → `FORCE_SCRIPT_NAME=/<cc>`, per-instance cookie **names** (`sessionid_<cc>`, `csrftoken_<cc>`, `django_language_<cc>`, `admin_sessionid_<cc>`) and **paths** (`/<cc>/`, `/<cc>/admin/`); Malaysia keeps Django defaults so live sessions survived. `STATIC_URL` relative, `LOGIN_REDIRECT_URL="home"`, presigns rewritten to `/<cc>/media/`, `MINIO_ACCESS_KEY/SECRET_KEY` (fallback root for Malaysia) in settings/storage/`ensure_bucket`; congrats popup localStorage key per prefix. Provisioned live: DBs+roles `onboard_<cc>` (CONNECT revoked from PUBLIC on every DB), buckets `onboard-<cc>` + users with a bucket-only policy.
  - Acceptance ✅: all four `web*` healthy; web-vn role refused on `onboard`, `onboard_th`, `postgres`; VN key lists `onboard-vn`, AccessDenied on `onboard-media`/`onboard-th` and on CreateBucket; 44/44 tests.
- ✅ **T7.4** **nginx per-path routing** — `location /<cc>/` strips the prefix to `web-<cc>` (variable upstream + Docker `resolver`, so a stopped country is a 502, not an nginx that won't start); `/<cc>/media/` → bucket `onboard-<cc>`; `/<cc>` → 301 `/<cc>/`; `absolute_redirect off` (Location kept relative, port preserved). CSP, nosniff, `$http_host` presign forwarding, SEC-017 map unchanged; envsubst filter unchanged (bucket names fixed per country). No Caddy needed: nginx routes; an outer proxy (Caddy/Cloudflare) only has to forward the domain to nginx with Host + X-Forwarded-Proto.
  - Acceptance ✅: `/vn/ /th/ /id/` login 200 in vi/th/id, `/vn/admin/` English; VN session → 200 on `/vn/`, 302 to login on `/` and `/th/`; VN presign 200 `image/png` on `/vn/media/`, 403 on `/media/` and `/th/media/`, unsigned 403. Malaysia regression: 10 users / 17 materials / 114 progress, 7/7 file materials 206.
- ✅ **T7.5** **Ops / README** — add-a-country runbook (DB+role, bucket+service account, env file, tunnel hostname, `createsuperuser`), multi-DB/bucket backup & restore, per-country go-live checklist (Cloudflare Access on each `/admin/`).
  - Done: README "Countries (Phase 7)" (URL/container/DB/bucket table, env files, per-country admins, draft-translation review, outer proxy only forwards to nginx, domain switch updates **every** env file + Access on all four admin paths, `restart nginx` after template edits, memory note) + "Add another country" runbook; backup adds `roles.sql` + `db_<cc>.sql` (`--create`), restore re-revokes CONNECT on `onboard`/`postgres`. Backup commands dry-run verified.
- ✅ **T7.6** **Phase 7 audit gate** — Security (cross-instance isolation) + Compliance (i18n/a11y) → `SEC-AUDIT.md` / `COM-AUDIT.md`; D18 in `finalize.md`; `STATUS.md` updated.
  - Done: SEC-044–051 (gate PASS; open SEC-047a per-country hostnames later, SEC-048a scope Malaysia creds, SEC-051a), COM-032–037 (code PASS; go-live blockers COM-035a, COM-036a). D18 added.

---

## Phase 8 — Vanilla JS + Tailwind build (prep for Tailwind Plus UI) — ✅ DONE
User decision 2026-12-03: keep Django server-rendered templates, drop htmx (vendored but unused beyond `hx-headers`) + Alpine, keep vendored PDF.js, build Tailwind v4 with the **standalone CLI** in a Docker stage (no Node, no CDN). Restyling screens with Tailwind Plus is a follow-up, one screen per task.

- ✅ **T8.1** Tailwind build — multi-stage `web/Dockerfile` downloads a pinned `tailwindcss-linux-x64` v4 binary, verifies SHA256, compiles `web/assets/tailwind.css` → `static/css/app.css` (minified); runtime image has no binary. `@theme` maps DESIGN.md tokens; existing `app.css` rules move into the input unchanged so the UI does not regress. Generated `app.css` gitignored.
  - Acceptance: `docker compose build web` passes checksum; served `app.css` contains tokens + used utilities; pages look unchanged.
  - Done: v4.3.5 via `ADD --checksum` (sha256 matches the release's `sha256sums.txt`); `source(none)` + explicit `@source`; ~22 KB output. Preflight fixes: `a` underline restored, `#congrats{margin:auto}` (dialog centring), `my-4` on 3 `<p>`s.
  - Review fix (2026-12-03): login spinner `.ring` → `.ld-ring` (bare `ring` matched the Tailwind utility → 1px box); Preflight-lost `<p>` margins restored on login alert (`1em 0 14px`) and loading `.msg` (`14px 0 1em`).
- ✅ **T8.2** Remove htmx + Alpine — delete both vendor files; `base.html` drops their `<script>` tags + `hx-headers`, gains `{% block scripts %}`. CSRF stays via `{% csrf_token %}`.
- ✅ **T8.3** `static/js/material.js` (ES module) replaces Alpine + inline PDF.js script; config via `data-*`; ports scroll-to-end, fits-without-scroll unlock, ROB-004 messages, iframe/img/video load/error/ended, ROB-009 race. Server-rendered default = button `disabled`, hint visible. *Deviation (recorded 2026-12-03):* shipped as a classic script (IIFE), not an ES module, loaded in `<head>` without `defer` via a new `{% block head_scripts %}` in `base.html`. Modules are always deferred, so load/error/ended could fire before the capture listeners attach (ROB-009).
- ✅ **T8.4** Extract inline scripts/styles — `checklist.js`, `login.js`; inline `<style>` blocks move into `assets/tailwind.css`.
- ✅ **T8.5** CSP (closes SEC-041b) — `script-src 'self'` (+ `worker-src 'self'`) on joiner routes; `/admin/` verified working.
  - Done: applied site-wide (Django admin has no inline scripts). `style-src` left open until inline `style=""` attributes are gone (SEC-068a). Headless Chromium: 0 CSP violations. Deviation: the planned `static/js/app.js` was not created because no page needed shared JS.
- ✅ **T8.6** Tests — replace Alpine-string assertions in `core/tests.py` with the new markup. No new test files.
- ✅ **T8.7** Phase 8 audit gate — Security + Code Quality → `SEC-AUDIT.md` / `CODE-AUDIT.md`; update `STATUS.md`, `README.md`, `prd.md`, `finalize.md`, `DESIGN.md`.
  - Done: SEC-065–069, CODE-013–015, gate **PASS**. Open: SEC-068a (`style-src`), CODE-014a (legacy base rules), both for the restyle phase. Tests 46/46.

**Next:** restyle screens with Tailwind Plus one at a time (login → checklist → material → quiz → result), clearing SEC-068a / CODE-014a as each screen is done.

---

## Phase 9 — Screen restyle (one screen per task)
User decision 2026-12-03: restyle joiner screens one at a time from reviewed playgrounds; tokens stay in DESIGN.md / `web/assets/tailwind.css`.

- ✅ **T9.1** **Login — theme A "Warm Split"** (picked from `login-theme-a.html`). `registration/login.html`: two-column card — brand panel (brand mark + wordmark, amber "New joiner portal" kicker, "Welcome *Onboard*" title, one-line intro, 3-step "what to expect" list in checklist-tick style) + form panel ("Log in" heading, hint, username/password, full-width primary button with arrow icon, HR/IT help line). Stacks below 720px and hides the steps. Current Warm Welcome tokens and fonts, no token change. Keeps the Django `LoginView` form, `{% csrf_token %}`, `#login-form`, `login.js` and the `#login-loading` overlay unchanged. Error = `.tag.todo` with an icon, `role="alert"` (COM-011), plus an accent border on the inputs. No inline `style=""` on the page (SEC-068a progress). Old login CSS (`#login-bg` dot lattice, typewriter) is removed from `assets/tailwind.css`.
  - Copy: no hard-coded quiz pass mark (`Quiz.pass_mark` is set per quiz).
  - Acceptance: tests pass; login works (good → checklist, bad → alert); no horizontal scroll at 390px; text ≥4.5:1; DESIGN.md login entry updated.
  - Done: 46/46 tests; live `/login/` 200, bad login → alert + `has-error`; desktop + 390px screenshots match `login-theme-a.html`; 0 inline styles on the page. Follow-up: all 3 step ticks empty (user request).
- ✅ **T9.2** Audit gate for T9.1 — Security + Compliance/Accessibility → `SEC-AUDIT.md` / `COM-AUDIT.md`; update `STATUS.md`.
  - Done: SEC-070–072, COM-040–042, gate **PASS**. Open: SEC-068a (remaining screens).
- ✅ **T9.3** **Top bar — theme A "Brand Band"** (picked from `navbar-themes.html`, 2026-12-03). `_topbar.html` + `assets/tailwind.css`: full-bleed sticky bar filled with `--primary`, white text (5.47:1). Left: brand mark (white tile, teal check) + "Onboard" wordmark as the home link. Right: progress pill (darker tint, white track + fill, "N of M complete"; "All done" + check when finished), initials avatar (white disc, teal initials) with name + email, outlined white Log out (POST form, CSRF). White focus ring on the bar (amber on teal is ~1.3:1). The bottom rail is removed; the pill carries progress. Below 560px: wordmark hidden, pill shows "N/M" with the full count kept for screen readers (COM-014), name/email screen-reader only, Log out icon-only with `aria-label`. T6.9 ribbon burst now fires from the pill (`checklist.js` anchor only). Same context data (`topbar`), no backend change.
  - Acceptance: tests pass (topbar assertions updated, no new test file); live desktop + 390px match `navbar-themes.html` theme A; no horizontal scroll at 390px; text ≥4.5:1; keyboard focus visible on every bar control; DESIGN.md top bar + avatar entries updated.
  - Done: 46/46 tests (topbar test extended: `N/M` short form, POST log out with `aria-label`, "All done" + sr-only count, no track when finished). Live render (desktop 1200px + 390px) matches the playground. The form's inline `style="margin:0"` became `m-0` (SEC-068a progress); the pill fill keeps its `--p` custom property, as before.
- ✅ **T9.4** Audit gate for T9.3 — Compliance/Accessibility + Security → `COM-AUDIT.md` / `SEC-AUDIT.md`; update `STATUS.md`.
  - Done: COM-043–045, SEC-073–075, gate **PASS**. **COM-043a fixed** (compact bar below 720px, was 560px; `.me{min-width:36px}`; re-measured 320–1280px). Open: SEC-068a (pill fill `--p` + other screens).
- ✅ **T9.5** **Top bar progress → bottom centre, style B "Edge Rail + Chip"** (picked from `navbar-progress-b.html`, 2026-12-03). `_topbar.html` + `assets/tailwind.css`: the progress pill leaves the right-hand group (it now holds only the avatar, name, email and Log out). A 4px full-bleed rail runs along the bar's bottom edge (`#000` 22% track, white `scaleX` fill). A white chip straddles that edge at the centre: `--surface` background, `--line` border, `--shadow`, `--primary` 13px/600 text (5.47:1), a 22px decorative ring (`pathLength=100`, `aria-hidden`) and "N of M complete". When finished: a teal check disc, "All done", the count in `.sr-only`, and a full rail. `--p` moves from the fill span to the `<header>` (still 1 inline style; rail and ring inherit it). Below 720px the chip shows `N/M`, and the full count stays for screen readers (COM-014). The bar's bottom margin grows by 16px (the chip's overhang) and `scroll-padding-top` grows to match. T6.9 ribbon burst fires from the chip and spreads to both sides (`checklist.js`: anchor + direction only). Same context data (`topbar`), no backend change.
  - Acceptance: tests pass (existing topbar test updated, no new test file); live desktop + 390px match `navbar-progress-b.html`; the chip doesn't cover the page title on load; no horizontal scroll at 320/390px; text ≥4.5:1; reduced motion shows the end state; DESIGN.md top bar entry updated.
  - Done: 46/46 tests (topbar test now asserts `--p` on `<header>`, the rail, the ring, no `.pill`, and `--p:1.000` + no ring when finished). Live checklist + material page at 320/390/721/800/960/1024/1280px: no horizontal scroll, chip bottom 76px vs title top ≥117px. Fix found while measuring: the chip ran under the avatar at 721–960px with a long name → `.me{max-width:min(260px,calc(50vw - 240px))}` (COM-048). Still 1 inline style in `_topbar`.
- ✅ **T9.6** Audit gate for T9.5: Compliance/Accessibility + Security → `COM-AUDIT.md` / `SEC-AUDIT.md`; update `STATUS.md`.
  - Done: COM-046–049, SEC-076–078, gate **PASS**. Open: SEC-068a (carry-forward).
- ✅ **T9.7** **Checklist — theme B "Banner + Row Cards"** (picked from `checklist-themes/checklist-b.html`, 2026-12-03). `checklist.html` + `assets/tailwind.css`. The page title moves out of the one big card:
  - **Banner card** (`--primary` 8% tint, two flat shapes clipped by it, like the login panel): amber kicker "New joiner onboarding", the 46px title with the `<em>` accent, the intro line, and a status key (Completed / In progress / Not started / Locked).
  - **Chapters** sit on the page with no container. Each has a heading (kicker "Chapter N" + name), a hairline rule, and the "N / M done" tag.
  - **Items** are standalone row cards in a `<ul>`: a 56px tinted icon tile (amber for video), the kicker + title, then the status (a mark that changes shape per state, the label, and an arrow). Finished cards get a teal-tinted border. Locked cards are dashed and flat, with the lock message and no link. Two columns on desktop and one below 720px, where the status moves under the title.
  - Same `chapters` context; no backend change. The old `.tile.article` CSS is removed, and the page's inline `style=""` attributes go too (SEC-068a progress).
  - Acceptance: tests pass (checklist assertions updated, no new test file); live desktop and 390px match the playground; no horizontal scroll at 320/390px; text ≥4.5:1; colour is never the only status signal; reduced motion respected; DESIGN.md checklist entry updated.
  - Done: 46/46 tests (two existing checklist tests extended: banner, legend, row links, `is-done`, chapter tags, locked card with no link, 1 inline style on the page). Live template rendered with 9 sample rows at 1240/390/320px: matches the playground, no horizontal scroll. Two fixes found while checking: locked cards are opaque `--bg` (page shapes showed through), and the "Not started" ring is darker (≥3:1). Web rebuilt.
- ✅ **T9.8** Audit gate for T9.7: Compliance/Accessibility + Security → `COM-AUDIT.md` / `SEC-AUDIT.md`; update `STATUS.md`.
  - Done: COM-050–053, SEC-079–081, gate **PASS**. Open: SEC-068a (checklist now at 0 inline styles; material, result, quiz and `_topbar` remain).
- ✅ **T9.9** **Top bar: brand removed, profile on the left** (user request 2026-12-03). `_topbar.html` + `assets/tailwind.css`: the "Onboard" mark + wordmark (the bar's home link) is removed. The avatar + name + email block moves to the left and is **not a link** (user decision). Every page keeps its own way back (material "← Back", quiz "Cancel", result "Back to checklist"). Log out stays on the right; the centre chip is unchanged. Order: profile → progress → Log out. Dead `.topbar .brand/.mark/.word` CSS is removed (the global `.brand` stays for login). `.me` max-width is relaxed to `min(260px, 50vw − 120px)` (Log out no longer sits between it and the chip).
  - Acceptance: tests pass (existing topbar test extended, no new test file); no brand/wordmark markup; profile → chip → Log out order; no profile/chip overlap at 721–1280px with a long name; no horizontal scroll at 320/390px; DESIGN.md top bar + avatar entries updated.
  - Done: 46/46 tests (topbar test extended: no `brand`/`word` class; `me` → `chip` → Log out order). Live template measured at 320–1280px with the real user and a very long name: no horizontal scroll; profile-to-chip gap ≥17px (long name) / ≥60px (real); the long name gets 195px at 721px (was 74px). Web rebuilt.
  - Follow-up (user request, 2026-12-03): vertical centring. Measured: the row centred at 30px but the visible teal (above the 4px rail) centres at 28px, and the name/email letters sat 1.5px below the avatar's centre. Bar padding is now 10px top / 14px bottom (height unchanged), and `.ident{margin-top:-3px}`. Pixel-measured after: avatar, name/email letters and Log out all centre at 28px (desktop + 390px). CSS `text-box` trim was not used: no Firefox support, and Chromium only from v133. Tests 46/46; web rebuilt.
- ✅ **T9.10** Audit gate for T9.9: Compliance/Accessibility + Security → `COM-AUDIT.md` / `SEC-AUDIT.md`; update `STATUS.md`.
  - Done: COM-054–056, SEC-082–083, gate **PASS**. Open: SEC-068a (carry-forward).
- ✅ **T9.11** **Material page — theme B "Banner + Floating Dock"** (picked from `material-themes/material-b.html`, 2026-12-03). `material.html` + `assets/tailwind.css` + `static/js/material.js`. The one big card splits into three parts:
  - **Banner card** (`--primary` 8% tint, two flat clipped shapes, like the checklist banner): a ghost "← Checklist" link back to home, the chapter ("Chapter N · name", from `material.get_chapter_display`), a 64px type tile (amber for video), the amber kicker (PDF document / Video / Image / Web page, plus "· Quiz"), the 38px title, and a status tag (Completed with check / In progress).
  - **Viewer card**: the existing PDF / iframe / image / video elements, unchanged in behaviour (`data-gate`, sandbox, referrer policy, alt text, `#img-failed`), with their inline styles moved to `mt-` classes.
  - **Dock**: a card stuck to the bottom of the viewport (`position:sticky`) that shows the status mark + text and the action. Quiz: "Take the quiz" / ghost "Retake quiz" (still not gated). No quiz, not complete: the same POST form + CSRF, the existing `#mc-hint` (same copy and dots), plus two new hidden messages, "Reviewed · ready to mark complete" and "File unavailable · please contact HR", toggled by `material.js`. Complete with no quiz: "Completed" + ghost "Back to checklist". `html` gets a bottom scroll padding while the dock is on the page, so keyboard focus is never hidden under it.
  - `material.js`: `apply()` also toggles the two dock messages, and Mark complete stays disabled once the material has failed. A PDF that fails to render now also sets `data-failed` (before, the hint kept saying "Scroll to the end…").
  - Below 720px: the chapter line is hidden, the type tile is 48px, the title is 28px, and the dock stacks (status above a full-width button).
  - Same `material_view` context; no backend change. 0 inline styles in `material.html` (SEC-068a progress).
  - Acceptance: tests pass (existing material tests extended, no new test file); live desktop and 390px match the playground; no horizontal scroll at 320/390px; text ≥4.5:1; colour is never the only status signal; the gate still works (PDF scroll, video end, link/image load, image/PDF failure); reduced motion respected; DESIGN.md media viewer entry updated.
  - Done: 46/46 tests (`test_locked_button_explains_itself` extended: banner, chapter line, kicker, In progress / Completed tag, dock, hidden `#mc-ready` / `#mc-failed`, 1 inline style on the page (top bar `--p`), completed = no form + Back to checklist, quiz = "Video · Quiz" + Retake quiz + no form). Live check: each case was rendered by the real view inside a transaction that was rolled back (no live data changed) and loaded at the real origin with the live CSP, at 1280/390/320px. PDF, video (fails open), link, image error and PDF error all reach the right state; `aria-describedby` follows the visible message; no horizontal scroll; 0 CSP violations from the page. Two fixes found while checking: the "!" in the failure mark was too small, and the banner tags were 4.2:1 on the tint (now 4.72 / 4.64:1 on a white base). Web rebuilt.
- ✅ **T9.12** Audit gate for T9.11: Compliance/Accessibility + Security + Robustness → `COM-AUDIT.md` / `SEC-AUDIT.md` / `ROB-AUDIT.md`; update `STATUS.md`.
  - Done: SEC-084–086, COM-058–061, ROB-027–028, gate **PASS**. Fixed in the gate: banner tag contrast (COM-058). Open: SEC-068a (quiz, result, `_topbar`).
