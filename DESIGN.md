# DESIGN.md — HALAL QUANT Terminal Design System

> **Status:** Implemented v1.0 in `apps/web/` (Phase 2 complete; Phase 3 verification results below).
> **Scope:** Private, invite-only bilingual (English LTR / Arabic RTL) quantitative research and paper-trading terminal. No public marketing site.

---

## Decision Log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-27 | Target frontend stack: **Next.js (App Router) + React + TypeScript** on Vercel (proxying same-origin `/api/v1/*` and `/health/*` to FastAPI on Render + Neon PostgreSQL). Backend stays Python/FastAPI/PostgreSQL. | User Phase 0 selection; gives SSR shell, `loading.tsx` skeletons, typed API contracts, and clean route separation without rewriting the Python quant/compliance backend. |
| 2026-12-27 | Surface scope: **Private invite-only terminal only** (no public landing page or waitlist). | User Phase 0 selection; avoids premature marketing claims before M8 screening/forward acceptance or M6 real-history alpha. |
| 2026-12-27 | Auth roadmap: **Plan mandatory TOTP 2FA + hashed single-use recovery codes** in `services/accounts/access.py` (separate backend + migration PR). | User Phase 0 selection; elevates admin/operator/reviewer protection before any future sensitive operations. |
| 2026-12-27 | Visual direction: **Warm Alabaster / Institutional Ledger** (light editorial workspace anchored by a deep ink-slate sidebar), replacing the legacy dark `#0d1212` / `#b9eb9a` prototype. | User Phase 0 selection to explore a fresh palette; calm, high-legibility paper/ledger aesthetic differentiates a compliance-gated research terminal from generic dark crypto/AI UIs. |
| 2026-12-27 | Remove **`verify_history` raw JSON debug button** from the general Account & Telegram panel (or restrict strictly to an `admin`-only diagnostics drawer). | User Phase 0 selection; button in `apps/dashboard/static/accounts.js:326` hardcodes historical acceptance IDs (`notification-setup-v1`, `acceptance-v1:`) and clutters normal user settings. |
| 2026-12-27 | Avoid Next.js route groups `(name)` if ever deploying through OpenNext/Cloudflare Workers; keep flat routes under `app/`. | Known 307 loop pitfall documented in the master prompt; harmless on Vercel and keeps hosting portable. |
| 2026-12-27 | CSP waiver on static export: `script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'`. | Next.js 15 static export emits 35 deterministic inline RSC bootstrap `<script>` payloads per build (`check_csp.mjs`) and React inline `style` attributes. Static `vercel.json` cannot inject per-route dynamic hashes on rebuild without a custom middleware/server; strict `default-src 'self'`, `font-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'self'` remain enforced, and `check_csp.mjs` blocks third-party CDNs and `verify_history`. |
| 2026-12-27 | Cache immutable `/_next/static/*` assets (`max-age=31536000, immutable`) while keeping `Cache-Control: no-store` on HTML and `/api/v1/*`. | Resolves Phase 4 baseline finding where static CSS returned `no-store`. |
| 2026-12-27 | Keep legacy `apps/dashboard/static/*` + `scripts/build_dashboard.mjs` intact alongside `apps/web/`. | Preserves existing FastAPI `/dashboard` routes and Python/Node deployment tests while Vercel builds and serves `apps/web/out`. |
| 2026-12-27 | Order `/_next/static/(.*)` *after* `/(.*)` in `vercel.json` headers and set `table.ledger th { text-align: start; }`. | Vercel merges headers in order and lets the last matching key win (fixing live `no-store` override on hashed bundles); explicit `text-align: start` overrides UA `th` centering in EN/AR while `th.num-col` preserves `text-align: end`. |
| 2026-12-27 | Hide closed mobile drawer (`< 1024px`) with `inert`, `aria-hidden`, `visibility: hidden`, and `pointer-events: none`, plus `aria-controls` and focus restore. | Live prod check caught off-screen `.drawer-close` remaining visible/focusable when the drawer was closed. |
| 2026-12-27 | Keep native `18×18px` checkboxes inside `min-height: 44px` `.checkbox-row` `<label>` elements on `/account/`. | Preserves crisp institutional checkbox sizing while meeting WCAG 2.5.8 via the `>= 44px` clickable label target. (Note: raw bounding-box scripts flag the inner `<input>` on populated Telegram rows.) |
| 2026-12-27 | Implement TOTP 2FA (`0010_totp_2fa`) with Python stdlib RFC 6238, Encrypt-then-MAC (`TOTP_ENCRYPTION_KEY`), replay protection (`totp_last_step`), 10 SHA-256-hashed single-use recovery codes, and safe rollout flag `TOTP_REQUIRED=false`. | Zero extra pip dependencies and zero external QR image CDNs; fails closed (`503`) if `TOTP_ENCRYPTION_KEY` is absent; avoids locking out existing live sessions until the operator sets the key, enrolls, and enables `TOTP_REQUIRED=true`. |

---

## 1. Visual Theme

**Institutional Ledger** — a calm, evidence-first research desk that reads like an audited financial ledger rather than a speculative trading casino.

- Warm paper canvas (`#F6F4EF`) paired with crisp white sheets (`#FFFFFF`) and `1px` warm stone hairlines (`#D6D0C4`).
- Anchored deep ink-slate navigation rail (`#101A1C`) gives structural gravity and clear wayfinding without dark-mode eye fatigue in dense data tables.
- Deep mineral pine (`#0F5C45`) represents verified/active states and primary actions; burnished ochre (`#8A4F0B`) signals `Research only`, `WAIT_DATA`, and `PENDING_REVIEW`; muted crimson (`#9E2A2B`) marks halts, rejections, and critical violations.
- No neon glows, purple gradients, glassmorphism, emoji icons, or floating marketing hero cards. Icons come from a single clean geometric stroke set (`16px` / `20px`, `1.5px` stroke).

---

## 2. Colour Palette and Roles

All ratios below were computed mathematically against WCAG 2.1 relative luminance (`>= 4.5:1` AA normal text, `>= 7.0:1` AAA normal text, `>= 3.0:1` UI component boundaries per WCAG 1.4.11).

| Token | Hex | Role | Verified Contrast Ratio |
|---|---|---|---|
| `--canvas` | `#F6F4EF` | Workspace page background | Base light surface |
| `--surface` | `#FFFFFF` | Cards, data tables, form sheets, modals | Elevated light surface |
| `--surface-subtle` | `#EFECE4` | Table headers, read-only panels, code blocks, hover fill | Subtle recess |
| `--border` | `#D6D0C4` | Decorative hairlines, card dividers, row rules | Decorative only |
| `--input-border` | `#7D766B` | Form input/select boundaries (WCAG 1.4.11) | **4.49:1** on `#FFFFFF`, **4.09:1** on `#F6F4EF` |
| `--input-border-strong` | `#6E685E` | Focused/hovered input border | **5.52:1** on `#FFFFFF`, **5.02:1** on `#F6F4EF` |
| `--ink` | `#12191C` | Primary body copy, headings, ledger numbers | **16.17:1 [AAA]** on `--canvas`, **17.77:1 [AAA]** on `--surface` |
| `--ink-secondary` | `#3F4B4F` | Table headers, field labels, secondary prose | **8.20:1 [AAA]** on `--canvas`, **9.01:1 [AAA]** on `--surface` |
| `--ink-muted` | `#596569` | Timestamps, footnotes, helper text, empty hints | **5.47:1 [AA]** on `--canvas`, **6.02:1 [AA]** on `--surface`, **5.10:1 [AA]** on `--surface-subtle` |
| `--pine` | `#0F5C45` | Primary action, active links, `PASS`/`MATCH`/`SENT` text | **7.24:1 [AAA]** on `--canvas`, **7.96:1 [AAA]** on `--surface` (`#FFFFFF` on `--pine`: **7.96:1 [AAA]**) |
| `--pine-hover` | `#0B4634` | Primary button hover/pressed | **10.83:1 [AAA]** with `#FFFFFF` |
| `--pine-soft` | `#E6F1EC` | Positive/verified badge background | **6.89:1 [AA]** with `--pine` |
| `--ochre` | `#8A4F0B` | `Research only`, `WAIT_DATA`, `PENDING_REVIEW`, `STALE` | **5.96:1 [AA]** on `--canvas`, **6.55:1 [AA]** on `--surface` (`#FFFFFF` on `--ochre`: **6.55:1 [AA]**) |
| `--ochre-soft` | `#FBF2E4` | Warning/pending banner and badge fill | **5.91:1 [AA]** with `--ochre` |
| `--crimson` | `#9E2A2B` | `CRITICAL`, `REJECTED`, `HALTED`, destructive actions, field errors | **6.78:1 [AA]** on `--canvas`, **7.45:1 [AAA]** on `--surface` (`#FFFFFF` on `--crimson`: **7.45:1 [AAA]**) |
| `--crimson-soft` | `#FBEAEA` | Error/halt badge and row tint | **6.40:1 [AA]** with `--crimson` |
| `--slate-blue` | `#1F4E6E` | Informational tags, `forward`/`synthetic` mode chips | **8.85:1 [AAA]** on `--surface` |
| `--slate-blue-soft` | `#E8F0F5` | Informational chip background | **7.67:1 [AAA]** with `--slate-blue` |
| `--sidebar-bg` | `#101A1C` | Anchored navigation rail | Base dark rail |
| `--sidebar-active-bg` | `#1D3033` | Active nav item fill | Rail active state |
| `--sidebar-text` | `#F2F4F3` | Rail primary text and brand wordmark | **16.02:1 [AAA]** on `--sidebar-bg` |
| `--sidebar-muted` | `#A6B5B8` | Rail labels, footer metadata | **8.36:1 [AAA]** on `--sidebar-bg` |
| `--sidebar-accent` | `#7AD4B3` | Active rail indicator/text, focus ring inside rail | **10.03:1 [AAA]** on `--sidebar-bg`, **7.81:1 [AAA]** on `--sidebar-active-bg` |

*Note:* Never use `--border` (`#D6D0C4`) or the decorative stone `#B6AEA0` (`2.20:1`) as the sole indicator of an interactive input or button boundary.

---

## 3. Typography

Single unified open-source (OFL) font family across Latin, Arabic, and numbers so EN/AR layouts share identical optical weight, cap-height, and vertical rhythm. **Self-hosted as local WOFF2 files** (e.g., bundled via `next/font/local` or static assets in `public/fonts/`) — zero build-time CDN dependency, CSP `font-src 'self'` compliant.

| Role | Font Family | Size / Line-Height | Weight | Features |
|---|---|---|---|---|
| Page title (`h1`) | `IBM Plex Sans` / `IBM Plex Sans Arabic` | `28px / 1.25` (desktop), `24px / 1.3` (mobile) | `600` | Tight tracking (`-0.015em` LTR, `0` RTL) |
| Section heading (`h2`) | `IBM Plex Sans` / `IBM Plex Sans Arabic` | `18px / 1.35` | `600` | — |
| Card / group heading (`h3`) | `IBM Plex Sans` / `IBM Plex Sans Arabic` | `14px / 1.4` | `600` | — |
| Body copy | `IBM Plex Sans` / `IBM Plex Sans Arabic` | `15px / 1.6` (EN), `15px / 1.7` (AR) | `400` | `max-width: 68ch` for prose |
| Table / dense UI / badges | `IBM Plex Sans` / `IBM Plex Sans Arabic` | `13px / 1.45` | `400` / `500` | `font-variant-numeric: tabular-nums` |
| Symbols, prices, hashes, IDs | `IBM Plex Mono` | `13px / 1.45` | `400` / `500` | Always `dir="ltr"` + `tabular-nums` |
| Eyebrow / section label | `IBM Plex Sans` / `IBM Plex Sans Arabic` | `11px / 1.4` | `600` | Uppercase + `0.08em` tracking in LTR only (no uppercase/tracking in Arabic) |

---

## 4. Components

- **Buttons** (`min-height: 44px` on touch/mobile, `>= 36px` compact desktop with `44px` hit box via padding on touch breakpoints):
  - *Primary:* `--pine` fill, `#FFFFFF` text, `6px` radius. Hover `--pine-hover`.
  - *Secondary:* `--surface` fill, `--input-border` `1px` border, `--ink` text.
  - *Destructive:* `--crimson` fill (or `--surface` + `--crimson` border for inline actions like `Halt` / `Revoke` / `Cancel`).
  - *Busy state:* `aria-disabled="true"` (NOT HTML `disabled`, so focus stays anchored during async submission) with inline spinner or `"Saving…"` text.
- **Status Pills / Badges** (`4px` radius — crisp ledger tags, not oversized marketing bubbles):
  - Positive (`MATCH`, `SENT`, `RECENT`, `APPROVED`): `--pine-soft` fill + `--pine` text + `1px` subtle tint border.
  - Warning/Pending (`WAIT_DATA`, `PENDING_REVIEW`, `UNVERIFIED`, `STALE`, `RESEARCH ONLY`): `--ochre-soft` + `--ochre`.
  - Critical/Rejected (`CRITICAL`, `REJECTED`, `HALTED`, `DRIFT`, `FAIL`): `--crimson-soft` + `--crimson`.
  - Info (`forward`, `synthetic`, role badges): `--slate-blue-soft` + `--slate-blue`.
  - Every status conveys meaning via **text label + shape/icon**, never color alone.
- **Forms (Strict Standard):**
  - Input height `>= 44px`, `1px solid var(--input-border)`, `6px` radius, `--surface` background. Focus ring: `2px solid var(--pine)` with `2px` offset (`--sidebar-accent` on dark rail).
  - Field-level errors sit **directly beneath/beside the offending input** with `aria-invalid="true"` and `aria-describedby="<field>-error"`. On submit failure, focus moves to the **first invalid field**.
  - Server validation errors (422 field errors) map directly back to their corresponding field.
  - Form-level status/errors sit **beside the submit button**, never inside one distant top-of-page alert box.
  - Row/table action feedback (`Revoke`, `Cancel`, `Match`, `Tick`, `Save role`) displays as an accessible bottom toast (`role="status"` / `aria-live="polite"`).
- **Data Tables:**
  - Wrapped in horizontal scroll container with edge shadow hint when overflowing on mobile.
  - Sticky header (`--surface-subtle`, `--ink-secondary`), row dividers (`1px solid var(--border)`), numeric columns right-aligned in LTR and left-aligned (logical `text-align: end`) in RTL with `IBM Plex Mono` + `tabular-nums`.
  - Truncated hashes/IDs show first/last characters (`1d738d…1419`) with explicit copy button (toast confirms copy).
- **Loading Skeletons (`loading.tsx`):**
  - Built from the exact grid/card/table layout classes to prevent CLS (`< 0.05`).
  - Subtle `--surface-subtle` shimmer disabled under `@media (prefers-reduced-motion: reduce)`.
  - Footer remains hidden while route skeletons are active.
- **Empty States (Honest Only):**
  - Never display sample candles, fake tickers, placeholder PnL, or mock approvals.
  - State the real condition and next action (e.g., *"No forward campaigns proposed yet. An operator can submit a protocol after an asset passes review."*).
- **Read-Only Role States (`viewer`, `analyst`, `broker_reader`):**
  - Render read-only key/value rows and informational labels (`"Read-only — operator role required"`) instead of disabled-looking buttons or broken submit forms.
  - **Do NOT render `verify_history`** in normal user views; remove it or gate strictly inside an admin-only diagnostics panel.
- **Planned Auth / TOTP 2FA Flow (Future Backend + Next.js Pass):**
  - Invite-only login → Step 2 TOTP 6-digit code (`inputMode="numeric"`, `autocomplete="one-time-code"`).
  - First-time enrollment: QR code + manual base32 secret (`dir="ltr"`, monospace) + **10 hashed single-use recovery codes** shown once with download/copy confirmation.
  - Admin audit log records 2FA enable/reset/failure events with PII/secret redaction.

---

## 5. Layout (LTR & RTL Mirrored)

All spacing, borders, alignment, and positioning use **CSS logical properties** (`margin-inline-start`, `padding-inline`, `border-inline-end`, `inset-inline-start`, `text-align: start/end`) — never hardcoded `left`/`right`.

- **Shell:** Fixed `248px` ink-slate rail (`inset-inline-start: 0`) + fluid main workspace (`max-width: 1440px` centered inside remaining viewport). On `< 1024px`, rail collapses to a top bar + accessible drawer trigger (`44px × 44px`).
- **Top Header (`64px`):** Breadcrumb (`Workspace / Section`), global mode badge (`Research only · Live trading disabled`), language switcher (`English` / `العربية`), connection status pill, manual refresh button.
- **Global Safety Notice:** Compact single-line ochre banner inside the workspace: *"Order execution is disabled. Source, Shariah compliance, and performance acceptance remain incomplete."* (Exact wording matches API/docs.)

### Target Next.js App Router Map (Mapped to Existing FastAPI Endpoints)

| Route | Purpose | Primary Roles | FastAPI Endpoints |
|---|---|---|---|
| `/login` | Invite-only sign-in, password recovery token flow, planned TOTP step | Public (unauth) | `POST /api/v1/auth/login`, `POST /api/v1/auth/recover` |
| `/` | Overview: counts, latest signals, operational gates, Telegram setup link | All signed-in | `GET /api/v1/dashboard/overview`, `GET /api/v1/signals` |
| `/signals` | Signals & deterministic decision evaluations (`WAIT_DATA`, gate traces) | All signed-in | `GET /api/v1/signals`, `GET /api/v1/decisions` |
| `/portfolio` | Read-only broker observation (freshness, unverified settled-cash mask) | All signed-in (`broker_reader` refreshes) | `GET /api/v1/portfolio` |
| `/paper` | Internal simulator accounts, orders, quotes, reconciliation, forward campaigns | View all; mutate `operator` / review `reviewer` | `/api/v1/paper/accounts*`, `/api/v1/paper/runs*` |
| `/research` | Software acceptance reports, research gates, walk-forward/gold diagnostics | All signed-in | `GET /api/v1/dashboard/research` |
| `/notifications` | Signal alert previews (clearly labeled preview-only; delivery configured in `/account`) | All signed-in | `GET /api/v1/notifications/preview` |
| `/audit` | Immutable audit trail (paginated/filterable, `limit <= 100`) | All signed-in | `GET /api/v1/audit` |
| `/account` | Sessions, Telegram linking/preferences, worker status, delivery history | All signed-in | `/api/v1/auth/me`, `/api/v1/telegram/*` |
| `/admin/users` | Invitations, role assignments, enable/disable, recovery links *(optional diagnostics drawer without hardcoding historical acceptance IDs)* | `admin` only | `/api/v1/admin/*` |

*(No route groups `(name)` — flat paths prevent potential 307 redirect loops across edge runtimes.)*

---

## 6. Depth

**Flat Hairline Hierarchy — no shadows, no blurs, no glassmorphism.**

- Level 0 (`--canvas`): `#F6F4EF` workspace ground.
- Level 1 (`--surface`): `#FFFFFF` sheet separated by `1px solid var(--border)` (`6px` or `8px` radius).
- Level 2 (`--surface-subtle`): `#EFECE4` recessed well for table headers, inline code, and read-only blocks.
- Level 3 (overlays/drawers/toasts): `#FFFFFF` with `1px solid var(--input-border)` and a single subtle grounding shadow (`0 8px 24px rgba(18, 25, 28, 0.12)`).

---

## 7. Do's and Don'ts

### Do
- Use `IBM Plex Mono` + `dir="ltr"` + `tabular-nums` for tickers, prices, dates, hashes, and ratios inside both EN and AR layouts.
- Preserve every compliance qualifier faithfully (`unverified`, `WAIT_DATA`, `authorized: false`, `Live trading disabled`, `internal simulation`).
- Always pair color status with an explicit text label.
- Keep `scripts/build_dashboard.mjs` / Vercel rewrite origins credential-free and CSP strict (`default-src 'self'`, `font-src 'self'`, no third-party CDNs).
- Remove `verify_history` from user-facing Account & Telegram settings (gate any future diagnostics strictly to `admin`).

### Don't
- Never use purple/indigo gradients, neon greens on pure black, glassmorphism, emoji as UI icons, or centered 3-card hero layouts.
- Never fabricate example metrics, returns, approvals, or fake populated charts in empty states.
- Never put error messages in a single distant top-of-page banner — bind field errors with `aria-invalid` + `aria-describedby`.
- Never show interactive buttons to read-only roles or use HTML `disabled` on submitting buttons (use `aria-disabled="true"`).
- Never allow horizontal page overflow between `320px` and `1920px` in either LTR or RTL.
- Never introduce uppercase transforms or positive letter-spacing on Arabic text.

---

## 8. Responsive (`320px` – `1920px`)

| Breakpoint | Layout Behavior |
|---|---|
| `320px–639px` (Mobile) | Single-column stack; top bar + slide-over rail drawer; `16px` inline page padding; tables scroll inside `.table-scroll` only; all interactive targets `>= 44px × 44px`; metric grids `1–2` columns. |
| `640px–1023px` (Tablet) | Top bar + drawer; `24px` padding; metric grids `2–3` columns; two-column overview collapses cleanly. |
| `1024px–1439px` (Desktop) | Persistent `248px` ink-slate rail; `32px` padding; `4`-column KPI strips; side-by-side detail panels. |
| `1440px–1920px` (Wide) | Rail stays `248px`; workspace content caps at `1440px` with balanced `--canvas` outer margin (never stretching prose past `68ch`). |

Motion: short purposeful transitions (`120–180ms cubic-bezier(0.2, 0, 0, 1)`) for drawer, focus, toast, and skeleton pulse. All transitions/animations collapse to `0ms` / static under `@media (prefers-reduced-motion: reduce)`.

---

## 9. Agent Prompt Guide

When implementing UI changes in this repository (Phase 2 Next.js + TS migration or updates to the current vanilla baseline):

1. Read `DESIGN.md` and `docs/api-contracts.md` first; treat all tokens in Section 2 as the single source of truth.
2. Build **mobile-first** with CSS logical properties so switching `dir="ltr"` ↔ `dir="rtl"` mirrors navigation, borders, tables, and icon alignment automatically.
3. Self-host `IBM Plex Sans`, `IBM Plex Sans Arabic`, and `IBM Plex Mono` (`font-src 'self'`).
4. Enforce `aria-invalid` + `aria-describedby` inline field errors, focus-on-first-error, `aria-disabled` busy buttons, bottom toasts for row actions, and honest empty states.
5. Verify against **real local FastAPI + temporary SQLite** (never prod DB) at `390px` and `1366px` in **both EN and AR**, targeting:
   - `axe-core`: 0 violations
   - `sloplint --render`: 0 FAIL / 0 WARN
   - `perf.mjs`: CLS `< 0.05`, LCP `< 2.5s`, no long tasks
   - Strict CSP, zero console errors, zero horizontal overflow (`320px–1920px`).
6. Log every new design deviation or waived audit rule in the Decision Log above with reason and date.

---

## Verification Record (2026-12-27)

### Automated Checks (`apps/web/out` behind exact `vercel.json` CSP headers)
- **Accessibility (`axe-core`):** `0` violations across all 14 tested views (EN LTR & AR RTL, desktop `1366px` & mobile `390px`, login, overview, paper, account, signals, portfolio, research, notifications, audit, admin — 43 passes on `/admin/users/`).
- **Tap targets (`>= 44px`):** `0` violations across all 14 tested views.
- **Horizontal overflow (`320 / 390 / 768 / 1024 / 1366 / 1920`, EN & AR):** `0` overflows.
- **Performance (local production export):** Desktop `CLS 0.0003`, `LCP 108ms`, `longTasks 0`; Mobile `CLS 0.0016`, `LCP 76ms`, `longTasks 0`.
- **Fonts & Brand check:** Self-hosted `IBM Plex Sans`, `IBM Plex Sans Arabic`, `IBM Plex Mono` (`42` `.woff2` files); `0` off-brand colors; `0` third-party CDN refs; `0` `verify_history` refs.
- **Security / Errors:** `0` CSP violations, `0` JS page errors, `0` 404s (`/favicon.ico` + `/icon.svg` return 200), `1` expected unauthenticated `/api/v1/auth/me` `401` probe on `/login/`.
- **Role checks:** `viewer` sees read-only note and `0` mutation submit buttons on `/paper/`; `admin` sees full `/admin/users/` controls with self-disable guard and dirty-state `Save role`.
- **Invalid login UX (local only):** inline `"Invalid email or password. Check your entries and try again."`, `aria-invalid="true"`, `aria-describedby="password-error"`, focus moves to `#password`.

### Blind `/jury` Score Card *(estimate, not affiliated with Awwwards)*

| Metric | Legacy Baseline (`apps/dashboard/static/`) | New Terminal (`apps/web/`) |
|---|---:|---:|
| **Weighted Total** | **4.8 / 10** | **7.4 / 10** (`7.38`) |
| Design (40%) | 5.0 | **7.4** |
| Usability (30%) | 4.5 | **8.1** |
| Creativity (20%) | 3.8 | **5.8** |
| Content (10%) | 7.0 | **8.3** |
| Semantics / SEO | 4.0 | **7.5** |
| Animations / Transitions | 1.0 | **6.5** |
| Accessibility | 6.0 | **9.2** |
| WPO | 6.0 | **9.0** |
| Responsive Design | 5.5 | **8.5** |
| Markup / Meta-data | 3.5 | **8.0** |

*Post-v2 polish applied after scoring:* sticky full-height `.rail-inner` sidebar, ochre `Live trading: Disabled` semantic alignment, full-width primary login CTA + `text-wrap: balance`, labeled session expiry + sentence-case worker polling status + inline `/link CODE` chip, admin `You` badge / self-disable guard / dirty-state `Save role`, and mobile start-aligned action rows.

### Live Production Smoke Check (2026-12-27, post-PR #3 `c1a6c59`)
- **Read-only authenticated check on `https://halal-quant.vercel.app` (single login, zero mutations):**
  - `axe-core`: `0` violations across all 13 live views (`37–44` passes per view).
  - Security & Errors: `0` JS page errors, `0` CSP violations, `0` failed requests (`1` expected initial unauth `/api/v1/auth/me` `401` on `/login/`).
  - Caching: sampled `/_next/static/*` CSS & JS bundles returned `public, max-age=31536000, immutable`; HTML, `/favicon.ico`, `/health/ready`, and `/api/v1/*` returned `no-store`.
  - Layout & Typography: `0` horizontal overflows (`1366px` and `390px`, EN & AR), self-hosted `IBM Plex Sans`, `IBM Plex Sans Arabic`, and `IBM Plex Mono` loaded, `verify_history` absent on every view, `table.ledger th` computed `textAlign` verified (`start` on text columns, `end` on `num-col`).
  - Findings addressed in PR #4: closed mobile drawer now sets `inert`, `aria-hidden`, `visibility: hidden`, and `pointer-events: none` with focus restore; `/account/` `18×18px` checkboxes remain inside `min-height: 44px` `.checkbox-row` labels.
