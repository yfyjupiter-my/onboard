# COM-AUDIT — Compliance & Accessibility

## Phase 4 gate — 2026-07-24

Scope: T4.1 `JoinerProgress` CSV export admin action (`core/admin.py`). No templates/UI added this phase.

COM-001: exported CSV contains PII (names, emails)
Verdict: ✅ Acceptable — access-controlled by design
Action Needed: none in code. Export is a Django admin action, reachable only by `is_staff=True` (HR/IT); joiners have no admin access (verified Phase 3). Columns are the minimum HR needs for onboarding reporting (data minimization holds). Retention/deletion of downloaded files is an operational policy, out of code scope — note in README/Phase 5 if a policy is required.

COM-002: accessibility of the export UI
Verdict: ✅ N/A — no new UI
Action Needed: none. The action renders through Django admin's built-in, accessible action dropdown; Phase 4 added no custom templates. Joiner-facing a11y was covered under Phase 3 templates.

Gate verdict: PASS to Phase 5. No compliance or accessibility blocker.

## Final gate — 2026-07-24

COM-003: Google Fonts loaded from external CDN
Verdict: 🚫 Open — privacy/GDPR + contradicts offline design
Action Needed: `base.html` `<link preconnect fonts.googleapis.com>` + stylesheet makes every page call Google, leaking joiner IPs to a third party (GDPR-relevant; German case law) and breaking the "fully offline runtime" claim (T0.7). Fix: vendor Inter/Fraunces as local `@font-face` under `static/`, or drop to a system font stack. Remove the two external `<link>`s.

A11y (verified good): `<html lang="en">`, viewport meta; login labels `for=` match Django field ids; quiz uses `<fieldset>/<legend>` + `required` radios; iframe has `title`; buttons are real `<button>`. No blocker.

Gate: COM-003 is the open compliance action.

### Final-gate fixes applied — 2026-07-24
- COM-003 ✅ Fixed — Google Fonts CDN removed from `base.html`; Inter + Fraunces vendored locally (OFL) under `static/fonts/` via `@font-face`. Runtime fully offline again; no third-party IP leak.

## QA check — admin joiner export (T6.2 / T6.3) — 2026-07-28

Scope: the widened PII export surface (`c2335de`, `da914f6`) and the two new admin templates. Re-opens COM-001, which was accepted on the narrower T4.1 version.

COM-004: bulk PII export is now one click, with no record that it happened
Verdict: ⚠️ Open — GDPR accountability (Art. 5(2) / 30), low effort to close
Action Needed: T4.1's export required ticking rows, so the operator chose a scope every time. `core_joiner_export` now exports **every joiner matching the current filter — with no filter, the entire joiner table** (name, email, per-material status, score, pass/fail) on a single GET, and nothing is written anywhere: no `LogEntry`, no log line, no count shown to the operator. Django's admin history covers add/change/delete only, so a full staff-side dump of every joiner's training record leaves zero trace. Fix (pick one, both cheap):
- `logging.getLogger(__name__).info("csv export by %s: %d joiners, %d rows", request.user, ...)` in `_csv()` — 2 lines, and container logs are already the audit trail for this stack.
- or `LogEntry.objects.log_action(...)` against the Joiner content type for a trail visible in the admin itself.
Data minimization still holds (columns unchanged, all seven are needed for onboarding reporting); this is about accountability for the wider default scope, not the fields.

COM-005: retention of the downloaded CSV is still undocumented
Verdict: ⚠️ Open — carried from COM-001, now more material
Action Needed: COM-001 accepted "retention is an operational policy, out of code scope" when an export was a handful of ticked rows. With whole-table export a click away, `README.md` should say it plainly in the production section: the CSV contains joiner PII, lives outside the app's control once downloaded, and should be deleted when the reporting need ends. Documentation only, no code.

A11y (verified good):
- Both "Export CSV" controls are real `<a href>` in `object-tools-items` — keyboard-reachable, focusable, styled by the admin's own `.object-tools` rules; no `onclick`-only or `<div role=button>`.
- Link text is self-describing out of context ("Export CSV"), so it reads correctly in a screen-reader link list.
- The changelist grid, the read-only `ProgressInline` and the filter sidebar are stock Django admin markup (labelled fields, `<th scope>` headers, sortable column links) — nothing hand-rolled to break.
- `completed` renders as text `"3 / 7"`, not a bar or colour swatch — no colour-only signalling.

Gate verdict: **PASS** — no accessibility blocker. Two documentation/logging actions open (COM-004, COM-005), neither blocks deploy.

### Fixes applied — 2026-07-28
- COM-004 ✅ Fixed — `_csv()` emits `logger.info("joiner CSV export by %s: %d rows", ...)`, so every export (all three paths) is attributable to a staff username in the container log. Django configures no root logger, so an INFO record from `core` would have been dropped silently — `settings.LOGGING` now adds a console handler for the `core` logger at INFO. Verified: the line appears in the test run and in `docker compose logs web`.
- COM-005 ✅ Fixed — `README.md` Step 8 rewritten for the T6.2/T6.3 admin (it still described the removed ticked-rows-only flow): a table of the three export routes, a note that each one is logged, and a "handle the file" warning that the CSV is joiner personal data to be kept off shared drives and deleted when the reporting need ends.

---

## QA check — T6.4 dashboard chapters — 2026-09-14
Scope: `checklist.html` chapter sections (headings, landmarks, progress tag).

COM-006: amber "Chapter N" label and grey tag text fail WCAG AA contrast
Verdict: ⚠️ Pending — design-token issue, needs DESIGN.md sign-off
Action Needed: measured on the white card (`--surface #fff`):
- `--accent #d97706` 11px/700 "Chapter 1" label: **3.19:1**. AA needs 4.5:1 for small text. The existing card kickers (`.tile .kicker`) use the same token and already fail, so T6.4 repeats an existing issue rather than introducing a new one.
- `.tag.neutral` (`--muted #8a7d6d` on its own 12% tint), used for "0 / 3 done" and "Not started": **3.5:1**, fail.
- `.tag.done` (`--ok #0f766e`): 4.64:1, pass.
Fix: darken the text tokens without changing the look. Use `#b45309` for accent text (5.02:1) and `#6f6457` for muted (4.9:1 on the tag tint, 5.41:1 on `--bg`). These are token edits in `app.css` plus DESIGN.md §1, and they affect all 28 uses of the two tokens. Because DESIGN.md is the approved theme, confirm with the user first. An alternative is to split off an `--accent-ink` token for text only and keep the decorative amber shapes unchanged.

A11y (verified good):
- Heading order: one `h1` for the page, then one `h2` per chapter, with no skipped level. Each `h2` has the accessible name "Chapter 1 Internal information", because the label span sits inside the heading.
- Each chapter is a `<section aria-labelledby>`, so it appears as a named region in a screen reader's landmark list.
- Progress is written out as text ("2 / 5 done"). The green tag colour is extra, not the only signal.
- No new motion, focus traps or interactive controls. Cards are still real `<a>` links in DOM order, chapter by chapter.

Gate: **PASS**, no blocker. COM-006 is an existing token contrast issue, now visible in more places.

### Fixes applied — 2026-09-14
- COM-006 ✅ Fixed (user-approved token change) — `--accent #d97706 → #a84e08` and `--muted #8a7d6d → #6f6457` in `app.css` and DESIGN.md (§1 table, contrast notes, kicker note, token block). Re-measured: amber 5.6:1 on white, 5.2:1 on `--bg`, 4.7:1 on the `.tag.todo` tint; muted 5.8:1 on white, 5.4:1 on `--bg`, 4.9:1 on the `.tag.neutral` tint. All pass AA for small text. The first candidate `#b45309` fixed the kicker but left the "In progress" tag at 4.25:1, so it was darkened one more step. This is a global token swap, so kickers, tags, labels, the focus outline and the decorative shapes all get slightly deeper. Served CSS verified.

---

## QA check — Compliance & Accessibility, joiner UI + data retention — 2026-09-14
Scope: `base.html`, `_topbar.html`, `registration/login.html`, `checklist.html`, `material.html`, `quiz.html`, `app.css`; log and session retention, erasure.

COM-007: PDFs are canvas images only, so their text is invisible to screen readers
Verdict: ✅ Correct (fixed)
Action Needed: `material.html` renders each PDF page with PDF.js into a bare `<canvas>`, with no text layer and no accessible name. A screen reader announces nothing, and the text can't be selected, searched or reflowed when zoomed (WCAG 1.1.1 / 1.4.5, Level A/AA). The `#pdfview` scroll box also has no `tabindex`, so in Safari keyboard users can't scroll it, which means they can't reach the end and "Mark complete" stays locked.
- [x] COM-007a give `#pdfview` `tabindex="0"` + `role="region"` + `aria-label="{{ material.title }} (PDF)"`, and give each canvas `role="img" aria-label="Page n of N"`.
- [x] COM-007b **new element, needs confirmation:** add an "Open PDF in browser viewer" link (the presigned `file_url`, sandbox rules unchanged) under the viewer, so screen-reader users get the native, accessible PDF view. Alternative: turn on PDF.js's text layer (more code, plus vendoring `pdf_viewer.css`).

COM-008: a disabled "Mark complete" button gives no reason
Verdict: ✅ Correct (fixed)
Action Needed: the button is disabled with `:disabled="!reviewed"`, and no text says what unlocks it. Screen-reader users hear only "dimmed". Sighted users also have to guess that they need to scroll the PDF or watch the video to the end (WCAG 3.3.2).
- [x] COM-008a add a short hint next to the button, shown while locked ("Scroll to the end to enable" / "Watch to the end to enable" / "Loading…" for links), and point the button at it with `aria-describedby`. **New text element, needs confirmation.**

COM-009: videos have no captions
Verdict: ✅ Correct (fixed)
Action Needed: `<video>` has no `<track kind="captions">`, and `Material` has nowhere to store a caption file. WCAG 1.2.2 (Level A) requires captions for prerecorded video with audio, which matters for deaf or hard-of-hearing joiners and for anyone watching without sound.
- [x] COM-009a decide: (a) add an optional `Material.captions` WebVTT file (MinIO, presigned like the video) plus `<track>`, which is a new field and migration; or (b) policy only: HR uploads videos with burned-in captions, noted in README Step 5. (b) needs no code.

COM-010: the "Signing you in…" status is never announced
Verdict: ✅ Correct (fixed)
Action Needed: `#login-loading` has `aria-hidden="true"` on the container. That hides its child `<p role="status">`, so the 3-second hold after pressing Log in is silent for screen-reader users.
- [x] COM-010a remove `aria-hidden="true"` from `#login-loading` only. Its decorative children (ring, orbits, mark) already have their own `aria-hidden`.

COM-011: login errors aren't announced
Verdict: ✅ Correct (fixed)
Action Needed: after a failed login the page re-renders with `<p class="tag todo">Please enter a correct username…</p>`. There's no `role="alert"`, and the message isn't linked to the fields, so a screen reader doesn't read it (WCAG 3.3.1 / 4.1.3).
- [x] COM-011a add `role="alert"` to the error `<p>` in `registration/login.html`.

COM-012: container logs keep client IPs and staff usernames forever, with no size limit
Verdict: ✅ Correct (fixed)
Action Needed: Docker uses the `json-file` driver with an empty `LogConfig` (no `/etc/docker/daemon.json`, no compose `logging:`). The nginx access log (client IP, path, user agent) and the `core` export audit line (staff username) go to stdout and are never rotated. That's personal data kept without any time limit (GDPR storage limitation), and unbounded disk use.
- [x] COM-012a compose: one shared `x-logging: &logging {driver: json-file, options: {max-size: "10m", max-file: "5"}}` and `logging: *logging` on all 4 services. Trade-off: this also caps the COM-004 export audit trail (~50 MB per service). If exports must be auditable longer, ship logs to a retained store and note that in README.

A11y and compliance (verified good):
- `<html lang="en">`. Global `prefers-reduced-motion` switches off every animation (`app.css:129`), and the login typewriter and loader also have their own reduced-motion rules.
- Focus is visible: tiles and buttons have a 2px `--accent` outline on `:focus-visible`; inputs change border colour on focus.
- The quiz is fully native: `<fieldset>`/`<legend>` per question, radios wrapped in `<label>`, `required`, keyboard-operable.
- Link iframes and the fallback iframe have a `title`. Locked tiles are non-interactive `div`s with a text reason (not colour alone). Chapter landmarks and headings are fine (COM-006 note). Contrast tokens were fixed in COM-006.
- Login inputs have `<label for>`.
- Erasure: deleting a `User` cascades to `JoinerProgress` (`on_delete=CASCADE`). Their session rows then hold only a dead user id and are purged by `clearsessions` (ROB-001). CSV copies outside the system are covered by the README handling note (COM-005).
- Sessions last 2 weeks (Django default) and expired rows are purged on start and by daily cron.

Gate: **PASS**, no blocker for internal use.

### Fixes applied — 2026-09-14 (user-approved: COM-007a/b, COM-008, COM-010, COM-011, COM-012, COM-009 option b)
- COM-007 ✅ `#pdfview` gets `tabindex="0" role="region" aria-label="<title> (PDF)"`; each canvas gets `role="img" aria-label="Page n of N"`. New **"Open PDF in browser viewer"** link (new tab, `rel=noopener`), presigned with `ResponseContentType=application/pdf`. Verified live against an HTML file uploaded as "pdf": the plain presign serves `text/html`, the forced link serves `application/pdf` + nosniff, so the link can't become a same-origin HTML page (SEC-010 holds). Probe object deleted.
- COM-008 ✅ a hint next to "Mark complete" while it's locked ("Scroll to the end of the document…" / "Watch the video to the end…" / "Enables once the page has loaded"), hidden via `x-show` once reviewed; the button has `aria-describedby="mc-hint"`.
- COM-009 ✅ option (b): README Step 5 requires burned-in captions for videos. No code or schema change.
- COM-010 ✅ `aria-hidden` removed from `#login-loading` (it's still `hidden` until submit; decorative children keep their own `aria-hidden`).
- COM-011 ✅ `role="alert"` on login error messages.
- COM-012 ✅ `x-logging` anchor (`json-file`, `max-size 10m`, `max-file 5`) on all 4 services. `docker inspect` confirms the LogConfig on db, minio, web and nginx. The COM-004 export audit trail is now capped at ~50 MB of web logs; ship logs elsewhere if longer retention is needed.
- Tests: `manage.py test core` 35/35 (+3: `test_locked_button_explains_itself`, `test_pdf_has_accessible_open_link_forced_to_pdf`, `test_login_error_is_announced`).

Gate: **PASS**, nothing pending.
## QA check — T6.7 top bar (option B) — 2026-09-15

Scope: `_topbar.html`, `.topbar` CSS, `core.context_processors.topbar_progress`. Probed live (Chromium via nginx :8080, joiner session minted server-side and deleted after).

COM-013: sticky top bar covers keyboard focus when tabbing backwards (WCAG 2.2 SC 2.4.11 Focus Not Obscured)
Verdict: ✅ Correct (fixed)
Action Needed: the browser scrolls a focused element to the viewport top, but the bar comes back on scroll-up and sits over it. Reproduced on the checklist at 1280×500: Shift+Tab put **5 tiles** under the visible bar (tile top −1px, bar bottom 61px), so the focus ring can't be seen.
- [x] COM-013a add `html{scroll-padding-top:80px}` to `app.css` (one line; focus/anchor scrolling then stops below the bar).

COM-014: on screens under 560px the "N of M complete" text is `display:none`, and the rail is `aria-hidden`
Verdict: ✅ Correct (fixed, option a)
Action Needed: on phones the material/quiz/result pages give no progress in text, to sighted users or screen readers. The checklist still has per-chapter counts. Pick one:
- [x] COM-014a (recommended) hide the count visually but keep it for screen readers (clip pattern instead of `display:none`), or
- [ ] COM-014b accept it (the rail is decorative; the checklist carries the numbers).

COM-015: the brand link's accessible name is "Welcome back chris.goh", not where it goes (home/checklist)
Verdict: ✅ Correct (accepted)
Action Needed: none. The same was true of the old "Welcome <user>" link. An `aria-label` that drops the visible text would break SC 2.5.3 (Label in Name).

COM-OK (verified good):
- Contrast: the amber 11px/700 kicker is 5.6:1 on white, and the muted 12px count is above 4.5:1 on white.
- 320px width (400% zoom): no horizontal scroll (`scrollWidth` 320), long usernames get an ellipsis, Log out stays visible.
- The bar stays shown while it holds focus (`:focus-within`), so keyboard users can always reach Log out. Without JS it is just a sticky bar.
- Reduced motion: the global rule now also covers `::before/::after`, so the mark ping is off too. The rail and greeting render in their final state.
- Log out has visible text; the icons are `aria-hidden`. `<header>` landmark. Username auto-escaped.
- Motion is transform/opacity only; the entrance plays once per page load, with no loop or flashing (SC 2.3.1).

Gate: **PASS**, no blocker. 2 pending (COM-013, COM-014).

### Fixes applied — 2026-09-15 (user-approved: COM-013a, COM-014a)
- COM-013 ✅ `html{scroll-padding-top:80px}`. Re-probed Shift+Tab through the checklist at 1280×500: page tiles under the visible bar went from 5 to 0. The probe still flagged the bar's own brand link, which is part of the bar and not hidden by it.
- COM-014 ✅ under 560px `.topbar .count` uses the clip pattern (1×1px, `clip-path:inset(50%)`) instead of `display:none`. At 390px it's in the bar's accessibility tree ("N of M complete"), takes no visible space, and nothing scrolls sideways.
- `manage.py test core` 38/38. The probe session was deleted.

Gate: **PASS**, nothing pending.

## QA check — top bar always pinned (hide-on-scroll removed) — 2026-09-15
Probe: Playwright on the live stack (`:8080`), pages `/`, `/material/22/`, `/material/30/`. Viewports 1280×800, 1280×500, 390×844, 740×360 (landscape phone), 320×256 (1280×1024 at 400% zoom). 60 Tab + 60 Shift+Tab steps per page, checking whether focus lands under the bar.

COM-015: at 400% zoom and on landscape phones, the pinned bar takes a large share of the screen, and tall tiles take focus partly under it
Verdict: ✅ Correct (accepted, option a)
Action Needed: the bar is a fixed 61px, which is 24% of the viewport at 320×256 and 17% at 740×360. At 320×256, Tab focus on checklist tiles lands 3–24px under the bar (90/90 steps partial, **0 fully hidden**), so it passes SC 2.4.11 (AA) but not 2.4.12 (AAA). There's no horizontal scroll, so SC 1.4.10 passes. Pick one:
- [x] COM-015a accept: the user asked for the bar to be always pinned, and AA passes.
- [ ] COM-015b unpin on very short screens only, with one line: `@media (max-height:400px){.topbar{position:static}}`. Desktop and portrait phones stay pinned.

COM-016: Shift+Tab onto the material iframe leaves its top 22–27px under the bar
Verdict: ✅ Correct (accepted)
Action Needed: none. At 1280×500 and 740×360, the iframe top is at 34–39px and the bar bottom is at 61px. The browser doesn't scroll because the frame is mostly visible, so focus is not obscured (AA).

COM-017: quiz and result pages not tested live
Verdict: ⚠️ Pending (low)
Action Needed: the only quiz (material 13) is inactive, so its page returns 404 and nothing live could be tested. Those pages use the same `_topbar.html` and CSS, so the risk is low.
- [ ] COM-017a when an active quiz exists, repeat the Tab/Shift+Tab test on `/material/<id>/quiz/` and the result screen (radio focus under the bar).

COM-OK: 0 fully hidden focus in 3 pages × 4 viewports × 120 steps. `scroll-padding-top:80px` (COM-013) still covers the 61px bar. The bar stays at `top=0` after scrolling on every viewport. `scrollWidth` equals the viewport everywhere. There's no motion left on the bar itself (its slide animation is gone).

Gate: **PASS**, no blocker. 2 pending, both low (COM-015, COM-017).

### Decision — 2026-09-15 (user-approved: COM-015a)
- COM-015 ✅ accepted: the bar stays pinned at every screen size, as requested. No code change.

Gate: **PASS**, 1 pending (COM-017, needs an active quiz to test).

## QA check — T6.8 congratulations popup — 2026-09-15

COM-018: popup body text not linked to the dialog
Verdict: ⚠️ Pending (low)
Action Needed: `<dialog>` has `aria-labelledby` but no `aria-describedby`. Focus lands on **Close**, so screen readers announce "Congratulations, you did it! dialog, Close button" and may skip "You've completed all your onboarding materials."
- [x] COM-018a add `id="congrats-desc"` to the paragraph and `aria-describedby="congrats-desc"` to the dialog.

COM-OK (verified live, Chromium): at 320×568 the dialog sits 16px from each edge with no horizontal scroll. Focus opens on Close. The page behind is inert: Tab never reaches a background link or button (it only leaves to the browser UI, which is normal). Esc and Enter on Close both close it without reloading. The emoji is `aria-hidden`. No animation, so reduced motion isn't affected. Contrast uses existing AA tokens (muted, primary on surface).

Gate: **PASS**, no blocker. 1 pending (COM-018, low).

### Decision — 2026-09-15 (user-approved)
- COM-018 ✅ fixed: the dialog has `aria-describedby="congrats-desc"`. Verified live: the description resolves to "You've completed all your onboarding materials."

Gate: **PASS**, 1 pending (COM-017, needs an active quiz to test).

## QA check — T6.9 ribbon burst — 2026-09-15

COM-019: the delayed popup moves keyboard focus mid-interaction
Verdict: ⚠️ Pending (low)
Action Needed: the popup now opens 1.5s after load. A keyboard user who Tabs within that window (reproduced: focus on "Log out" at 1.0s) is moved into the dialog at 1.5s ("Close"). Esc returns them to the page. There's no data loss, and it happens once per browser.
- [x] COM-019a decide: (a) accept, since it's once, short and dismissable (recommended), or (b) open the popup immediately on the first keydown/pointerdown during the delay, so focus moves in response to the user's own action.

COM-OK (verified live): ribbons are `aria-hidden`. The banner's accessibility tree shows only link, count and Log out during the burst. With reduced motion there are no ribbons and the popup opens at once (T6.9 acceptance). WCAG 2.3.1: small moving pieces, no luminance flashes. WCAG 2.2.2: motion ends by itself in under 5s (removed at 3.5s). Ribbons use `pointer-events:none`, so a tile click at 0.6s went through.

Gate: **PASS**, no blocker. 1 pending (COM-019, low, decision). COM-017 still open (needs an active quiz).

### Decision — 2026-09-15 (user-approved: COM-019a)
- COM-019 ✅ accepted: the popup opens 1.5s after load even if the joiner is already Tabbing. It happens once and Esc dismisses it. No code change.

Gate: **PASS**, 1 pending (COM-017, needs an active quiz to test).

## QA check — ROB-008 fix (seen-key bumped to v2) — 2026-09-15

COM-OK (verified live after the real Mark complete flow): the dialog is still named "Congratulations, you did it!", `aria-describedby="congrats-desc"` resolves, and focus opens on Close. The one-time replay for existing joiners has the same properties as the first showing, so COM-018 (fixed) and COM-019 (accepted) stand. No new finding.

Gate: **PASS**, no new items. COM-017 still open (needs an active quiz).

## QA check — T6.10 link-material loading dots — 2026-09-15

COM-020: sighted joiners no longer read *why* Mark complete is disabled on link materials
Verdict: ✅ Correct (accepted)
Action Needed: COM-008 added the sentence so the disabled button explained itself. The dots now say "wait" but not "the button unlocks when this finishes". Screen readers still get the full reason: `aria-describedby="mc-hint"` resolves to "Loading, Mark complete enables once the page has loaded" (verified live). The frame normally loads in about 1s, so the wait is short.
- [x] COM-020a **Recommended:** accept. You asked for this change, and the dots disappear and the button enables within about 1s.
- [ ] COM-020b add `title="Mark complete enables once the page has loaded"` on `#mc-hint` (hover-only, so little help on phones).

COM-021: the dots are faint (opacity 0.35–1 teal on white), and stay at 0.35 under reduced motion
Verdict: ✅ Correct
Action Needed: none. They are decorative (`aria-hidden`). The information is carried by the disabled button and the screen-reader text, so WCAG 1.4.11 non-text contrast doesn't apply.

COM-OK (verified live, Chromium 1280px + 390px): `role="status"` on the hint; three SVGs `aria-hidden`; `.sr-only` text is in the accessibility tree; with reduced motion there are 0 `mc-bob` animations; no horizontal scroll at 390px; the button position is unchanged (y=810 / 872).

Gate: **PASS**, 1 pending (COM-020, low, decision). COM-017 still open (needs an active quiz).

### Decision — 2026-09-15 (user-approved: COM-020a)
- COM-020 ✅ accepted: no code change. Screen readers keep the full reason; the dots are gone in about 1s.

---

## T6.11 Image material type: accessibility check (2026-09-15)

COM-022: image alt text is only the material title
Verdict: ✅ Correct (fixed)
Action Needed: `alt="{{ material.title }}"` names the image but doesn't describe it. An informative image (org chart, floor plan, poster with text) has no real text alternative for screen-reader users (WCAG 1.1.1, Level A).
- [x] COM-022a **Applied (2026-09-15, confirmed):** add an optional `Material.description` field ("Image description"), used as `alt` when set and falling back to the title. Additive migration.
- [ ] COM-022b ~~accept~~ (not chosen)
- Done: `Material.description` ("image description", max 300, optional, with help text in the admin); `<img alt>` uses the description, or the title if it's blank (escaped). Migration `0009_material_description` (additive). Test `test_image_alt_uses_description_else_title`.

COM-023: no way to open a detailed image at full size
Verdict: ✅ Correct (accepted 2026-09-15)
Action Needed: the image is scaled to the card width. On a phone, small text in a large image can only be read by pinch-zooming the whole page. PDFs have an "Open PDF in browser viewer" link (COM-007b); images have nothing similar.
- [ ] COM-023a **new element, needs confirmation:** add an "Open image full size" link under the image (the same presigned `file_url`, with the image type forced so SEC-021 still holds).
- [x] COM-023b accept: pinch-zoom works.

COM-024: hint, icon, layout
Verdict: ✅ Correct
Action Needed: None. The button has `aria-describedby="mc-hint"` ("Enables once the image has loaded"); the failure message is `role="alert"`; the checklist icon is `aria-hidden` and the kicker text says "Image", so colour isn't the only signal; `width:100%;height:auto` doesn't overflow sideways at 400px.

---

## T6.12 image description: accessibility check (2026-09-15)

COM-025: description reaches screen readers; length guidance
Verdict: ✅ Correct (fixed)
Action Needed: `alt` uses the description, or the title when it's blank (tested). A 300-character limit is fine for storage, but alt text is best kept short (around 150 characters), because screen readers read it in one go with no pausing. The help text now says "Image materials only: a short description of what the image shows (about 150 characters)…". Migration `0010` updates the help text only (no SQL).

COM-026: "image description" field shows for PDF/video/link too
Verdict: ✅ Correct (accepted)
Action Needed: None. The label and help text say "Image materials only"; for other types it's stored but unused. Hiding it per type would need admin JS, which isn't worth it.

COM-007b (reverted 2026-09-15, on user request)
Verdict: ⚠️ Pending (accepted gap)
Action Needed: the "Open PDF in browser viewer — works with screen readers, search and zoom" link under the PDF.js viewer was removed. PDF pages are still canvas images with `role="img"` + "Page n of N" labels (COM-007a), but screen-reader users no longer have a route to the PDF's text (WCAG 1.1.1). If needed later, turn on PDF.js's text layer instead (COM-007b alternative).

## T6.13 QA check — image loading dots (2026-09-15)

COM-027: sighted joiners no longer read why Mark complete is disabled on image materials
Verdict: ✅ Correct (accepted, same as COM-020)
Action Needed: None. You asked for this change. The screen-reader text is "Loading, Mark complete enables once the image has loaded" (`aria-describedby="mc-hint"`, verified in the rendered page). The dots use `aria-hidden` SVGs and stay still under reduced motion (global rule). Colour isn't the only signal because the button's disabled state is shown too.

COM-028: "Loading" status announced for a failed image
Verdict: ✅ Correct (fixed via ROB-017a)
Action Needed: see ROB-017a.

## T6.15 hide "Image description" in admin: accessibility check (2026-09-15)

COM-029: image alt text is now always the material title
Verdict: ⚠️ Pending (accepted by user request)
Action Needed: This reverses COM-022a. Screen-reader users hear only the title (for example "Org chart") instead of what the image shows. Mitigation: give image materials descriptive titles. No code change unless the user wants the row back for image materials only.

## T6.16 joiner page: incomplete materials + full progress table: compliance & accessibility check (2026-09-15)

COM-030: progress table semantics
Verdict: ✅ Correct (fixed 2026-09-15, was ⚠️ Pending)
Action Needed: The table has a real `<thead>`/`<th>` and text values ("Not started", not colour only). "Passed" uses Django's boolean icon, which has alt text. The column headers have no `scope`, and the table has no caption. The field label "Progress:" is a bare `<label>` (Django read-only convention), so screen readers don't tie it to the table.
- [x] COM-030a add `scope="col"` to the `<th>` cells and `aria-label="Progress"` on the `<table>` (`progress_table` in `web/core/admin.py`).

COM-031: personal data shown
Verdict: ✅ Correct
Action Needed: None. The fields (status, score, passed, timestamps) are the same as the old inline, with no new PII columns; it just adds "Not started" rows. Who can see it is covered by SEC-026.

## Phase 7 gate — multi-country i18n / a11y / data protection (2026-10-12)

COM-032: page language declared correctly
Verdict: ✅ Correct
Action Needed: None. `<html lang>` follows the active language (`vi`/`th`/`id`/`en`), so screen readers pick the right voice. The toggle button carries `lang` for its own label, and the server sends `Content-Language`.

COM-033: language toggle accessible
Verdict: ✅ Correct
Action Needed: None. It's a real `<button>` in a POST form, and its label is the language's own name ("English", "Tiếng Việt"), so it's readable whatever language is showing. Below 560px it shows only the globe icon, and the name stays as visually hidden text, so the accessible name is kept (globe `aria-hidden`). Malaysia has no toggle (single language).

COM-034: Thai / Vietnamese rendering
Verdict: ✅ Correct
Action Needed: None. Thai glyphs come from the system font (Inter/Bricolage have none); no font file added. Titles under `:lang(th)`/`:lang(vi)` get line-height 1.25 and normal tracking, so stacked marks don't clip. Browser-checked vi at 390px: the username no longer truncates. A pre-existing 8px overflow with a desktop scrollbar (full-bleed top bar) is the same on Malaysia; phones are unaffected.

COM-035: translation quality
Verdict: 🚫 Blocking for go-live (not for code)
Action Needed: **COM-035a** — the 54 joiner strings in `web/locale/{vi,th,id}/LC_MESSAGES/django.po` are machine-drafted. Each country's HR needs a native speaker to review them, commit the fixes (see SEC-050), then rebuild. Material titles and quiz text are content that each country's HR enters in its own language.

COM-036: cross-border transfer of joiner personal data
Verdict: ⚠️ Pending (legal, not code)
Action Needed: VN/TH/ID joiner data (names, emails, scores, login times) is stored on the Malaysia host. The user confirmed central storage is approved (2026-10-12). **COM-036a** — ask HR/legal to confirm the per-country paperwork is on file before go-live. Vietnam (Decree 13/2023) expects a cross-border transfer impact assessment kept on file and filed with the authority. Thailand (PDPA s.28–29) and Indonesia (Law 27/2022, art. 56) require adequate protection or consent for transfer abroad. Each instance's CSV export and retention follow README Step 8 as for Malaysia.

COM-037: admin language
Verdict: ✅ Correct (by design)
Action Needed: None. `/<cc>/admin/` is always English: its own labels, help text and validation messages are English, so a partly translated admin would be harder to use. Revisit if a country's HR can't work in English.

Gate: **PASS for code**. Go-live blockers per country: COM-035a (native review) and COM-036a (transfer paperwork).

## QA check — T6.19 topbar profile (2026-12-03)

COM-038: avatar contrast and screen-reader text
Verdict: ✅ Correct
Action Needed: None. Initials are `--primary-ink` (#FFF) on `--primary` (#0F766E), 5.5:1, same pair as primary buttons. Avatar is `aria-hidden` (it repeats the name). The home link's accessible name is the user's name + email. Email is 12px `--muted` on `--surface` (above 4.5:1).

COM-039: phone width and reduced motion
Verdict: ✅ Correct
Action Needed: None. Under 560px the email is visually hidden with the COM-014 clip pattern, so screen readers still read it. Name and email truncate with an ellipsis instead of wrapping. The avatar ping and the T6.9 completion pop stop under `prefers-reduced-motion` via the existing global rule.

Gate: **PASS**.

## T9.1 audit gate — login restyle, theme A (2026-12-03)

COM-040: contrast
Verdict: ✅ Correct
Action Needed: None. Same Warm Welcome tokens. On the 8% teal panel tint: text 14.5:1, muted intro 5.2:1, amber kicker 5.0:1, teal title accent 4.9:1. On white: muted hint/help/step captions ≥5.4:1; button white on teal 5.5:1. The error state adds an amber border to the inputs, but the alert text and icon carry the error (colour is not the only signal).

COM-041: semantics, labels, announcements
Verdict: ✅ Correct
Action Needed: None. One `<h1>` (Welcome Onboard) in a `<section>` labelled by it, then `<h2>` Log in, inside `<main>`. Both inputs have `<label for>` and `autocomplete` (`username` / `current-password`) and are `required`. The error stays `role="alert"` (COM-011, test passes), and `#login-loading` keeps `role="status"` (COM-010). Decorative shapes, ticks and icons are `aria-hidden`. The steps list is labelled "What to expect".

COM-042: phone width, focus, motion
Verdict: ✅ Correct
Action Needed: None. Below 720px the card stacks, the steps are hidden, and there is no horizontal scroll at 390px (headless Firefox). Focus: inputs keep the teal ring, and the button keeps the amber `focus-visible` outline. The only new motion (the arrow nudge on hover/focus) is a transform, which the global reduced-motion rule stops.

Gate: **PASS**.

## T9.4 audit gate — top bar restyle, theme A "Brand Band" (2026-12-03)

COM-043: bar squeezes the identity block between 561 and ~650px
Verdict: ✅ Fixed (COM-043a applied 2026-12-03)
Action Needed: Measured live in headless Chromium with a long name. From 561px (the phone layout ends at 560px) to about 650px, the full pill ("10 of 12 complete") and the text "Log out" leave the name block only 0–54px. At 570px the name disappears visually, and the 36px avatar ring touches the Log out button. No page scroll appears, and screen readers still read the name. **COM-043a (recommended)** — move the compact layout breakpoint from 560px to 720px (the same breakpoint the login uses), and add `.topbar .me{min-width:36px}` so the avatar can never overlap Log out. At 721px the name gets about 130px, enough for an ellipsis. CSS only, 2 lines. COM-014 (count kept for screen readers) is unaffected.

COM-044: contrast and non-text contrast
Verdict: ✅ Correct
Action Needed: None. White text on `--primary` 5.47:1 (brand, name, email 12px). Pill text white on the 18% darkened tint 7.31:1. Avatar initials teal on white 5.47:1. White focus ring on teal 5.47:1 (≥3:1). Log out hover 7.10:1. The Log out outline (white 55%) is 2.77:1, but WCAG 1.4.11 does not require it, because the visible "Log out" label identifies the button. On phones the icon itself is white (5.47:1) and the button has `aria-label`. The pill track (2.0:1) is decorative and `aria-hidden`; the count text carries the value.

COM-045: semantics, focus, motion, zoom
Verdict: ✅ Correct
Action Needed: None. Tab order: brand home link ("Onboard"; mark `aria-hidden`), then Log out. The pill and identity are not focusable. Log out's `aria-label` matches its visible text (2.5.3 Label in Name). The pill reads "N of M complete", or "All done · N of M complete" when finished. The `N/M` short form is `aria-hidden`. Below 560px the count, name and email use the COM-014 clip pattern (still read). The bar is 60px tall, so `scroll-padding-top:80px` (COM-013) still clears it. The only new motion is the pill fill `scaleX`, which the global reduced-motion rule stops at its end state. At 320px (400% zoom) there is no horizontal scroll and the bar is 60px, the same as the accepted COM-015.

Gate: **PASS**. Open: COM-043a (recommended fix, awaiting confirmation).

COM-043a fix verified (2026-12-03): compact layout now below 720px (was 560px), and `.topbar .me{min-width:36px}`. Re-measured live with a long name at 320, 390, 561, 600, 650, 700, 721, 760, 800 and 1280px: no horizontal scroll, bar 60px, `.me` never narrower than the avatar (36px), no overlap with Log out. At 721px the name gets 129px with an ellipsis. Tests 46/46. No open COM items from T9.4.

## T9.6 audit gate — top bar progress → bottom centre, style B "Edge Rail + Chip" (2026-12-03)

COM-046: contrast and meaning of the new progress indicator
Verdict: ✅ Correct
Action Needed: None. Chip text is `--primary` on `--surface` (#0f766e on #fff = 5.47:1), both the full "N of M complete" and the `N/M` short form. The rail and the 22px ring are `aria-hidden` and decorative: the chip text carries the value, so colour is not the only signal (1.4.1), and the 3:1 non-text rule doesn't apply. When finished: a check disc plus "All done", with the full count kept in `.sr-only` (COM-014).

COM-047: reading order and focus
Verdict: ✅ Correct
Action Needed: None. The rail and chip sit in the DOM where the pill was (brand → progress → name → Log out), so screen readers hear the same order as T9.3. Nothing new is focusable. `scroll-padding-top` went from 80 to 96px, and the chip's bottom edge is at 76px, so focused or anchored content is not hidden under the chip (2.4.11 Focus Not Obscured).

COM-048: chip vs. avatar at tablet widths (found and fixed during T9.5)
Verdict: ✅ Correct
Action Needed: None. The first build let the chip's top half run under the avatar at 721–960px (with a short name at 721px, the box overlap was 4px). Fixed: `.topbar .me{max-width:min(260px,calc(50vw - 240px))}`. Re-measured live with a long name and a "12 of 15 complete" chip at 390, 721, 800, 960, 1024 and 1280px: no horizontal overlap between chip and avatar (20px gap at 721px), no horizontal scroll, and the page title starts at 117px (chip bottom 76px). Trade-off: at 721px the name gets 74px before the ellipsis (was 129px). From 980px up it is unchanged (214px). Below 720px the name is screen-reader only, as before.

COM-049: small screens, zoom, reduced motion
Verdict: ✅ Correct
Action Needed: None. At 320 and 390px the chip is 75px wide ("0/1") and centred, with no horizontal scroll. 200% zoom on a 1280px screen gives 640 CSS px, which uses the same compact layout. Under `prefers-reduced-motion` the global rule removes the fill and ring animations, so the final `scaleX(--p)` and `stroke-dashoffset` show immediately. `checklist.js` still skips the ribbon burst and opens the popup directly.

Gate: **PASS**. No open COM items from T9.6.

## T9.8 audit gate — checklist theme B "Banner + Row Cards" (T9.7, 2026-12-03)

COM-050: contrast of the new checklist text and marks
Verdict: ✅ Correct
Action Needed: None. Measured: amber kicker on the banner tint 5.00:1, muted intro on the tint 5.17:1, `<em>` teal on the tint 4.90:1, title 14.45:1. Status labels on white: teal 5.47, amber 5.59, muted 5.77. Locked text on `--bg` 5.41. Status marks are `aria-hidden` and always sit next to their text label (1.4.1). The "Not started" ring was 2.66:1 on white in the playground. It is now 70% muted (about 3.3:1), the same as the locked ring, so it clears 3:1 (1.4.11) even though the text carries the meaning.

COM-051: structure, names and reading order
Verdict: ✅ Correct
Action Needed: None. One `h1` (banner), then one `h2` per chapter ("Chapter N" kicker + name), as before. Items are now a `<ul>`/`<li>` list, so screen readers announce the count. Each unlocked item is one link, and its name reads kicker, title, status ("PDF · Quiz, Leave and benefits policy, Completed"). Every SVG is `aria-hidden`. The status key is a `<ul aria-label="Status key">`. The banner is a `<div>`, not a second `<header>`, so there is still only one banner landmark (the top bar).

COM-052: locked items
Verdict: ✅ Correct
Action Needed: None. A locked item is not a link (not focusable) and shows "Locked · complete the rest of this chapter first" in visible text, plus a lock icon and a dashed border. It has no opacity fade (COM-006). Background is opaque `--bg`, so the floating page shapes no longer show through behind the muted text (found in the live render). Note: `aria-disabled` on a generic `<div>` is ignored by assistive tech. The visible text carries the state, same as before T9.7.

COM-053: reflow, focus, motion, touch
Verdict: ✅ Correct
Action Needed: None. Rendered the live template with 9 sample rows (all four states, plus a 104-character title) at 1240, 390 and 320px: no horizontal scroll with overlay scrollbars, and long titles wrap (`overflow-wrap:anywhere`). The 8px seen only with a classic desktop scrollbar comes from the top bar's `50vw` full-bleed and was there before this change (see STATUS). Below 720px: one column, status under the title, arrow hidden. Rows are at least 72px tall (2.5.8). Focus is the existing `.tile:focus-visible` amber 2px ring (5.23:1 on `--bg`), and `scroll-padding-top:96px` keeps it clear of the bar. Hover lift and arrow nudge are transitions, which the global reduced-motion rule removes.

Gate: **PASS**. No open COM items from T9.8.

## T9.10 audit gate — top bar: brand removed, profile on the left (T9.9, 2026-12-03)

COM-054: reading order, focus order, landmarks
Verdict: ✅ Correct
Action Needed: None. DOM order is profile (name, email; avatar `aria-hidden`) → progress chip → Log out, so screen readers hear who is signed in, then progress, then the action. The profile block isn't a link (user decision), so the bar's only focusable control is now Log out (white focus ring, 5.47:1). Log out's `aria-label` still matches its visible text (2.5.3). The `<header>` is still the page's only banner landmark.

COM-055: way back to the checklist without the brand link
Verdict: ✅ Correct
Action Needed: None. The brand was the bar's home link. Every page still has a visible route back: the material page has "← Back", the quiz has "Cancel" (to the material), and the result page has "Back to checklist". The checklist page is the home page itself. 2.4.5 (Multiple Ways) doesn't apply to a 4-screen linear flow; consistent navigation (3.2.3) holds because the bar is the same on every page.

COM-056: layout, overlap, reflow, contrast
Verdict: ✅ Correct
Action Needed: None. Measured the live template at 320/390/721/760/800/960/1024/1280px. With the real user, the profile-to-chip gap is ≥60px. With a very long name + email, it is ≥17px (the name ends in "…"). No horizontal scroll with overlay scrollbars. With Log out no longer between the profile and the chip, `.me` max-width is relaxed to `min(260px, 50vw − 120px)`: the long name gets 195px at 721px (was 74px). Below 720px the name and email stay screen-reader only (COM-014), and the avatar sits at the left edge. Colours unchanged (white on teal 5.47:1). Animations unchanged; reduced motion is still handled by the global rule.

Gate: **PASS**. No open COM items from T9.10.

COM-057: T9.9 follow-up, profile vertical centring (2026-12-03)
Verdict: ✅ Correct
Action Needed: None. CSS only (bar padding 10/14px, `.ident{margin-top:-3px}`). Bar height, chip position, `scroll-padding-top` and the 36px avatar / Log out target sizes are unchanged. Text and colours are unchanged. Pixel-measured: avatar, name/email and Log out all centre at 28px, the middle of the visible teal.

---

## T9.12 audit gate: T9.11 material page theme B "Banner + Floating Dock" (2026-12-03)

COM-058: contrast
Verdict: ✅ Correct
Action Needed: None. Calculated on the vendored tokens: title 14.45:1 and chapter line 5.17:1 on the banner tint; amber kicker 5.00:1; dock text muted 5.77:1, amber 5.59:1, teal 5.47:1 on white; "Not started" ring 3.39:1 (non-text). **Fixed during T9.11:** the status tags were 4.24:1 (In progress) and 4.18:1 (Completed) on the banner tint. Their wash is now mixed into `--surface`, giving 4.72 / 4.64:1, the same as everywhere else.

COM-059: status is never colour alone; messages are announced
Verdict: ✅ Correct
Action Needed: None. Each dock state pairs a mark with a different shape (empty ring, half disc, "!" ring, check disc) with visible text. `#mc-ready` is `role="status"`, so unlocking is announced, which it wasn't before. `#mc-failed` is not an alert, because the viewer already announces the failure (`#img-failed` / PDF region), so it isn't heard twice. Mark complete's `aria-describedby` now follows the visible message (COM-008). Before, it kept pointing at the hidden "Scroll to the end…" hint after unlocking.

COM-060: keyboard, focus not obscured (2.4.11), target size
Verdict: ✅ Correct
Action Needed: None. Playwright Tab-through at 1280×720 and 390×700 (PDF, video, quiz): Log out → Checklist → viewer → action. Each stop has a visible ring, and none is fully covered by the sticky dock (`html` gets `scroll-padding-bottom:110px` while a dock is on the page). Targets are 36px (Checklist) and 44px (dock actions). Landmarks: `h1`, the viewer `section` and the dock `region`, each named.

COM-061: reflow, reduced motion
Verdict: ✅ Correct
Action Needed: None. Live-rendered at 320/390/1280px: no horizontal scroll, and a long title wraps (28px below 720px). The dock stacks with a full-width button. Motion is only the arrow nudge and the existing loading dots; the global reduced-motion rule stops both.
Accepted: on short screens the sticky dock covers the bottom ~70px of the viewer (for example, a native video's controls) until the joiner scrolls the page. That is the design from the pick; the content is never hidden for good.

Gate: **PASS**. No open COM items from T9.12.

---

## T9.14 audit gate: T9.13 page background theme A "Horizon Band" (2026-12-03)

COM-062: contrast on and around the band
Verdict: ✅ Correct
Action Needed: None. Band fill `#E6EBE4` (`--primary` 9% on `--bg`): `--text` 13.4:1, `--muted` 4.8:1, `--accent` 4.6:1, `--primary` 4.53:1 (at the limit: keep teal text off the band), so any text that lands on it passes 1.4.3. On every live page the band sits behind the top bar's chip (white, unchanged) and the first card, so in practice no text is on it. The checklist and material banners are now `--surface` white: their kicker, title, muted intro and status key are back to the on-white values (amber 5.6:1, muted 5.8:1), and the material tags keep 4.72 / 4.64:1 (wash mixed into `--surface`, COM-058). The band is decoration (non-text contrast 1.4.11 does not apply).

COM-063: decoration is not announced and can't block input
Verdict: ✅ Correct
Action Needed: None. The band and hairline are `body::before/::after` with `content:""`, so nothing reaches the accessibility tree. `pointer-events:none` + `z-index:-1` (below `.wrap`'s `z-index:1`) means no control can sit under it. Removed markup: 5 `.bgshape` `<i>` elements and `#spot`. They were not `aria-hidden` (only `#spot` was), so screen readers no longer meet 5 empty items before the top bar.

COM-064: motion (2.2.2 / 2.3.3), hover-only effects
Verdict: ✅ Correct
Action Needed: None. Before: 5 shapes looped forever (13–34s) and a cursor spotlight followed the pointer. Both are gone; the background has no animation and no pointer effect. The `pointermove` listener is removed from `checklist.js`, so the checklist no longer rewrites a style on `<body>` on every pointer move.

COM-065: reflow (1.4.10), focus not obscured (2.4.11)
Verdict: ✅ Correct
Action Needed: None. Live CSS (fresh image, `app.4349a7560f55.css`) measured in Firefox at 320/390/1280px on the real login page and on checklist/material pages rendered by the real views (rolled-back transaction, no data changed): the band's width always equals the viewport (`left/right:0`). Fixed in the task: the first version overhung 12% each side, which widened the page to 1420px in a 1268px window, because `body`'s `overflow-x:clip` propagates to the viewport and does not clip `body`'s own pseudo-elements. The band can't cover focus (it is behind everything).
COM-065a (pre-existing, not from T9.13): with classic scrollbars, the full-bleed top bar (`margin:calc(50% - 50vw)`, T9.3) is 6px wider than the page (scrollWidth 314 vs 308 at 320px, 1274 vs 1268 at 1280px). Not user-visible: the viewport's propagated `overflow-x:clip` stops sideways scrolling. Optional, needs OK + a TASKS entry. Login has no top bar and measures equal.

COM-066: visual check against the pick
Verdict: ✅ Correct
Action Needed: None. Desktop and 390px screenshots match `background-themes/background-a.html`. Found and fixed in the task: at 250px the hairline peeked 4px below the live checklist/material banners (shorter than in the playground), so the band is 200px on desktop and its lowest point now stays behind the first card. Login: the card straddles the band at 46dvh (34dvh below 720px).

Gate: **PASS**. Open: COM-065a (optional, pre-existing).

---

## T9.17 audit gate: T9.15 Firefox chip ring + T9.16 top bar overhang (COM-065a) (2026-12-03)

COM-067: progress ring shows the real value in Firefox (1.1.1 / 1.3.1 consistency)
Verdict: ✅ Correct
Action Needed: None. Before, Firefox dropped the unitless `calc(100 * …)`, so the chip's ring always looked complete even at "0 of 3 complete": the picture contradicted the text. Now it's `calc(100px * …)`. Measured in Firefox on pages rendered by the real view (rolled-back transaction, no data changed), animations off: 0/3 → offset 100px (empty), 1/3 → 66.7px (a third), and the rail matches. The draw-in animation still runs (`tb-draw` from 100px) and the global reduced-motion rule still stops it. The ring stays `aria-hidden`; the text carries the value (COM-014).

COM-068: reflow (1.4.10) after COM-065a
Verdict: ✅ Correct
Action Needed: None. `html{overflow-x:clip}` lets `body`'s own `overflow-x:clip` cut the top bar's half-scrollbar overhang. Firefox with classic scrollbars: scrollWidth = clientWidth on login, checklist and material at 320 and 1280px (was 314/308 and 1274/1268). The bar is still full-bleed, its content still lines up with `.wrap` (left 18 / 134px), the chip is centred (154 / 634px), the bar stays sticky (top of the viewport after a 300px scroll), and fixed elements are unaffected. COM-065a closed.

Gate: **PASS**. No open COM items.
