# ROB-AUDIT — Robustness & Error Handling

## QA check — isolated admin/frontend sessions (T6.6) — 2026-09-14

ROB-001: every anonymous visit to a login page now writes a `django_session` row, and nothing ever deletes old rows
Verdict: ✅ Correct (fixed)
Action Needed: `CSRF_USE_SESSIONS=True` (T6.6) keeps the CSRF token in a DB session, so a cookieless GET of `/login/` or `/admin/login/` creates a row. Measured: 6 GETs → +6 rows. Nothing runs `clearsessions` (18 expired rows already present), so bots or health checks grow the table without limit.
- [x] ROB-001a **Recommended:** remove `CSRF_USE_SESSIONS` (one line). Session isolation doesn't depend on it. The only cost: logging into one portal rotates the CSRF cookie, so a form already open in the other portal returns 403 once and works after a reload.
- [x] ROB-001b Either way: run `python manage.py clearsessions` in `entrypoint.sh` + note a daily cron in README (expired sessions pre-date T6.6).

ROB-OK (verified good):
- `/admin` → 301 `/admin/` (APPEND_SLASH); unknown `/admin/...` → admin login redirect; no 500s.
- A garbage or expired `admin_sessionid`/`sessionid` cookie just gets a fresh anonymous session (Django's SessionStore).
- Save, delete, 5xx-skip and `SessionInterrupted` still run through Django's own `process_response`; the subclass only renames the cookie.
- The frontend cookie is stripped from `/admin/` requests, so a leftover pre-T6.6 `sessionid` can't cause errors or authenticate admin.

Fix (2026-09-14): removed `CSRF_USE_SESSIONS`, back to the CSRF cookie. The healthcheck on `/admin/login/` every 10s alone was writing ~8,640 rows/day. `clearsessions` now runs after `migrate` in the compose `web` command, plus a daily cron in README (Production step 8). Verified live: 18 expired rows → 0; 6 anonymous GETs → +0 rows. Test `test_admin_login_page_creates_no_session_row`.

Gate: **PASS**, no blocker, nothing pending.

## QA check — ROB-001/BUS-013 fixes (clearsessions on start, cookie CSRF, hidden View site) — 2026-09-14

ROB-002: `clearsessions` sits in the `web` startup `&&` chain, so if it fails gunicorn never starts
Verdict: ✅ Correct
Action Needed: none. It's a single indexed `DELETE FROM django_session WHERE expire_date < now()` (checked with query capture). It can only fail if the DB is unreachable, and then `migrate` just before it fails first. `restart: unless-stopped` retries. `docker compose run --rm web …` overrides the command, so tests and one-off commands don't run it.

ROB-003: the daily cron runs `docker compose exec -T web …` while `web` is down
Verdict: ✅ Correct
Action Needed: none. The cron run fails harmlessly and the next `web` start purges anyway. Expired sessions are already rejected at read time, so the purge only reclaims space.

ROB-OK (verified good):
- Cookie CSRF is back. A form left open in the other portal after a login returns 403 once and works after a reload, with no 500 (documented in T6.6).
- `web` restarted clean: healthy, `restarts=0`, no errors in the logs.
- Hiding "View site" (`site_url=None`) only drops the header link; admin pages render normally (test-verified).

Gate: **PASS**, no blocker, nothing pending.

## QA check — COM-007..012 changes — 2026-09-14

ROB-004: a PDF whose object is missing from MinIO unlocks "Mark complete"
Verdict: ✅ Correct (fixed)
Action Needed: reproduced with a material pointing at `materials/never-uploaded.pdf`. The page returns 200 and the presign returns 404. PDF.js throws, and the `.catch` fallback swaps in the native iframe (it shows MinIO's XML error) **and sets `reviewed = true`**. The joiner can then mark complete a document that was never shown. The server-side gate is unaffected (review is a UX gate), but the experience is wrong and HR gets a false completion.
- [x] ROB-004a in the `.catch`, if `err.name === 'MissingPDFException' || err.name === 'UnexpectedResponseException'` (both present in the vendored pdf.js 4.6.82), show "This file is unavailable — contact HR" in `#pdfview` and **don't** unlock. Keep the iframe fallback only for real "not a PDF" parse errors.

ROB-005: a PDF or video material with an empty `file` → HTTP 500 on its page
Verdict: ✅ Correct (fixed)
Action Needed: reproduced in a rolled-back transaction: `type=pdf, file=''` → 500 and `type=video, file=''` → 500. `source_url` calls `self.file.url` → `ValueError`. This pre-dates COM-007; the new `pdf_open_url` hits the same path.
- [x] ROB-005a in `_open_material`, treat `type != LINK and not file` like a locked or inactive material: return `None` so the view redirects home instead of crashing. One condition.

ROB-OK (verified good):
- No JS: Alpine never binds `:disabled`, so the button is enabled and the hint stays visible. PDF.js doesn't run, but the **Open PDF link still works**, which is sensible degradation. `mark_complete` server rules are unchanged.
- The Open PDF link for a missing object → MinIO 404 XML in the new tab. No app error.
- Log rotation is active on all 4 containers (`docker inspect`), and `docker compose logs` still works.
- Probe object deleted and rolled-back users/materials show leftover = 0.

Fix (2026-09-14), verified:
- ROB-004: the PDF.js `.catch` no longer unlocks. It shows "This file is unavailable. Please contact HR." for `MissingPDFException`/`UnexpectedResponseException`, and "This file can't be displayed. Please contact HR." otherwise (`role="alert"`). Real Chromium (Playwright) running the vendored pdf.js on the public origin: valid PDF → renders; HTML disguised as PDF → `InvalidPDFException` (can't-display message, locked); missing object → `MissingPDFException` (unavailable message, locked).
- ROB-005: `_open_material` returns `None` for a PDF/video with no file, so `material`, `mark_complete` and `quiz` redirect home instead of 500. Test `test_fileless_material_redirects_home_not_500`.
- Tests 37/37.

Gate: **PASS**, no blocker, nothing pending.

## QA check — top bar always pinned (hide-on-scroll removed) — 2026-09-15

ROB-006: top bar without JS, with long usernames, and in print
Verdict: ✅ Correct
Action Needed: none. Verified live:
- JS disabled: the bar is pure CSS, `top=0` after scrolling on `/`, `/material/22/`, `/material/30/`. It now behaves exactly the same as with JS. Before, JS was needed to hide it.
- 150-char username (Django max): bar height stays 61px at 320 and 1280, the name is cut off with an ellipsis, nothing scrolls sideways, and Log out stays fully on screen.
- `docker compose up -d --build web` is required after template/CSS edits (code is baked into the image). This caused the "not pinned" report.
- `manage.py test core` 38/38. Probe users deleted.

Gate: **PASS**, nothing pending.

## QA check — T6.8 congratulations popup — 2026-09-15

ROB-007: browsers without `<dialog>` show the popup permanently
Verdict: ⚠️ Pending (low)
Action Needed: browsers older than Chrome 37 or Safari 15.4 don't know the `<dialog>` element, so it renders as a normal block at the bottom of the checklist on every visit, and Close reloads the page. Current browsers are fine.
- [x] ROB-007a add `dialog:not([open]){display:none}` to the checklist CSS, so it stays hidden unless opened.

ROB-OK (verified live): if `localStorage` throws, the popup still opens with no JS error. It shows again on every visit, which is acceptable. Without `showModal` it stays hidden. With JS off it's hidden and the checklist works. With 0 active materials the template never renders it (`topbar.total` is falsy).

Gate: **PASS**, no blocker. 1 pending (ROB-007, low).

### Decision — 2026-09-15 (user-approved)
- ROB-007 ✅ fixed: `dialog:not([open]){display:none}`. Verified live: with a forced `dialog{display:block}` UA-style simulation, a closed dialog stays `display:none`, and the open popup still shows.

Gate: **PASS**, no open items.

## QA check — T6.9 ribbon burst — 2026-09-15

ROB-OK (verified live): navigating away during the 1.5s delay (tile click at 0.6s) never sets the seen-key, so ribbons and popup play on the next visit. Back navigation mid-delay (bfcache) still opens exactly 1 dialog. Without `showModal` the script exits before spawning ribbons. With no `.topbar` or reduced motion it goes straight to the popup. `color-mix` is already required by the app's tags, so no new browser floor. Blocked storage replays burst + popup on every visit (same degradation accepted in T6.8).

Gate: **PASS**, no open items.

ROB-008: ribbons never play for joiners who already saw the T6.8 popup
Verdict: ✅ Fixed — 2026-09-15 (user-reported: "progress bar runs to the end, nothing happens")
Action Needed: none. Root cause: T6.9 reused the T6.8 once-per-browser key. chris.goh and john.chen were already 10/10 and their browsers had stored that key, so the script exited before the burst. Reproduced (old key set, so 0 ribbons and no popup). No completion POST in today's logs. The code is fine in a fresh browser.
- [x] ROB-008a key renamed `onboard-congrats-v2-<user>-<total>`. Verified live: a browser holding only the old key gets 24 ribbons plus the popup once, then nothing on reload. 38/38 tests.
- Note: Firefox was not tested (not installed). The features used (`color-mix`, CSS vars in keyframes, `<dialog>`) are all supported in current Firefox.

## QA check — ROB-008 fix (seen-key bumped to v2) — 2026-09-15

ROB-OK (verified live): `data-key` is the only consumer (`checklist.html`), so there's no other reader of the old name. Blocked storage: 24 ribbons, no JS error (degrades as accepted in T6.8). A browser holding only the old key plays once (ROB-008a). 38/38 tests.

Gate: **PASS**, no open items.

## QA check — T6.10 link-material loading dots — 2026-09-15

ROB-009: if the link frame fails fast (blocked site, offline), the dots animate forever and the button stays disabled
Verdict: ✅ Correct (fixed)
Action Needed: reproduced by aborting the YouTube request. The frame's `load` fired at 87ms, **before Alpine bound `@load`**, so `reviewed` never flips. The same happens if the frame hangs (checked for 10s). This race is older than T6.10 (the old sentence also stayed), but a spinning "loading" indicator that never ends looks more broken than a static sentence. The server-side gate is unaffected. Normal load: `load` at 944ms, dots hidden, button enabled.
- [ ] ROB-009a **Recommended:** accept for now. YouTube and Google embeds load normally on the office network, and a reload fixes it.
- [x] ROB-009b fix the race: in `x-init`, unlock if the iframe has already loaded (e.g. check a flag set by an inline `onload`). This is a small change.
- [ ] ROB-009c add a timeout fallback (e.g. after 15s, swap the dots for "Taking too long? Reload the page"). This adds new UI, so it needs your approval.

ROB-010: with Alpine blocked, the dots animate forever while the button is already enabled
Verdict: ✅ Correct
Action Needed: none. Alpine is self-hosted (`static/vendor/alpine.min.js`), so this is unlikely. It is the same no-JS degradation as ROB-005 (the old sentence also stayed), and marking complete still works.

Gate: **PASS**, 1 pending (ROB-009, low, decision).

Fix (2026-09-15, user-approved ROB-009b): the link iframe gets a static `onload="this.dataset.loaded = '1'"`, and `x-init` unlocks if the flag is already set, so a load that fires before Alpine binds `@load` is no longer lost. No new UI. There is no CSP in the app or nginx, so the inline handler isn't blocked. Verified live in Chromium: aborted frame ×3 → dots hidden, button enabled; normal load → same; a frame that hangs still shows dots with the button disabled (expected, the page never loaded). 38/38 tests.

Gate: **PASS**, nothing pending.

---

## T6.11 Image material type: robustness check (2026-09-15)

ROB-011: a missing or broken image unlocked "Mark complete"
Verdict: ✅ Correct (fixed)
Action Needed: `<img @error="reviewed = true">`, and `x-init` checked `$el.complete`, which is also true for a broken image. So an image that never displayed could be marked complete, which goes against ROB-004 (a failure stays locked).
- [x] ROB-011a on error, hide the `<img>`, show `role="alert"` "This image is unavailable. Please contact HR." and keep the button locked. Static `onerror`/`onload` data flags cover the ROB-009 race.
- Browser-verified on the live stack: real PNG → image visible, button enabled; missing object → alert visible, button disabled. Probe user/materials/file deleted. Tests 39/39.

ROB-012: switching type on an existing file
Verdict: ✅ Correct (fixed)
Action Needed: switching a `.pdf` to Image, an empty upload, or a file with no extension are all rejected; `.JPEG` in uppercase and storage name suffixes work. But **Image → PDF/Video with the `.png` still attached is accepted**, because PDF/video have no extension check (this is older than T6.11). The joiner then sees "This file can't be displayed" (PDF) or the video unlocks on error (BUS-007).
- [x] ROB-012a **Applied (2026-09-15):** add the same extension allowlist for PDF (`.pdf`) and video (`.mp4`, `.webm`, `.mov`) in `Material.clean()`. It's a small change, but it tightens an existing rule, so it needs your confirmation.
- [ ] ROB-012b ~~accept~~ (not chosen)
- Done: `Material.FILE_EXTENSIONS` (PDF `.pdf`, video `.mp4/.webm/.mov`, image `.jpg/.jpeg/.png`) is checked in `clean()`, not case-sensitive. All 17 existing materials still validate. Tests 40/40.

ROB-013: upload size, link expiry
Verdict: ✅ Correct
Action Needed: None. nginx `client_max_body_size 512m` covers images. The image loads once when the page opens (well within the 15-min presigned URL); a reload gets a fresh URL. The server never decodes the image, so a decompression bomb isn't a server risk.

---

## T6.12 extension check + image description: robustness check (2026-09-15)

ROB-014: stricter extension check on every admin save
Verdict: ✅ Correct
Action Needed: None. All 17 live materials pass `full_clean()`, so no existing material is blocked from editing. A Link material with a leftover `.pdf` isn't checked (Link has no file rule; the remove-file button still works and saves with `update_fields`, skipping `clean()`). No bulk admin action changes the type.

ROB-015: video formats outside the allowlist
Verdict: ✅ Correct (accepted)
Action Needed: `.m4v` / `.mkv` / `.avi` are now rejected, with a clear message listing the allowed formats. `.mp4/.webm` play in all browsers; `.mov` plays when it's H.264, and otherwise BUS-007 unlocks on error. No live video uses another extension. Add more extensions when HR asks.

ROB-016: error message read ".jpg, .jpeg, .png file"
Verdict: ✅ Correct (fixed)
Action Needed: now reads "Image materials must be a .jpg, .jpeg or .png file." (asserted by `test_file_extension_must_match_type`).

## T6.13 QA check — image loading dots (2026-09-15)

ROB-017: failed image keeps showing "Loading" dots
Verdict: ✅ Correct (fixed)
Action Needed: When the image fails (`@error`), `failed` is set in the inner `x-data` but `reviewed` stays false. So `#mc-hint` (`x-show="!reviewed"`) keeps bouncing next to "This image is unavailable. Please contact HR." Screen readers hear "Loading…" for a file that will never load. Before T6.13 the static sentence was stale too, but it didn't claim to be loading. The button stays locked (correct, ROB-011).
- [x] ROB-017a **Recommended:** move `failed` into the card's `x-data` (`{ reviewed: false, failed: false }`), drop the inner `x-data`, and hide the hint with `x-show="!reviewed && !failed"`. Link materials never set `failed`, so they don't change. Add an assert to the image render test.
- [ ] ROB-017b accept: the alert already explains the problem.
- Verified: tests 41/41 (`test_image_alt_uses_description_else_title` asserts the shared scope). In Chromium, a missing image shows no dots, shows the alert and keeps the button disabled; a good image shows no dots and enables the button.

ROB-018: image load before Alpine binds
Verdict: ✅ Correct
Action Needed: None. The ROB-009 `onload`/`onerror` flags plus `x-init` still set `reviewed`/`failed`, so a cached image hides the dots on first paint.

## T6.14 fix: stale file dropped on switch to Link/Video: robustness check (2026-09-15)

ROB-019: orphan delete runs only after the save commits
Verdict: ✅ Correct
Action Needed: None. `save_model` compares the stored name with the new one and deletes with `transaction.on_commit`. A save that fails (validation or rollback) deletes nothing. A MinIO outage during delete behaves like the existing replace-file path.

ROB-020: non-admin saves
Verdict: ✅ Correct
Action Needed: None. `full_clean()` + `save()` outside the admin (shell/ORM) clears the file reference but leaves the object in MinIO. That leaves an unused object but loses no data. The admin is the only place materials are edited.

## SEC-030 fix (Joiners lookup allowlist): robustness check (2026-09-15)

ROB-021: blocked filters fail closed without breaking UI links
Verdict: ✅ Correct
Action Needed: None. Every query link Django generates on the Joiners list (`?_facets=True` page) uses only `is_active__exact`, `o` and `_facets`, so nothing in the UI hits the 400. Change pages with preserved filters (`?_changelist_filters=is_active__exact%3D1`) return 200. A bad `is_active` value still redirects to `?e=1` (SEC-013), and an old `/admin/core/joinerprogress/?user__username=…` bookmark 301s to the plain list (query dropped), not to a 400.

ROB-022: blocked lookup is a bare 400 page
Verdict: ⚠️ Pending (accepted, minor)
Action Needed: A stale hand-typed bookmark such as `?username__startswith=l` gets Django's plain "Bad Request (400)" (with DEBUG off) and no link back, and a change page opened with a bad `_changelist_filters` renders but its "back to list" lands on that 400. Only staff typing URLs by hand can hit this. Each hit logs one `django.security.DisallowedModelAdminLookup` ERROR line ("Filtering by … not allowed"), which is only reachable after admin login, so no anonymous log flooding and a useful audit trail for probes. No code change unless HR reports stale links; the option is to catch `DisallowedModelAdminLookup` in `changelist_view` and redirect to the plain list with a message.

## QA check — Robustness after Phase 7 removal (`1e8dd4f`, 2026-11-23)

Scope: revert of 0f531e6 + 5640690 and the live teardown. Probed live through nginx `:8001` and with the Django test client in a rolled-back transaction. No test files added.

ROB-023: nginx-built redirects drop the public port
Verdict: ✅ Correct (ROB-023a done 2026-11-23: `absolute_redirect off`; `/media` → `Location: /media/`)
Action Needed: `curl -I :8001/media` → `301 Location: http://localhost/media/` (port 8001 lost → dead link). Django redirects are relative and unaffected (`/admin` → `/admin/` OK). The revert removed Phase 7's `absolute_redirect off`. **ROB-023a** (needs user OK): re-add `absolute_redirect off;` to the `server` block in `nginx/default.conf.template`.

ROB-024: nginx keeps a stale `web` IP after web is recreated
Verdict: ✅ Correct (ROB-024a done 2026-11-23: Docker `resolver` + `$up_web`/`$up_minio`. Re-tested: web .6 → .5 served 200 within 10 s, no nginx restart; nginx starts with web down (502); presign via nginx 200)
Action Needed: Reproduced: web came back on `172.19.0.6`, nginx still proxied to `172.19.0.4` → **502** until `docker compose restart nginx`. Static `upstream web { server web:8000; }` resolves once at nginx start, and if `web` doesn't exist at that moment nginx refuses to start. Same for `proxy_pass http://minio:9000`. Phase 7's resolver only covered the country routes. **ROB-024a** (needs user OK): `resolver 127.0.0.11 valid=10s ipv6=off;` + variable upstreams (`set $web web:8000; proxy_pass http://$web;`, same for minio) so a recreated container is picked up within 10 s and a missing one is a 502, not a dead nginx. Until then: README rule — restart nginx after any `up --build web`.

ROB-025: joiner pages and error paths after the template revert
Verdict: ✅ Correct
Action Needed: None. Checklist / material 200, `lang="en"`, no language switch markup. Missing / non-numeric material, missing quiz → 404; GET on `complete/` → 405; anonymous `/` → 302 `/login/?next=/`. nginx 404 page is plain. No errors / tracebacks / `NoReverseMatch` in web logs. Test suite 45/45.

ROB-026: stale Phase 7 client and config state
Verdict: ✅ Correct
Action Needed: None. Leftover browser cookies (`django_language=vi`, `sessionid_vn`, `csrftoken_vn`) are ignored: page still English, session intact. `.env` holds no Phase 7 keys (`DJANGO_LANGUAGE_CODE`, `DJANGO_URL_PREFIX`, `MINIO_ACCESS_KEY`, `GUNICORN_WORKERS` absent), so the removed startup validators leave no silently-ignored settings.

Gate: **PASS**. No blocker. ROB-023a + ROB-024a fixed.

---

## T9.12 audit gate: T9.11 material page theme B "Banner + Floating Dock" (2026-12-03)

ROB-027: gate states under failure (live, rolled-back render)
Verdict: ✅ Correct
Action Needed: None. Each case was rendered by the real view inside a transaction that was always rolled back (live data checked after: 3 materials, 0 quizzes, unchanged) and loaded at the real origin with the live CSP. Real PDF → reviewed and enabled. Missing video → fails open (D9). Link → reviewed on `load`. Missing image → `#mc-failed` shown, image hidden, `#img-failed` alert, button disabled. **Missing PDF → same as the image** (new: before, a failed PDF left the hint saying "Scroll to the end…" with no failure state in the dock).

ROB-028: load order and no-JS
Verdict: ✅ Correct
Action Needed: None. `material.js` still loads in `<head>` without `defer` (ROB-009). Events captured before the dock is parsed are applied at `DOMContentLoaded`, and both new elements exist by then. Without JS, the server-rendered state is unchanged: the hint is shown, the two new messages are `hidden`, and Mark complete is disabled (no false completion, ROB-004/011).

Gate: **PASS**. No open ROB items from T9.12.
