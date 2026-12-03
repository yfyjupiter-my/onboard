# Project: Onboard

## Overview

Onboard is an employee onboarding portal. HR/IT staff publish materials (PDF, video, link or image) and optional quizzes in the Django admin. New joiners work through a checklist and finish each material either by clicking **Mark complete** or by passing its quiz. Files are kept in MinIO and reach the browser only through 15-minute presigned URLs.

## Tech Stack

| Category | Technology |
|---|---|
| Language | Python 3.12 |
| Framework | Django 5.2.4, gunicorn 23 (3 workers, 120s timeout) |
| Database | Postgres 16 (alpine), connected via psycopg 3 and dj-database-url |
| Object storage | MinIO (`pgsty/minio:RELEASE.2026-08-04T00-00-00Z`), accessed via django-storages[s3] and boto3 |
| Frontend | Django templates, Tailwind v4.3.5 (standalone CLI in a Docker build stage, pinned + SHA256-checked, no Node), vanilla JS, PDF.js 4.6.82 stored in the repo (no CDN) |
| Static files | whitenoise, plus fonts kept locally under `static/fonts/` |
| Proxy | nginx:alpine on host port `:8001` |
| Infra | Docker Compose, four services on one host |
| Tests | Django `TestCase`, 46 tests in `web/core/tests.py` |

## Architecture

```
Browser ──:8001──► nginx ──/──────► web (Django/gunicorn :8000) ──► db (Postgres)
                     │                        │ uploads (minio:9000)
                     └──/media/<key>──► minio (private bucket, presign-verified)
                                       console: 127.0.0.1:9001 only
```

- **Media requests:** Django signs each URL for the public `MINIO_PUBLIC_ENDPOINT`. nginx rewrites `/media/` to `/${MINIO_BUCKET}/` and forwards `Host $http_host` so the signature verifies. Media bytes never pass through Django.
- **Startup:** `entrypoint.sh` runs `ensure_bucket` first. The Compose command then runs `migrate`, `clearsessions` and `collectstatic`, and finally `exec gunicorn`.

## Key Directories

- `web/onboard/`: settings (all from environment variables; HTTPS/HSTS controlled by `DJANGO_HTTPS`; time zone `Asia/Kuala_Lumpur`), URLs, WSGI.
- `web/core/`: the single app.
  - `models.py`: `Material` (types, chapters, lock rule, file-type check by magic bytes), `Quiz`, `Question`, `Choice`, `JoinerProgress` (one row per user and material), and `Joiner` (a proxy of `User` for the admin).
  - `views.py`: `checklist`, `material_view`, `mark_complete` (POST only), `quiz`.
  - `admin.py`: materials with quiz inlines (exactly one correct choice enforced), joiner progress table, CSV export with formula-injection guard, staff filter.
  - `storage.py`: `MinioMediaStorage`, which presigns against the public endpoint.
  - `middleware.py`: `SplitSessionMiddleware`, which keeps admin and frontend sessions separate.
  - `management/commands/ensure_bucket.py`, plus 11 migrations.
- `web/templates/`: the joiner UI (login, checklist, material, quiz, result, topbar) and admin overrides.
- `web/assets/tailwind.css`: Tailwind source (DESIGN.md tokens in `@theme`). `web/static/`: generated `app.css` (gitignored), page JS (`js/checklist.js`, `js/material.js` review gate, `js/login.js`), PDF.js (`vendor/`) and fonts.
- `nginx/default.conf.template`: the nginx config, filled in from environment variables (only `MINIO_BUCKET` is substituted), with a baseline CSP, `nosniff`, and Docker DNS re-resolution.
- Root docs: `prd.md`, `finalize.md` (P1–P15 plus decisions D1–D17), `TASKS.md`, `STATUS.md`, `DESIGN.md`, and six `*-AUDIT.md` files.
- Root HTML files (`wireframe`, `themes`, `mockup`, `cursor`, `ribbon` and others) and the `login-theme-*`, `navbar-*`, `checklist-themes/`, `material-themes/` and `background-themes/` playgrounds are design references only and are not part of the app.

## Entry Points

- App: `web/onboard/urls.py` → `web/core/urls.py` (`/`, `/material/<pk>/`, `/material/<pk>/complete/`, `/material/<pk>/quiz/`, `/login/`, `/logout/`)
- Admin: `/admin/`
- Container start: `web/entrypoint.sh`
- Tests: `python manage.py test core`

## Key Patterns

- **Architecture:** a monolith with server-rendered pages. There is no REST or JSON API.
- **Auth:** Django sessions with split admin and frontend cookies. `@login_required` is on every joiner view. Staff can also log in on the frontend.
- **State machine:** progress moves not_started → viewed → completed. A failed retake never downgrades a completed material (BUS-003).
- **Review gate:** **Mark complete** stays disabled until the joiner reaches the end of the video or scrolls to the last PDF page. This check runs only in the browser (BUS-006, accepted).
- **CSP:** set in nginx: `script-src 'self'`, `worker-src 'self'`, `frame-ancestors 'none'`. Pages have no inline `<script>` and no `on*=` handlers. `style-src` stays open while inline `style=""` remains (SEC-068a).
- **Code comments:** decisions are tagged with their ID (`SEC-0xx`, `BUS-0xx`, `T6.x`, `P#`/`D#`), which link back to the audit files and `finalize.md`.

## Quick Commands

| Action | Command |
|---|---|
| Configure | `cp .env.example .env` (all signed URLs and origins must use one host:port) |
| Run | `docker compose up --build -d` → `http://localhost:8001` |
| Admin user | `docker compose run --rm web python manage.py createsuperuser` |
| Migrations | `docker compose run --rm web python manage.py makemigrations` |
| Tests | `docker compose run --rm web python manage.py test core` (rebuild first: code is baked into the image, nothing is mounted). On the running stack: `docker compose exec -T web python manage.py test core` |
| Deploy check | `docker compose run --rm web python manage.py check --deploy` |

## Open Items (from audit files, 2026-12-03)

- The app uses MinIO and Postgres root credentials (SEC-004/061).
- The live `DJANGO_SECRET_KEY` is weak (SEC-036).
- No limit on login attempts unless Cloudflare Access is in front (SEC-006).
- CSP `style-src` is still open: inline styles remain on quiz, result and `_topbar` (SEC-068a). SEC-041b (`script-src`) was closed in Phase 8.
- The old `@layer base` input/label/link rules in `tailwind.css` should be scoped or removed during the restyle (CODE-014a).
