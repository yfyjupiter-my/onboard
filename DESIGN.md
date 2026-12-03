# DESIGN.md — Onboard Visual Design System

**Theme: Warm Welcome** — teal + amber on warm paper. Human, calm, trustworthy; corporate without being sterile. Extracted from `themes.html` (Set B). Source of truth for all joiner-facing UI (Django templates + Tailwind v4 + vanilla JS; tokens live in `web/assets/tailwind.css` `@theme`, e.g. `bg-primary`, `text-muted`, `border-line`, `font-display`). HR/IT side stays Django admin — not themed here.

---

## 1. Color System

| Token | Hex | Role |
|---|---|---|
| `--bg` | `#FBF7F0` | App background (warm paper); the Horizon band (`--primary` 9% on `--bg` = `#E6EBE4`) sits on top of it, see §4 Page background |
| `--surface` | `#FFFFFF` | Cards, top bar, inputs, media chrome |
| `--text` | `#25201B` | Primary text |
| `--muted` | `#6F6457` | Secondary text, labels, captions |
| `--primary` | `#0F766E` | Buttons, links, progress fill, focus ring, brand mark |
| `--primary-ink` | `#FFFFFF` | Text/icon on primary |
| `--accent` | `#A84E08` | Amber — "to do" / attention tags, secondary CTA only |
| `--line` | `#ECE3D6` | Borders, dividers |
| `--ok` | `#0F766E` | Success / completed (same teal — keep the palette tight) |

Status tag colors derive from tokens via `color-mix` (12% tint bg, 45% border):
- **Done** → `--ok` teal · **To do / Quiz** → `--accent` amber · **Neutral** → `--muted`.

Rules:
- Body text on `--surface`/`--bg` clears 4.5:1; `--muted` 5.4:1 on `--bg`, 4.9:1 on its own 12% tag tint (COM-006, was `#8A7D6D` 3.5:1). Never put `--muted` on `--accent`.
- Color is never the only signal — pair every status color with an icon or label.
- No gradients, no colored shadows (flat design).

---

## 2. Typography

**Optical Grotesque** — Bricolage Grotesque titles + Inter body. Both vendored as local files under `web/static/fonts/` (`bricolage.woff2`, the true variable font: `opsz` 12–96, `wght` 200–800, `wdth` 75–100; `inter.woff2`); **no CDN import**, no external requests (COM-003).

| Use | Font | Weight | Size |
|---|---|---|---|
| Login title | **Bricolage Grotesque** | 800 | 44px |
| Screen titles (`.title`) | Bricolage Grotesque | 800 | 26–34px |
| Card headline | Bricolage Grotesque | 800 | 19px |
| Body, UI, buttons, items | **Inter** | 400–600 | 16px |
| Labels / kickers | Inter | 700 | 11px, uppercase, `.1em` |
| Score numeral | Inter | 700 | 34px, `tabular-nums` |
| Body line-height | — | — | 1.6 |

Title settings: `font-weight:800`, `letter-spacing:-.04em`, `line-height:.95`, `font-optical-sizing:auto`, `text-wrap:balance`.

⚠️ **Never add `font-variation-settings`** to these rules. It outranks `font-weight` and silently resets every axis you don't list to its default — that renders titles at the wrong weight and kills the `<em>` accent. `font-optical-sizing:auto` already drives `opsz` from the font size. Likewise, only the real variable font works: Google's legacy-UA `.ttf` download is a single static instance where `font-weight` does nothing.

**Accent word** — `<em>` inside any title renders as `font-weight:500` + `--primary`, *not* italic. Use it for one word per title (`Welcome <em>Onboard</em>`, `Your onboarding <em>checklist</em>`). The weight drop is the effect; the colour reinforces it.

Kickers are `--accent` amber at 11px/700/uppercase only — amber is 5.6:1 on white, 4.7:1 on its own 12% `.tag.todo` tint (COM-006: darkened from `#D97706`, which was 3.19:1 and failed AA) — still never body text. Fallbacks: `"Bricolage Grotesque", system-ui, sans-serif` / `Inter, system-ui, sans-serif`.

> Replaced the original Fraunces + Inter pairing (2026-07-27). Fraunces was the warmth signal; warmth now comes from the palette and radii, with the grotesque carrying a modern, deliberately-designed voice.

---

## 3. Spacing & Radius

- Scale (px): **2 · 4 · 6 · 8 · 10 · 12 · 14 · 18 · 22**. Card padding `22px`; frame padding `18px`.
- Radius: `--radius: 16px` (cards, items, media, top bar), inputs `9px`, buttons `10px`, tags/ticks `99px` (pill). Warm theme is intentionally rounder than the other themes.
- Shadow (single, soft, warm): `--shadow: 0 2px 6px rgba(120,90,40,.08)`.
- Centered card max-width `320px`; page content max-width `1000px`.

---

## 4. Component Styles

Design tokens live on a root/app wrapper; components read the vars.

```css
:root{
  --bg:#fbf7f0; --surface:#ffffff; --text:#25201b; --muted:#6f6457;
  --primary:#0f766e; --primary-ink:#fff; --accent:#a84e08;
  --line:#ece3d6; --ok:#0f766e; --radius:16px;
  --shadow:0 2px 6px rgba(120,90,40,.08);
}
```

**Page background (T9.13, theme A "Horizon Band")** — CSS only on `<body>`, no extra element. `body::before` is a flat pale teal band (`--primary` 9% on `--bg` = `#E6EBE4`) across the full width from the top of the page, with a soft convex lower edge (`border-radius:0 0 50% 50% / 0 0 70px 70px`). `body::after` is a 2px amber hairline (`--accent` 32%) that follows the same curve 16px lower. Height `--horizon`: 200px on desktop, 210px below 720px (radii 40/46px), and 46dvh / 34dvh on the login page (`body:has(.login)`), so the first card on each page (checklist banner, material banner, quiz card, result card, login card) sits on the horizon and hides the curve's lowest point. It is absolutely placed, so it scrolls away, with `z-index:-1` and `pointer-events:none`, and nothing moves. Never wider than the viewport (`left/right:0`): `body`'s `overflow-x:clip` propagates to the viewport and does not clip `body`'s own pseudo-elements. Text that lands on the band: `--text` 13.4:1, `--muted` 4.8:1, `--accent` 4.6:1, `--primary` 4.53:1 (at the limit, so don't put teal text on the band). Replaces the 5 floating shapes and the cursor spotlight (both removed in T9.13). Django admin does not load `app.css`, so it is untouched.

**Card** — `background:var(--surface); border:1px solid var(--line); border-radius:var(--radius); box-shadow:var(--shadow); padding:22px`. Centered variant: `max-width:320px; margin:0 auto`.

**Button** — height 44px, radius 10px, weight 600. Primary: `background:var(--primary); color:var(--primary-ink)`, hover `filter:brightness(1.07)`. Ghost: transparent + `1px var(--line)`, hover `background:color-mix(in srgb,var(--text) 6%,transparent)`. Accent variant for secondary CTA only. `.sm` = 36px / auto width. Focus: `outline:2px solid var(--accent); outline-offset:2px`.

**Input** — height 42px, `1px var(--line)`, radius 9px. Focus: `border-color:var(--primary)` + `box-shadow:0 0 0 3px color-mix(in srgb,var(--primary) 22%,transparent)`. Always paired with a `<label>` (12px, 600, `--muted`).

**Top bar (T9.3, theme A "Brand Band")** — full-bleed sticky bar filled with `--primary`, white text (5.47:1), no border, `padding:10px` top / `14px` bottom (the bottom 4px is the progress rail, so the row centres in the visible teal at 28px; bar height stays 60px) + the `.wrap` edge alignment. No brand in the bar (T9.9: mark + wordmark removed; each page has its own way back). Left: avatar + name/email, not a link; the name/email block has `margin-top:-3px` so its letters centre on the avatar (`.me` max-width `min(260px, 50vw − 120px)` so it never reaches the centre chip). Right: outlined Log out (`.btn.sm`, white 55% border, `#000` 16% hover). Focus ring on the bar is **white**, not amber (amber on teal is ~1.3:1). **Progress (T9.5, style B "Edge Rail + Chip")**: at the bottom centre of the bar. Both parts read `--p` (0–1), which is set on `<header>`. *Rail*: 4px, full-bleed, on the bar's bottom edge, with a `#000` 22% track and a white `scaleX` fill (`aria-hidden`). *Chip*: 32px pill centred on that edge (`translate(-50%,-50%)`, half on the bar, half below), `--surface` background, `--line` border, `--shadow`, `--primary` 13px/600 tabular text (5.47:1), a 22px decorative ring (`pathLength=100`, `--line` track, `--primary` arc; offset `calc(100px * (1 - var(--p)))`: always write the `px`, since Firefox drops a unitless `calc()` here and draws a full ring, T9.15) and "N of M complete". When finished: a teal check disc + "All done", with the count in `.sr-only`. The chip overhangs the bar by 16px, so the bar's bottom margin is 34px and `html{scroll-padding-top:96px}`. The chip anchors the T6.9 ribbon burst, which spreads to both sides. Below 720px (COM-043a; was 560px, which squeezed the name and let the avatar touch Log out at 561–650px; `.me` keeps `min-width:36px`): chip shows `N/M` (full count kept for screen readers, COM-014), name/email screen-reader only, Log out icon-only with `aria-label`. White and `#000` tints are the bar's only non-token colours. The full-bleed margin uses `50vw`, which includes the scrollbar; `html{overflow-x:clip}` lets `body`'s `overflow-x:clip` cut that overhang (T9.16, COM-065a), so the page is never wider than the viewport.

**Brand** — 28px teal rounded-8 mark (check icon) + wordmark, weight 700.

**Avatar (topbar profile, T6.19; colours T9.3)** — sits beside the name on the left of the top bar (T9.9; was right). 36px circle (`border-radius:99px`), white disc with `--primary` initials (5.47:1), Inter 700 13px, ring `box-shadow:0 0 0 2px var(--primary),0 0 0 3px rgb(255 255 255 / .5)` (flat, no coloured shadow). Initials = first letter of first + last name, else first 2 letters of the username, uppercased. Beside it: name (600, ellipsis; falls back to username) over email (12px white, ellipsis; both visually hidden <720px, still read by screen readers). No photos, no external avatar services.

**Login (T9.1, theme A "Warm Split")** — one card (`max-width:880px`, padding 0) split into a brand panel (1.05fr) and a form panel (1fr). Brand panel: `--primary` 8% tint on `--surface`, right border `--line`, padding 32px, gap 22px. It holds the brand mark (28px teal rounded-8 + check) with the wordmark, the amber kicker, a 44px title with the `<em>` accent, a `--muted` intro (max 30ch), and 3 "what to expect" rows (surface, `--line` border, radius 12px, empty 24px tick, none shown done). Two flat decorative shapes (amber ring, teal rounded square) are clipped by the panel. Form panel: padding 32px, 26px Bricolage "Log in", muted hint, labelled inputs, a full-width primary button with an arrow icon that nudges 3px on hover/focus, and a 13px muted help line. Error: `.tag.todo` with an alert icon and `role="alert"`, plus an `--accent` input border. Below 720px: one column, panel padding 22px, title 36px, steps hidden. Panel padding 32px is the one value above the spacing scale, used only here. No inline styles.

**Icon button** — 34px, `1px var(--line)`, radius 8px, `--muted` icon; hover 6% text tint. **Must** carry `title`/`aria-label` (icon-only).

**Progress** — 8px track (10% text tint) + teal fill, radius 99px. Meta row below: label left, "3 of 5 complete" right, 12px `--muted`.

**Checklist page (T9.7, theme B "Banner + Row Cards")** — the title is separate from the item cards. *Banner*: a white `.card` (it sat on a `--primary` 8% tint until T9.13; on the Horizon band a tinted card disappears), padding 30px, margin-bottom 34px, and two flat shapes clipped by it (amber 2px ring, teal 12% rotated rounded square). It holds the amber kicker, a 46px title with the `<em>` accent, a `--muted` intro (max 44ch) and a status key (white box, `--line` border, radius 12px, 13px muted labels, 20px marks). *Chapters*: no container. A heading row with the kicker "Chapter N", a 26px name, a 1px `--line` rule that fills the gap, and a "N / M done" tag (`.done` when finished). Chapters are 34px apart. *Row card* (`.cl-row`, one per `<li>`, 2 columns `minmax(420px,1fr)`, 12px gap): surface, `--line` border, radius 16px, `--shadow`, min-height 92px. It holds a 56px radius-14 icon tile (teal 10% tint, amber for video), the kicker + 19px Bricolage title, and the status: mark + 12px/600 label + arrow (nudges 3px on hover/focus). *Status mark* (24px, a different shape per state, always next to its label): Completed = teal disc + white check (teal label); In progress = amber ring with a half fill (amber label); Not started = empty ring, 70% muted (muted label); Locked = dashed ring + lock. Finished cards get a teal 40% border. Locked cards are opaque `--bg`, dashed, with no shadow, no hover and no link, and show "Locked · complete the rest of this chapter first". Hover: `--primary` border + `translateY(-2px)`. Below 720px: one column, banner padding 22px and a 36px title, status key in 2 columns, the rule hidden, a 48px icon tile, the status under the title, the arrow hidden. Classes are `cl-`-prefixed so they can't collide with Tailwind utilities. No inline styles.

**Tag** — 11px pill, `.done` teal tint, `.todo` amber tint, neutral muted.

**Material page (T9.11, theme B "Banner + Floating Dock")**: three parts, top to bottom. *Banner*: a white `.card` (tinted until T9.13, see Page background), padding 20/26/26px, and two flat clipped shapes (amber 2px ring, teal 12% rotated rounded square), like the checklist banner. It holds a white ghost "← Checklist" button, a 13px muted chapter line ("Chapter N · name"), a 64px radius-16 white type tile (teal icon, amber for video), the amber kicker (PDF document / Video / Image / Web page, plus "· Quiz"), a 38px title, and a status tag (Completed with check, or In progress). The tags' 12% wash is mixed into `--surface`, not `transparent`, so the 11px text stays above 4.5:1 on any banner fill. *Viewer card*: padding 12px; the PDF region and iframe are 70vh, the video is up to 70vh on black, and the image is full width. All have a `--line` border and radius 12px. *Dock*: sticky at `bottom:16px`, max-width 760px, surface, `--line` border, radius 16px, `--shadow` plus a 4px `--bg` 85% ring so it reads over the viewer. On the left, a status mark + 14px text: Not started (muted ring + the `#mc-hint` sentence or "Loading the page/image" + dots), "Reviewed · ready to mark complete" (half disc), "File unavailable · please contact HR" (amber ring + "!"), "Pass the quiz to complete this item", or "Completed" (teal). On the right, the action: Mark complete (primary, disabled until reviewed), Take the quiz (primary), Retake quiz (ghost), or Back to checklist (ghost). `html` gets `scroll-padding-bottom:110px` while a dock is on the page. Below 720px: no chapter line or square shape, a 48px tile, a 28px title, the tag under the title, and the dock stacks (status above a full-width button, `bottom:10px`). Classes are `mt-`-prefixed. No inline styles. Real media is a presigned MinIO URL; never a public bucket.

**Quiz result** — centered card: 72px teal-tint success badge, Bricolage Grotesque title, 34px teal score numeral, two tags (Passed / Recorded), ghost "Back to checklist" button.

**Icons** — inline SVG only (Lucide-style: check, book, play, file, log-out, download), 24×24 viewBox, `stroke-width:2` (check uses 3). **No emoji.**

---

## 5. Animation

- Transitions **150–200ms** on `color`, `background`, `border-color`, `box-shadow`, `filter`, `transform` only. No width/height animation.
- Item hover lift `translateY(-1px)`; button hover brightness; input focus ring fade.
- Respect `prefers-reduced-motion: reduce` → disable transforms/transitions.

---

## 6. Prohibitions

- ❌ No emoji as icons — SVG only.
- ❌ No gradients, glassmorphism, or colored/heavy shadows (flat, one soft shadow only).
- ❌ No decoration behind the content other than the Horizon band: no floating/animated background shapes, cursor effects or patterns (removed in T9.13). Decorative shapes live inside cards and are clipped by them.
- ❌ No Bricolage Grotesque on body/UI text — titles and card headlines only.
- ❌ No accent-amber for large fills or body text — attention/CTA accents only.
- ❌ No `--muted` for body copy or on colored backgrounds (contrast).
- ❌ No layout-shifting hover (scale that reflows); use `translateY`/color.
- ❌ No hover-only affordances — must work on tap/keyboard; visible focus everywhere.
- ❌ Don't restyle Django admin — theme applies to joiner templates only.
</content>
