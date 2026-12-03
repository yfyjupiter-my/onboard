# CLAUDE.md

## Description
When start new conversation, read first `CLAUDE.md`, `TASKS.md`, `STATUS.md`, `DESIGN.md` before start any task.

---

### Documents Responsibilities
| Document | Purpose |
|---|---|
| **CLAUDE.md** | Master entry point and doc map |
| **TASKS.md** | In-flight tasks with acceptance criteria, assignee, and status |
| **STATUS.md** | Current snapshot: shorter and concise what's done, what's blocked, what's next |
| **DESIGN.md** | Website Visual Design Guidelines - Color System, Fonts, Spacing, Component Styles, Animations, Prohibitions |
| **README.md** | Record short and concise summary on how to configure this project, how to run this project online | 

- Create and initialize `STATUS.md` first
---

### Rules
The following rules must be strictly observed.

**When user trigger create prd**, run the following prompt

```text
generate prd.md. Ask user to answer following core questions:
1. project name
2. description pain point to resolve
3. target audience
4. tech stack
5. deployment method
6. theme styling
```

---

**When user ask to create wireframe/artifact**, run the following prompt

```text
Create 3 different set without repeat modern wireframe blueprint with medium fidelity grayscale boxes/placeholders, no real styling, annotation, just layout structure web-based playground based on `@prd`, save it as **wireframe.html**
```

---

**When user ask to create themes and styling playground**, run the following prompt

```text
Invoke ui-ux-pro-max skill create 3 themes and styling CSS playground based on `@wireframe.html`, theme and styling css must fit to project, save it as **themes.html** in current directory
```

---

**When user trigger reverse-extracted**, make confirmation with user which theme prefer to, then run following prompt

```text
Reverse-extracted full of [USER-ANSWER] theme + tokens + styling css + UI components based on `@themes.html` save it as **DESIGN.md**
```

---

**When user trigger mockup**, run the following prompt

```text
Run a real production-ready visual mockup based on `@wireframe.html` , using theme `@DESIGN.md`, save as **mockup.html**
```

---

**When user trigger resolve the PRD's open questions**, run following prompt

```text
resolve `@prd.md` open questions to prepare writing implementation code, save it as **finalize.md**
```

File format following:

```markdown
P1: Next.js 16 App Router setup
Status: ✅ Correct / ⚠️ Pending / 🚫 Blocking
Action Needed:
```

---

**When user ask for scaffold**, run the following prompt

```text
Initialize production scaffold, refer to `@DESIGN.md` + `@prd.md` as the primary sources, and read `@mockup.html` as a read-only visual/behavioral reference 
(don't modify or copy it into the output).

the reference files will be:
1. `@DESIGN.md` — design system / [theme-name] theme tokens and component styles (primary styling source)
2. `@prd.md` — tech stack, file structure and architecture
3. `@mockup.html` — read-only reference for proven layout and Canvas logic; will not be modified or copied

- When finished scaffold, run audit check to ensure code quality, code architecture. 
```

---

**When user trigger issue breakdown**, run following prompt

```text
- Breakdown the tasks into smaller subtasks according phase based on `@finalize.md`, save it as **TASKS.md**
- Phase 0 only for scaffold 
```

---

**When user trigger implement issue / start issue / start task**, run following prompt

```text
- Implement issue-by-issue based on `@TASKS.md`, **must update** when finish the tasks
```

---

**When user trigger QA check**, run following prompt

```text
Analyze and Suggest the following audit check list, which one bext fit to run:
1. Security Vulnerabilities
2. Code Quality & Architecture Flaws
3. Runtime & Performance Leaks
4. Business Logic & State Vulnerabilities
5. Compliance & Accessibility
6. Robustness & Error Handling
```

---

After finish audit check run, breakdown required actions into smaller subtasks, save them to following file , based on what audit checklist

- Security Vulnerabilities append to `SEC-AUDIT.md`
- Code Quality & Architecture Flaws append to `CODE-AUDIT.md`
- Runtime & Performance Leaks append to `RUN-AUDIT.md`
- Business Logic & State Vulnerabilities append to `BUS-AUDIT.md`
- Compliance & Accessibility append to `COM-AUDIT.md`
- Robustness & Error Handling append to `ROB-AUDIT.md`

File format following:

```markdown
AUD-001: Next.js 16 App Router setup
Verdict: ✅ Correct / ⚠️ Pending / 🚫 Blocking
Action Needed:
```

---

### Architecture & Commands

> Guidance for Claude Code. Source of truth for scope/design: `prd.md` + `docker-compose.yml`.

**Current state**: Phases 0–8 done; Phase 9 (screen restyle) in progress — see `TASKS.md` / `STATUS.md`. Code lives in `web/` (Django project `onboard`, single app `core`) and `nginx/default.conf.template`. Stack summary: `tech-stack.md`.

**Stack** (single Ubuntu host, four Compose services): `nginx` (reverse proxy) → `web` (Django/gunicorn) → `db` (postgres:16) + `minio` (S3-compatible object store). Django holds users/metadata/quizzes/progress in Postgres; file bytes (PDFs, MP4s) live in MinIO and are served to the browser via short-lived **presigned URLs** — never routed through Django, never public buckets. `web` startup runs `ensure_bucket` (entrypoint) → `migrate` → `clearsessions` → `collectstatic` → gunicorn on `:8000`. nginx is published on host `:8001`; CSP `script-src 'self'` (no inline JS). Frontend: Django templates + Tailwind v4 (`web/assets/tailwind.css`, compiled at image build) + vanilla JS in `web/static/js/`.

**Data model** (`web/core/models.py`): `User` · `Material`(title, chapter, type pdf/video/link/image, file in MinIO or url, locked, is_active) · `Quiz`(0/1 per Material, pass_mark 80) · `Question` · `Choice` · `JoinerProgress`(user, material, status not_started→viewed→completed, score, passed, completed_at) · `Joiner` (User proxy for admin). Joiners = `is_staff=False`; HR/IT = `is_staff=True` (only staff reach `/admin/`; staff may also use the joiner site, but admin reports list joiners only by default). Material with no quiz completes via **Mark complete** after it has been opened; with a quiz, completes only on pass.

**Commands**:
- `cp .env.example .env` then set real secrets — Compose refuses to start without `POSTGRES_PASSWORD` / `MINIO_ROOT_*`.
- `docker compose up --build` — run the whole stack (app on `http://localhost:8001`).
- `docker compose run --rm web python manage.py createsuperuser` — first HR/IT admin.
- `docker compose run --rm web python manage.py makemigrations` — after model changes (`migrate` runs on `web` startup).
- `docker compose run --rm web python manage.py test core[.tests.Class.test_x]` — run tests (46; code is baked into the image, so rebuild first). On the running stack: `docker compose exec -T web python manage.py test core`.
- MinIO console: `http://localhost:9001`, bound to `127.0.0.1` only (SEC-009) — use an SSH tunnel remotely.

---

### Hard Constraints

- Ignore themes.html, mockup.html, wireframe.html during process scaffold，breakdown task, implementing issue, audit check / QA check. 
- Do not modify themes.html, mockup.html, wireframe.html during process scaffold，breakdown task, implementing issue, audit check / QA check. 
- Project security are strickly critical top priority, no vulnerubalities, no backdoor, no SQL injection 
- Conversation summary is compulsary need to update to `@STATUS`, by short and concise
- Do not add or create any element without mentioned in `@TASKS`
- New add or create must obtain confirmation with user before executes
- After completing all subtasks of a given phase, an audit check must be conducted to ensure there are no vulnerabilities or roadblocks before proceeding to the next phase
- Do not simply create test file

---


