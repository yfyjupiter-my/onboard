# Onboard

Employee onboarding: HR/IT publish materials (PDF/video) + optional quizzes in Django admin; joiners work through a checklist, review each material, and either click **Mark complete** or pass its quiz. Files live in MinIO and reach the browser only via short-lived (15-min) presigned URLs — never public, never streamed through Django.

**Stack:** nginx (`:8001`) → Django 5.2 / gunicorn (`:8000`) → Postgres 16 + MinIO. Four Docker Compose services on one host.

---

## ⚠️ Read this first — the two things that break every setup

1. **Pick ONE address for the whole deployment and use it everywhere.**
   Media URLs are cryptographically signed for exactly one host, so `MINIO_PUBLIC_ENDPOINT`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` and the URL you type in the browser must all agree — **including the port**.
   - Single machine only → `http://localhost:8001`
   - Other devices on the LAN → `http://<server-LAN-IP>:8001` (then even the server itself must browse that IP, *not* `localhost`)
   - Real deployment → `https://onboard.example.com`

   `MINIO_PUBLIC_ENDPOINT` is a **single URL**, never a comma-list. Only `DJANGO_ALLOWED_HOSTS` and `DJANGO_CSRF_TRUSTED_ORIGINS` take commas.

2. **Staff vs joiners.** `/admin/` accepts **staff only**. The joiner site accepts **both**, so an HR/IT person can take onboarding with their staff account. Admin and joiner sessions use separate cookies, so signing in or out on one side doesn't affect the other. Admin progress reports and CSV exports list **joiners only** (`is_staff=False`) by default; use the **staff** filter on the Joiners list (*Joiners + staff* / *Staff only*) to see staff progress. Never set `is_staff=True` on a joiner — it gives them the admin and removes them from the default reports.

---

## Prerequisites

- Linux host (tested on Ubuntu 24.04) with **Docker Engine + the Compose v2 plugin** (`docker compose version` must work).
- Free host ports: **8001** (the app) and **127.0.0.1:9001** (MinIO console, loopback only).
- ~2 GB RAM, plus disk for uploaded PDFs/videos.
- No Python/Node needed on the host — everything runs in containers.

---

## Step 1 — Get the code

```bash
git clone <your-repo-url> onboard
cd onboard
```

`.env` is gitignored; nothing secret ships in the repo.

## Step 2 — Create `.env`

```bash
cp .env.example .env
```

Generate a real secret key:

```bash
python3 -c "import secrets;print(secrets.token_urlsafe(64))"
```

Then edit `.env`. Compose **refuses to start** if the password vars are missing.

| Var | Required | What to set |
|---|---|---|
| `POSTGRES_DB` / `POSTGRES_USER` | no | defaults `onboard` / `onboard` |
| `POSTGRES_PASSWORD` | **yes** | any strong password (only reachable inside the Compose network) |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | **yes** | MinIO credentials; password ≥ 8 chars |
| `MINIO_BUCKET` | no | default `onboard-media`; created automatically on first boot |
| `MINIO_PUBLIC_ENDPOINT` | **yes** | the single browser-facing base URL — see the warning above |
| `DJANGO_SECRET_KEY` | **yes** | the generated random string |
| `DJANGO_DEBUG` | **yes** | always `False` outside local development (`True` shows URL patterns and tracebacks to visitors) |
| `DJANGO_HTTPS` | no | default `True`: Secure cookies, SSL redirect, HSTS. `False` only for a plain-http LAN pilot (see below) |
| `DJANGO_ALLOWED_HOSTS` | **yes** | comma-separated hostnames/IPs you serve on, e.g. `localhost,127.0.0.1,192.168.100.210` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | **yes** | comma-separated `scheme://host:port` origins, exactly as typed in the browser |

Example for a LAN pilot on `192.168.100.210`:

```dotenv
MINIO_PUBLIC_ENDPOINT=http://192.168.100.210:8001
DJANGO_DEBUG=False
DJANGO_HTTPS=False
DJANGO_ALLOWED_HOSTS=192.168.100.210,localhost,127.0.0.1
DJANGO_CSRF_TRUSTED_ORIGINS=http://192.168.100.210:8001
```

> **Why `DJANGO_HTTPS=False` for a plain-http LAN pilot:** with it on, Django marks the session and CSRF cookies `Secure` and redirects to https, so over `http://` the browser never sends the cookies and every login fails CSRF. Keep `DJANGO_DEBUG=False` regardless (SEC-035). Set `DJANGO_HTTPS=True` (or remove the line) as soon as real TLS is in front.

## Step 3 — Start the stack

```bash
docker compose up --build -d
docker compose ps          # all four services should be healthy
```

On startup the `web` container runs `ensure_bucket` (creates the private MinIO bucket, idempotent) → `migrate` → `clearsessions` → `collectstatic` → gunicorn on `:8000` (3 workers, 120s timeout). `db` and `minio` are health-gated, so `web` waits for them.

Open your chosen URL, e.g. `http://localhost:8001/` — it redirects to the login page.

Watch logs if anything looks wrong:

```bash
docker compose logs -f web
```

## Step 4 — Create the first HR/IT admin

```bash
docker compose run --rm web python manage.py createsuperuser
```

Log in at `/admin/`.

## Step 5 — Add content

In `/admin/`:

1. **Materials** — title, type (`pdf` or `video`), and the file itself (uploaded straight into MinIO; nginx allows up to 512 MB).
   **Videos must have captions burned in** (COM-009, WCAG 1.2.2). There's no separate captions file, so export the MP4 with open captions (e.g. HandBrake "Burn In", or your video tool's caption export) before uploading.
2. **Quiz** (optional, 0 or 1 per material) — `pass_mark` defaults to 80, max 100.
3. **Questions / Choices** — edited inline under the quiz. Each question must have **exactly one** correct choice; the admin form rejects anything else (a question with zero correct answers would be unpassable).

## Step 6 — Add joiners

Still in `/admin/` → **Users** → add user, leave **staff status unchecked**. Joiners need no per-material assignment: every material appears on every joiner's checklist, and progress rows are created as they go.

## Step 7 — What the joiner does

1. Log in at `/` → checklist of all materials (cards show a PDF/▶ glyph and a `· Quiz` tag when a quiz is attached).
2. Open a material → status becomes *In progress*.
   - **PDF** renders page-by-page via vendored PDF.js; **Mark complete** unlocks once scrolled to the last page.
   - **Video** unlocks **Mark complete** when playback ends (or immediately if the file won't play, so nobody gets stranded).
   - This gate is client-side UX only; the server just requires that the material was actually opened.
3. Material **with** a quiz has no Mark-complete button — it completes only on scoring ≥ `pass_mark`. Retakes are unlimited, and a failed retake never un-completes an already-passed material.

## Step 8 — Export progress

`/admin/` → **Joiners** lists one row per joiner with `completed / total` materials. Three ways out, same columns every time — joiner name, email, material, status, score, passed, completed_at (ISO):

| You want | Do this |
|---|---|
| Everyone (or everyone matching a search/filter) | **Export CSV** button, top right of the joiner list. Filter or search first — the button exports exactly what the list is showing. No ticking needed. |
| A few specific joiners | Tick their rows → action *Export selected as CSV* → **Go**. With nothing ticked Django re-renders with "Items must be selected" — the usual "the export doesn't work" report. |
| One joiner | Open them → **Export CSV**, top right. |

Each export writes a line to the container log (`docker compose logs web`) naming the staff user and the row count — that is the only record it happened, so leave it on.

> **Handle the file.** The CSV is joiner personal data (names, emails, results) and the app has no control over it once downloaded. Keep it off shared drives and delete it when the reporting need has passed.

---

## Production deployment

1. **TLS in front.** Terminate https at a reverse proxy / Cloudflare and forward to host `:8001`. The proxy must send `X-Forwarded-Proto: https` (Cloudflare and most proxies do); nginx keeps it, otherwise Django's SSL redirect loops forever (SEC-017). If the proxy or tunnel runs on the same host, publish nginx on loopback only (`"127.0.0.1:8001:80"` in `docker-compose.yml`) so nobody can reach `:8001` around it.
2. **`DJANGO_DEBUG=False` and `DJANGO_HTTPS=True`** (the default). `DJANGO_HTTPS` turns on SSL redirect, HSTS (1 year, subdomains, preload) and secure cookies. Verify:
   ```bash
   docker compose run --rm web python manage.py check --deploy
   ```
   A real `DJANGO_SECRET_KEY` clears the last warning (W009).
3. **Set `MINIO_PUBLIC_ENDPOINT=https://your-domain`** and put the same origin in `DJANGO_CSRF_TRUSTED_ORIGINS`, the host in `DJANGO_ALLOWED_HOSTS`.
4. **Put Cloudflare Access (or equivalent SSO) in front of `/admin/`** — there is no app-level login throttle (SEC-006); Access supplies authentication and brute-force protection.
5. **Scope MinIO credentials** — the app currently uses MinIO *root* creds (SEC-004). Create a service account limited to the one bucket before real use.
6. **MinIO console** is bound to `127.0.0.1:9001` (SEC-009) — reach it with an SSH tunnel, never publish it:
   ```bash
   ssh -L 9001:127.0.0.1:9001 user@server   # then http://localhost:9001
   ```
7. **Back up both volumes** — `pgdata` (all metadata/progress) and `minio-data` (the files); see [Migrate / restore on another machine](#migrate--restore-on-another-machine) for the full procedure. Quick database dump:
   ```bash
   docker compose exec db pg_dump -U onboard onboard > backup-$(date +%F).sql
   ```
8. **Purge expired sessions daily** (ROB-001) — `web` runs `clearsessions` on every start; add a host cron so long uptimes don't grow `django_session`:
   ```bash
   0 3 * * * cd /path/to/onboard && docker compose exec -T web python manage.py clearsessions
   ```
9. **Vendored frontend libs** (no CDN, offline by design) under `web/static/vendor/`: **pdf.js 4.6.82** (Apache-2.0; ≥ 4.2.67, past CVE-2024-4367). Fonts (Inter, Bricolage Grotesque — both OFL) are self-hosted under `web/static/fonts/`. Re-record versions here on upgrade.
10. **CSS build (Phase 8)**: Tailwind v4.3.5 standalone CLI, pinned and SHA256-checked in `web/Dockerfile`, compiles `web/assets/tailwind.css` into `web/static/css/app.css` on `docker compose build web` (no Node). Edit only `assets/tailwind.css` and templates; `app.css` is generated and gitignored. For a local preview, run the same binary: `tailwindcss -i web/assets/tailwind.css -o web/static/css/app.css --watch`. Page JS lives in `web/static/js/`; CSP allows scripts only from `self`, so never add inline `<script>` or `on*=` handlers.

---

## Migrate / restore on another machine

Three things carry the deployment: the **repo + `.env`**, the **Postgres data** (users, materials, quizzes, progress) and the **MinIO objects** (the actual PDFs/videos — images and documents alike). A fourth is optional: the **Docker images**. `onboard-web` always rebuilds from `web/Dockerfile`, and MinIO is pinned (`pgsty/minio:RELEASE.2026-08-04T00-00-00Z`), but `nginx:alpine` and `postgres:16-alpine` are floating tags, so a fresh host pulls newer versions than the ones you tested — exporting them makes the migration byte-identical.

### Back up (on the old host)

Safe to run with the stack up — the DB dump is logical and consistent.

```bash
cd /path/to/onboard
B=~/backups/onboard-$(date +%Y%m%d-%H%M%S); mkdir -p "$B"

# 1. database
docker compose exec -T db pg_dump -U onboard -d onboard --clean --if-exists > "$B/db.sql"

# 2. MinIO objects (raw volume — keeps bucket layout and metadata)
docker run --rm -v onboard_minio-data:/data:ro -v "$B":/out alpine \
  tar czf /out/minio-data.tar.gz -C /data .

# 3. repo, including .env and .git
tar czf "$B/repo.tar.gz" -C "$(dirname "$PWD")" "$(basename "$PWD")"

# 4. the exact images this stack ran (~260 MB, optional)
docker images --digests --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Digest}}' \
  | grep -E '^(pgsty/minio|nginx:alpine|postgres:16-alpine|onboard-web)' > "$B/IMAGES.txt"
docker save pgsty/minio:RELEASE.2026-08-04T00-00-00Z nginx:alpine postgres:16-alpine onboard-web:latest \
  | gzip > "$B/images.tar.gz"

sha256sum "$B"/*.tar.gz "$B"/db.sql > "$B/SHA256SUMS"
```

Volume names are prefixed with the Compose project name (the directory name), so it is `onboard_minio-data` for a checkout in `onboard/`. Confirm with `docker volume ls`.

Copy the directory to the new host: `scp -r "$B" user@newhost:~/`. **It contains `.env` with live secrets** — keep it off shared drives and delete it once the migration is verified.

### Restore (on the new host)

Prerequisites as in [Prerequisites](#prerequisites): Docker Engine + Compose v2, ports 8001 and 127.0.0.1:9001 free.

```bash
cd ~/onboard-<timestamp>          # the copied backup directory
sha256sum -c SHA256SUMS

# 1. code + .env
tar xzf repo.tar.gz -C ~/Documents
cd ~/Documents/onboard
```

**Do not regenerate `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`** — the restored volume carries MinIO's own `.minio.sys` config and the app's presigned URLs are signed with these; changing them breaks every media file. Same for `DJANGO_SECRET_KEY` (changing it only logs everyone out, which is harmless).

If the new host answers on a different address, update `MINIO_PUBLIC_ENDPOINT`, `DJANGO_ALLOWED_HOSTS` and `DJANGO_CSRF_TRUSTED_ORIGINS` now — see the warning at the top of this file.

```bash
# 2. load the saved images (skip if you'd rather pull current ones)
docker load < ~/onboard-<timestamp>/images.tar.gz     # digests in IMAGES.txt

# 3. bring up data services only, let Postgres initialise its empty volume
docker compose up -d --build db minio
docker compose exec -T db sh -c 'until pg_isready -U onboard; do sleep 1; done'

# 4. restore the database (dump is --clean --if-exists, so re-running is safe)
docker compose exec -T db psql -U onboard -d onboard < ~/onboard-<timestamp>/db.sql
# SEC-060a: only listed roles may connect (a fresh Postgres volume grants CONNECT to PUBLIC)
docker compose exec -T db psql -U onboard -d postgres -c 'REVOKE CONNECT ON DATABASE onboard, postgres FROM PUBLIC'

# 5. restore the objects into the fresh MinIO volume
docker compose stop minio
docker run --rm -v onboard_minio-data:/data -v ~/onboard-<timestamp>:/in alpine \
  sh -c 'rm -rf /data/* /data/.minio.sys && tar xzf /in/minio-data.tar.gz -C /data'
docker compose up -d minio

# 6. full stack
docker compose up -d --build
docker compose ps                 # all four healthy
```

Restore the database **before** `web` first starts: its entrypoint runs `migrate`, which on an already-restored schema is a no-op, but on an empty DB would create a fresh schema that the dump then has to drop.

### Verify

```bash
docker compose exec -T db psql -U onboard -d onboard -c \
  'select (select count(*) from auth_user) users, (select count(*) from core_material) materials, (select count(*) from core_joinerprogress) progress;'
docker compose run --rm web python manage.py check --deploy
```

Then in a browser, on the new host's chosen URL: log in at `/admin/`, open a joiner and confirm their progress rows, and open one PDF and one video material as a joiner — that is the only check that proves the MinIO restore *and* the presign address are both right. A blank/unplayable file means `MINIO_PUBLIC_ENDPOINT` doesn't match the address bar (see Troubleshooting).

Sessions come across in the dump, so everyone stays logged in. To force fresh logins: `docker compose run --rm web python manage.py clearsessions` won't do it (it only drops expired rows) — truncate `django_session` or rotate `DJANGO_SECRET_KEY`.

### Decommission the old host

Only after the verification above passes: `docker compose down` (keeps volumes) or `docker compose down -v` (deletes database + uploaded files, irreversible). Keep one backup copy off both machines.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "CSRF verification failed" on login | The origin you typed isn't in `DJANGO_CSRF_TRUSTED_ORIGINS` (needs exact scheme+host+port). Over plain http with `DJANGO_HTTPS=True`, secure cookies are never sent: set `DJANGO_HTTPS=False` for a LAN pilot (keep `DJANGO_DEBUG=False`) or use https. |
| Checklist loads but video/PDF is blank, or "no supported format" | `MINIO_PUBLIC_ENDPOINT` doesn't match the host in the address bar. Set it to the exact URL every device uses, then `docker compose up -d`. |
| `EndpointResolutionError` opening a material | `MINIO_PUBLIC_ENDPOINT` contains a comma-list. It is a single URL. |
| Changed the host port from 8001 | Update `MINIO_PUBLIC_ENDPOINT` (and CSRF origins) to the new port — presigns include it. |
| `DisallowedHost` | Add the hostname/IP to `DJANGO_ALLOWED_HOSTS`. |
| Admin login rejects a joiner account | `/admin/` is staff-only. Joiners use `/`; staff can use both. |
| `docker compose up` exits with "set POSTGRES_PASSWORD in .env" | `.env` missing or the required vars still blank. |
| Code changes don't take effect | Code is baked into the image at build — `docker compose build web && docker compose up -d`. |

---

## Dev commands

```bash
docker compose run --rm web python manage.py makemigrations        # after model changes
docker compose run --rm web python manage.py test core             # full suite (46 tests)
docker compose run --rm web python manage.py test core.tests.QuizFlowTests   # single case
docker compose exec nginx nginx -t                                 # validate proxy config
docker compose down          # stop (volumes kept)
docker compose down -v       # stop AND delete database + uploaded files
```

Migrations run automatically on `web` startup; `makemigrations` is the only step you run by hand.

## Project docs

| File | Purpose |
|---|---|
| `CLAUDE.md` | Doc map and working rules |
| `prd.md` / `finalize.md` | Scope and resolved design decisions |
| `TASKS.md` / `STATUS.md` | Phase breakdown and current snapshot |
| `DESIGN.md` | Visual design system (Warm Welcome theme) |
| `SEC-` / `CODE-` / `BUS-` / `COM-AUDIT.md` | Audit findings and their status |
