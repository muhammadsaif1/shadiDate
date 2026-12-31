# Wedding Vendor Calendar — ShadiDate Sindh (Phase 6, v0.6.0)

Date-first wedding vendor booking for **Hyderabad, Sukkur, Larkana, Nawabshah and
Mirpurkhas**: families pick their wedding date and see only halls, photographers,
makeup artists, decorators and caterers actually free that day. Token booking,
digital contract/receipt, reminders. Original product inspired by the organised
category × city system of big-city marketplaces — no copied brand or content.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS · Supabase
(Postgres + Auth + Storage) · framer-motion · zod · Cloudinary (public images).

## What Phase 1 + 1.5 include

- Landing with city + category + date search, vendor listing, vendor detail with
  availability calendar, booking/token skeleton (20% token, balance, contract note)
- Supabase Auth: **Google OAuth + email magic link**, `/auth/callback`,
  middleware protecting `/dashboard`, `/vendor`, `/admin`, `/verify-nic`, `/book`
- **Mandatory NIC verification** before booking or vendor listing
  (`REQUIRE_NIC_VERIFICATION=true`). Browsing stays open so families can explore
  before creating an account — the gate is at the transaction, where trust matters.
- NIC flow: upload front/back → private storage → server-side AI/OCR extraction
  (pluggable provider) → user confirms/corrects extracted data → auto-verify at
  high confidence, otherwise admin manual-review queue
- Cloudinary **signed uploads for public vendor photos only**
- Security: RLS on every table, zod validation, CSP + security headers,
  rate-limit helper, audit logs, service-role key server-only, anti-double-booking
  unique index (one token-paid/confirmed booking per vendor per date)
- Demo vendors are clearly labelled `DEMO` in the UI. No fake vendor is presented
  as real.

### Phase 1.5 additions

- **Real OCR providers** behind `src/lib/nic-ocr.ts` (see provider choice below):
  Google Vision `DOCUMENT_TEXT_DETECTION` with English+Urdu hints parsed by
  `src/lib/cnic-parse.ts` (Urdu digits, DD/MM/YYYY dates, labelled-field and
  heuristic extraction with confidence scoring), or an OpenAI-compatible
  AI-vision API returning zod-validated structured JSON. Timeouts (20s),
  retries on 429/5xx, server-only keys, CNIC/signed URLs never logged.
  No key configured (or provider failure) → safe manual-review fallback.
- **Server-trusted confidence:** extraction results are recorded in
  `nic_extractions` (hash only, no plaintext CNIC, 30-min expiry). Submit
  auto-verifies only when user + image paths + CNIC hash match that record —
  a client cannot fake confidence or edit fields after extraction to auto-verify.
- **Admin NIC review queue** (`/admin/nic-review`, live): pending list lowest
  confidence first, duplicate-CNIC-hash warning, audit-logged 5-minute signed
  image URLs, approve/reject-with-reason (pending-only transitions, duplicate
  verified CNIC blocked), retention deletion of due images (verified +30 days,
  rejected +7 days).
- **Vendor desk is real** (`/vendor`): create/edit profile (NIC-verified only),
  packages CRUD, Cloudinary signed photo upload wired end-to-end (folder +
  URL-host checked server-side), block/unblock availability dates (paid-booking
  dates cannot be unblocked), submit-for-review; **admin vendor approvals**
  (`/admin/vendors`): approve / suspend / back-to-review.
- **Unit tests** (`npm test`, node:test, 17 tests): CNIC parsing/validation
  (Urdu digits, date formats, 18+/expiry, OCR-text and AI-JSON normalisation)
  and booking logic (double-booking lock, blocked/past dates, token/commission).

### OCR provider choice (Pakistan)

| | Google Vision | AI vision (OpenAI-compatible) |
|---|---|---|
| Cost shape | Per-image OCR pricing, predictable, cheap at volume | Per-token image+text, varies by model |
| Urdu names | Good raw OCR with `ur` hint; parsing is ours | Better layout/name understanding, structured JSON |
| Data exposure | Image sent to Google Cloud | Image sent to LLM provider — check retention policy |
| Setup | Google Cloud project + billing + API key | API key (+ base URL/model env) |

Recommendation: start with **Google Vision** for cost/predictability once
billing is set up; keep `ai-vision` as the alternative if Urdu-name accuracy
disappoints. Verify current pricing, billing-card acceptance and regional
availability before committing — and test both on your own CNIC photos first
(never on real users' documents without consent). Until a key is configured,
`stub` routes everything to manual admin review, which is safe to launch with.

## NIC design — read this before changing anything

**NIC images are never stored in Postgres** (no base64/`bytea`): it bloats every
backup, slows queries, and turns a DB leak into an identity-document leak.
**NIC images never go to public Cloudinary** either — a public CDN URL for a CNIC
is a privacy disaster waiting for one leaked link.

Instead:

| Data | Where | Access |
|---|---|---|
| NIC front/back images | Supabase Storage **private** bucket `nic-documents`, path `{user_id}/…` | Owner + server routes only; short-lived (5 min) signed URLs for OCR/admin review |
| Extracted CNIC number | Postgres, **AES-256-GCM encrypted** (`cnic_encrypted`) | Server only; never returned to clients or logs |
| Duplicate check | SHA-256 hash (`cnic_hash`), unique among verified | Prevents one CNIC verifying many accounts |
| UI display | Masked only, e.g. `35202-*******-1` | Safe to show |
| Name, DOB, expiry, status, confidence, reviewer | Postgres `nic_verifications` | Owner + admin via RLS |

Rules enforced in code: 13-digit CNIC format, 18+ check, expiry check,
JPG/PNG/WebP ≤ 5 MB, path-ownership check on every NIC API call, rate limits,
user must confirm/correct AI output before submit, confidence < 0.92 → manual
review. **Retention:** `image_delete_after` is set to verification + 30 days;
the admin queue's retention button (Phase 1.5) deletes due images and stamps
`images_deleted_at`; schedule it (cron) in production.
Cloudinary is used only if configured for *authenticated/private* delivery —
default and recommended is the Supabase private bucket above.

## Setup (Muhammad)

1. **Install:** `npm install`, then copy `.env.example` to `.env.local`.
2. **Supabase:** create a project → SQL editor → run
   `supabase/migrations/0001_init.sql` (tables, RLS, seeds, private bucket),
   then `supabase/migrations/0002_phase1_5.sql` (extraction records, vendor
   contact fields, queue indexes).
   Copy Project URL + anon key into `.env.local`; service-role key goes in
   server env only.
3. **Google auth:** Supabase Dashboard → Authentication → Providers → Google:
   enable and paste Google OAuth client ID/secret (created in Google Cloud
   Console). Add redirect URL: `http://localhost:3000/auth/callback`
   (and your production domain later). Also add site URL in Auth settings.
4. **Cloudinary:** create/use your account; put cloud name, API key and API
   secret in `.env.local` (secret is server-only). Used for vendor photos.
5. **CNIC encryption key:** generate 32 random bytes, base64-encode, store as
   `CNIC_ENCRYPTION_KEY` in your secret manager / hosting env — never in git.
6. **AI OCR:** default `NIC_OCR_PROVIDER=stub` = manual admin review (safe).
   For real extraction set `NIC_OCR_PROVIDER=google-vision` + `NIC_OCR_API_KEY`
   (Google Cloud Vision API key), or `NIC_OCR_PROVIDER=ai-vision` +
   `NIC_OCR_API_KEY` (+ optional `NIC_OCR_BASE_URL`, `NIC_OCR_MODEL`).
7. **Run:** `npm run dev` → http://localhost:3000
8. **Make yourself admin:** after first login, in Supabase SQL:
   `insert into public.user_roles(user_id, role) select id,'admin' from auth.users where email='YOUR_EMAIL';`

> **Never send secrets in chat.** Supabase keys, Google OAuth secret, Cloudinary
> secret and the CNIC encryption key belong only in `.env.local` / hosting env.

## Project structure

```
src/app/            pages + API routes (nic/*, admin/nic-review, admin/vendors,
                    vendor/*, reference, cloudinary/sign)
src/components/     Header, VendorCard, AvailabilityCalendar, MotionCard
src/lib/            supabase clients, auth/vendor guards, NIC OCR providers,
                    CNIC parsing + crypto, booking logic, validation, rate limit,
                    audit log, demo data
src/middleware.ts   session refresh + protected routes
supabase/migrations/0001_init.sql + 0002_phase1_5.sql
tests/              node:test unit tests (CNIC parsing, booking logic)
```

## Roadmap

- **Phase 1 (done):** auth (Google/email), NIC verification, schema/RLS,
  core pages, signed Cloudinary uploads, security baseline
- **Phase 1.5 (done):** real OCR providers + server-trusted confidence, admin
  NIC queue + retention deletion, vendor onboarding/packages/photos/calendar
  CRUD, admin vendor approvals, unit tests
- **Phase 2:** Hyderabad founding-vendor onboarding (business checks), live
  vendor data on public pages (replace demo), scheduled retention cron,
  Redis rate limiter
- **Phase 3:** booking + token payment gateway (Easypaisa/JazzCash/bank first),
  contract PDF to private storage, commission/payout tracking, anti-bypass enforcement
- **Phase 4:** WhatsApp reminders, reviews from completed bookings, SEO city pages,
  expand Sukkur → Larkana → Nawabshah → Mirpurkhas

## Verify

```bash
npm test            # 17 unit tests (CNIC parsing, booking logic)
npm run typecheck
npm run build
```

## Phase 2 — complete product build (done, connection at the end)

Brand: working name **ShadiDate Sindh**, centralised in `src/lib/brand.ts`
(rename there only). Original SVG logo (`src/components/Logo.tsx`) + favicon
(`src/app/icon.svg`). Dark/light theme (system default, persisted, no-flash
bootstrap script), English/Urdu toggle for key UI (RTL for Urdu), fully
responsive with mobile nav and 44px touch targets, framer-motion animations
with reduced-motion respect.

**Prototype functionality, all wired:**
- Date-first search: city + category + date + budget + guests + text search +
  sort + pagination; only vendors free that day (`src/lib/search.ts`)
- Vendor detail: gallery, packages/prices, availability calendar (blocked vs
  booked), reviews + AI summary, shortlist (♥) + `/compare` side-by-side
- 20% token booking (`/book/[slug]` → `POST /api/bookings`): package, guests,
  Easypaisa/JazzCash/bank + transaction reference; anti-double-booking checks
- Digital contract/receipt (`/contract/[code]`, print/save-PDF): booking ID,
  balance, vendor contact unlocked after token, reminder schedule
- Vendor desk bookings: confirm/decline/complete, token-collected and
  commission summary; Admin token verification (`/admin/payments`): verify →
  booking `token_paid` + contract issued + reminders; reject path
- Reviews only from completed bookings (API + RLS); reminders table + secured
  cron endpoint (`POST /api/cron/reminders`, `x-cron-secret` header)
- **Live/demo duality:** with Supabase env set, public pages use real approved
  vendors (contact fields never selected publicly); without env, 14 labelled
  DEMO vendors make the full flow testable offline, including demo contracts
  stored on-device. Demo mode never takes real payment.

**AI features** (server-only, rate-limited, PII stripped, prompt-injection
guarded, rule-based fallback when `AI_API_KEY` is empty — app works without):
AI budget planner + vendor matching (`/plan`, `/api/ai/budget`), vendor
recommendations (`/api/ai/recommend`), vendor description generator
(`/api/ai/description`, in vendor desk), AI review summary, multilingual
assistant chat widget (English/Urdu/Roman Urdu, `/api/ai/assistant`).
NIC/PII data is never sent to AI features.

**SEO:** metadata/OpenGraph, `sitemap.xml`, `robots.txt`, city landing pages
(`/cities/hyderabad`) and city×category pages (`/cities/sukkur/photographers`).

**Performance:** Next Image (AVIF/WebP, lazy, sizes), pagination, DB indexes
(migration 0003), cache headers on public vendor API, ~103 kB shared First
Load JS, most pages 104–113 kB.

### Security audit (Phase 2) — findings fixed, honest remaining risks

Fixed (migration `0003_phase2.sql` + code):
1. RLS let a customer UPDATE own booking to `token_paid` → client booking
   updates removed; status changes only via server routes/service role/admin.
2. Vendor owner could self-approve listing / change commission → DB trigger
   guards status/commission/owner columns for non-admins.
3. Any customer could review any vendor → reviews require own **completed**
   booking (RLS + API).
4. Vendor contact + NIC ciphertext/image paths were client-readable via table
   SELECT → column-level `REVOKE` for anon/authenticated; public APIs strip
   contact; public availability uses `booking_date_locks` view (vendor+date only).
5. Draft-vendor images/availability were public → approved/owner/admin only.
6. Auth callback open redirect (`//evil.com`) → strict internal-path check.
7. No CSRF defence on mutations → same-origin check on every mutation route
   (verified: cross-origin booking POST returns 403), plus rate limits,
   body-size caps, zod everywhere, generic error responses.
8. CSP `unsafe-eval` in production → dev-only; added `object-src 'none'`,
   COOP, HSTS, frame denial. Secrets scan clean; no keys in repo.

Remaining risks (do not claim zero vulnerabilities):
- `npm audit` could not run in the build environment (registry policy 403) —
  run it before launch and keep dependencies updated.
- Rate limiter is in-memory per instance → move to Upstash Redis in production.
- CSP still allows `unsafe-inline` scripts (Next runtime + theme bootstrap);
  nonce-based CSP is a future hardening step.
- Manual token verification trusts admin checking Easypaisa/JazzCash/bank
  references; a real gateway + webhooks is the production path.
- OCR/AI providers are code-complete but untested live (no keys by design);
  test on your own CNIC first. WhatsApp sending not yet connected (reminders
  queue only). RLS/migrations must be applied and tested on the real Supabase
  project at connection time, including column-revoke behaviour with PostgREST.

### Connection steps (at the end, Muhammad)
1. Supabase project → run migrations `0001`, `0002`, **`0003`** in order.
2. Google OAuth in Supabase + Google Cloud (redirect `/auth/callback`).
3. Cloudinary account → env keys (vendor photos only).
4. `.env.local` / hosting env: Supabase URL/anon/service-role,
   `CNIC_ENCRYPTION_KEY`, Cloudinary, optional `AI_API_KEY`,
   `NIC_OCR_PROVIDER`+key, `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL`.
5. Make yourself admin (SQL in Setup above), onboard founding Hyderabad
   vendors, delete demo data, schedule reminders cron + NIC retention cron.
6. Before public launch: `npm audit`, penetration-test RLS with two test
   users, test OCR on your own CNIC, test token flow end-to-end with a
   small real payment.

### Verify (Phase 2)
```bash
npm test            # 29 unit tests
npm run typecheck
npm run lint        # 0 errors (25 any-warnings on untyped Supabase rows)
npm run build       # 40+ routes
npm run start       # then: npm run smoke -- http://localhost:3000
```

## Phase 3 — polish + completeness (done, connection at the end)

**Planner** (`/planner`): wedding checklist (progress, add tasks), budget
tracker (planned vs actual, remaining/over-budget, per-category), guest
planner (invited/confirmed/expected turnout, tables, catering estimate).
Demo mode persists on-device; live mode syncs own rows via `/api/planner`
(migration `0004_phase3.sql`: wedding_plans, checklist_items, budget_items,
guest_groups — RLS own-row only).

**Booking lifecycle**: cancellation/refund policy in pure logic
(`src/lib/phase3-logic.mjs`, real code imported by tests): vendor/admin
cancel = 100% token refund; customer >=30d 90%, 15-29d 50%, 7-14d 25%,
<7d 0%; unpaid holds free to cancel. 48-hour date-hold expiry
(`hold_expires_at` trigger + secured `/api/cron/holds`), dispute open +
admin resolve with notes, refund-pending/paid tracking, `booking_events`
audit trail. Dashboard cancel/dispute actions; demo bookings show the
refund quote. Vendor payout statement (`/vendor/payouts`): gross, token
collected, commission, net, balance due, payout due (completed only).

**Notifications centre** (`/notifications`): in-app notifications for
booking created / token verified / confirmed / cancelled / dispute /
hold expiry, EN + Urdu templates, WhatsApp/email rows queued in
`message_outbox` (never sent until providers connect at the end; bodies
contain booking code/date only, no phone/CNIC).

**Admin analytics** (`/admin/analytics`): bookings, paid bookings, token
collected, commission, gross, open disputes; CSS bar charts for vendors
by city/category, bookings by status, NIC queue. CSV backup/export
(`/api/admin/export?type=bookings|vendors|payments`, admin-only,
formula-injection-safe, NIC/contact columns never exported).

**UX/accessibility**: loading skeletons, error boundary, 404, toast
feedback, empty states, skip-to-content link, visible focus rings,
aria labels/progressbar, 44px targets, EN/UR planner + notifications,
header nav collapses below xl (7 links no longer crowd tablets).

**Production readiness**: GitHub Actions CI (`.github/workflows/ci.yml`:
test/typecheck/lint/build + demo smoke + audit report), `vercel.json`
(framework, `npm ci`, cron schedules — cron routes accept Vercel
`Authorization: Bearer $CRON_SECRET` or `x-cron-secret`, timing-safe),
health endpoint reports configured-booleans only (no secret values).

### Visual QA (Phase 3) — honest evidence/limits
Screenshot QA was attempted: the sandbox Chromium refuses startup
(WebGL domain policy) and downloading Playwright Chromium needs an
approval that timed out — it was NOT retried. Fallback shipped instead:
`npm run visual-audit -- http://localhost:3000` checks 9 key pages
(status/viewport/landmarks/skip-link/no fixed wide inline widths) and
WCAG contrast of light/dark tokens — all passed (body 14.4-16.4:1,
muted 5.0-9.2:1, min 4.5:1). `?theme=dark|light` URL override added for
future screenshot runs. Real mobile/tablet/desktop screenshots in both
themes remain a pre-launch task once a browser is available.

### Security re-audit (Phase 3)
New mutations: same-origin + rate-limit + zod + auth/role/ownership
checks (planner, lifecycle, notifications mark-read). Notifications and
outbox have no client insert/update policy (server-only creation, no
spoofing). Export is admin-only, audit-logged, excludes NIC/contact.
Cron fails closed without secret, timing-safe compare. Secrets scan
clean; no console.log in src. `npm audit` retried — still registry
policy 403 in this environment; CI runs it as report-only. Known
remaining: in-memory rate limiter (Redis in prod), CSP unsafe-inline,
manual payment trust until gateway, live OCR/RLS untested until
connection. Do not claim zero vulnerabilities.

### Runbook
**Launch checklist:** connect Supabase (migrations 0001→0004 in order),
Google OAuth, Cloudinary, env vars (see .env.example) in hosting secret
store only; make yourself admin; `npm audit` + fix; RLS pen-test with
two users; OCR test on your own CNIC; small real token end-to-end;
screenshot QA mobile/tablet/desktop light+dark; onboard founding
Hyderabad vendors; delete demo data; enable Vercel crons; monitor
`/api/health`.
**Incidents:** booking/date dispute → admin analytics + booking_events
trail, resolve via lifecycle API; suspected secret leak → rotate
service-role/Cloudinary/CRON secrets in dashboards + hosting env,
redeploy, audit_logs review; NIC data concern → revoke signed URLs by
rotating storage keys, check audit_logs for nic actions, notify affected
users; payment mismatch → hold refund_status=pending until bank proof,
never mark paid on screenshot alone; site down → Vercel rollback to
previous deployment, health endpoint check, then logs.

### Verify (Phase 3)
```bash
npm test            # 38 unit tests (real phase3-logic.mjs imported)
npm run typecheck
npm run lint        # 0 errors (any-warnings on untyped Supabase rows)
npm run build       # ~54 routes
npm run start       # then: npm run smoke -- http://localhost:3000
npm run visual-audit -- http://localhost:3000
```

### Done vs remaining (end stage)
Done: all prototype + Phase 1/1.5/2/3 code above, demo-mode testable
offline. Remaining, in order: (1) Muhammad signs in to Supabase +
Cloudinary, keys into hosting env only; (2) run migrations 0001-0004,
Google OAuth config; (3) live RLS/OCR/payment tests; (4) screenshot
visual QA; (5) founding vendor onboarding + demo removal; (6) deploy
(Vercel config ready), WhatsApp/email sender connection, gateway
payments; (7) expand Sukkur → Larkana → Nawabshah → Mirpurkhas.


## Phase 4 — hardening + business completeness (done, connection at the end)

**Type safety:** Supabase row types in `src/lib/db-types.ts` (mirror of
migrations 0001–0005; swap/verify with `supabase gen types` at connection).
All 45 `any` warnings eliminated; ESLint `no-explicit-any` is now an **error**
so it cannot regress. Typecheck + lint clean, 0 warnings.

**Security hardening:**
- **Nonce CSP:** middleware generates a per-request nonce; production
  `script-src 'self' 'nonce-…' 'strict-dynamic'` — **no `unsafe-inline`
  scripts** (verified same-request: header nonce matches every script tag,
  including SSG guide pages; smoke asserts it). Theme bootstrap + FAQ JSON-LD
  carry the nonce. `style-src 'unsafe-inline'` remains because React/
  framer-motion inline style attributes cannot be nonce-covered — that is
  the one documented CSP relaxation. Trade-off: nonce CSP renders pages
  dynamically; static assets/icons stay CDN-cached.
- **Upstash Redis rate limiter** (`src/lib/rate-limit-core.mjs`, unit-tested):
  REST INCR+PEXPIRE pipeline when `UPSTASH_REDIS_REST_URL/TOKEN` are set,
  bounded in-memory fallback on absence/failure. All 18 mutation/AI routes
  use the async limiter.
- **Payment webhook skeleton** (`/api/webhooks/payment` + `src/lib/webhook.mjs`):
  HMAC-SHA256 over `timestamp.body`, timing-safe compare, 5-minute replay
  window, idempotency via `webhook_events` unique(provider,event_id)
  (duplicate delivery acks without reprocessing), fails closed 503 until
  `PAYMENT_WEBHOOK_SECRET` is set. Provider event→booking mapping is the
  one TODO when a gateway is chosen.
- **WhatsApp/email senders** (`src/lib/messaging.ts` + secured
  `/api/cron/outbox`, Vercel cron every 15 min): WhatsApp Cloud API + email
  API interfaces, env-ready, **never send without keys**, recipients resolved
  server-side at send time (outbox rows store no contact data), exponential
  backoff, max 5 attempts, no PII in logs/responses.

**Business completeness (migration `0005_phase4.sql`):**
- Vendor plans (Free / Featured monthly Rs 3,000 / Featured season Rs 12,000,
  seeded, admin-editable rows), `vendor_subscriptions`, `featured_until` +
  `plan_code` on vendors, featured-first search sorting + ★ Featured badge.
  Guard trigger extended: owners cannot self-feature/change plan/commission;
  admin + service role can.
- **Commission settings admin** (`/admin/settings`): token % and per-category
  commission defaults in `platform_settings` (admin-only RLS, no public read),
  per-vendor plan/featured/commission assignment, all audit-logged.
- **Coupons / platform deals** (anti-bypass): percent/fixed, caps, min total,
  expiry, max uses, per-user limit, vendor/category/city scoping; codes are
  **not client-readable** (no enumeration), validation is rate-limited and
  server-side, redemption is atomic (`redeem_coupon` row-lock RPC, revoked
  from clients) inside the booking flow with race rollback. Booking form has
  an Apply-code field; discount reduces payable/token/commission and is
  recorded on the booking. Demo deals offline: `SHADIDATE10`, `HYDERABAD5`.

**PWA + performance:** installable manifest (`/manifest.webmanifest`), logo
icons 192/512/maskable/apple-touch generated from the brand mark, service
worker (`public/sw.js`) caching only static assets + `/offline` fallback —
API/auth/admin/dashboard/NIC/booking/contract/vendor paths are network-only
and never stored on device. Assistant widget lazy-loaded (`next/dynamic`,
ssr:false). Bundle: 103 kB shared First Load JS; most pages 104–113 kB,
vendor-listing pages 150 kB (framer-motion cards), verify-nic 189 kB
(Supabase storage upload), login 174 kB (Supabase auth).

**Content/SEO:** original wedding guides for all 5 cities (`/guides`,
`/guides/hyderabad` etc. — areas, realistic budgets, season, local tips,
live vendor cards), FAQ (`/faq`, FAQPage JSON-LD), vendor onboarding landing
(`/for-vendors`) with plain-language commission explanation and plan pricing.
Sitemap + footer updated.

### Verify (Phase 4)
```bash
npm test            # 49 unit tests (incl. coupons, webhook, rate limiter, featured)
npm run typecheck   # clean
npm run lint        # 0 errors, 0 warnings (any is an error)
npm run build       # ~70 routes
npm run start       # then: npm run smoke -- http://localhost:3000  (32 checks)
npm run visual-audit -- http://localhost:3000
```

### Done vs remaining (end stage)
Done: Phases 1/1.5/2/3/4 code, demo-mode testable offline, migrations
0001–0005. Remaining, in order: (1) Muhammad signs in to Supabase +
Cloudinary himself (Gmail connection does not carry over; Supabase dashboard
has no Google sign-in), secret keys into hosting env only, never chat;
(2) run migrations 0001→0005 in order, Google OAuth config, make admin;
(3) live tests: RLS pen-test with two users, OCR on own CNIC, token payment
end-to-end, coupon redemption race, webhook with chosen gateway + secret,
WhatsApp/email sender keys + template approval, Upstash keys;
(4) `npm audit` (registry 403 in build env; CI reports it) + dependency
updates; (5) real screenshot visual QA mobile/tablet/desktop light+dark
(Playwright download still pending Muhammad's approval — not retried);
(6) founding Hyderabad vendor onboarding, delete demo data/coupons, deploy
(Vercel config + crons ready), monitor `/api/health`; (7) expand
Sukkur → Larkana → Nawabshah → Mirpurkhas. Do not claim zero vulnerabilities:
live RLS/OCR/gateway paths are untested until connection, by design.

## Phase 5 — production polish (done, migration 0006 to run)

Version 0.5.0. Implemented systematically from Muhammad's Phase 5 spec
(deals = vendor packages/bookings, transactions = bookings/token payments,
promotions = existing DB vendor plans + coupons; no prices/contacts invented):

- **Demo data removed entirely.** No demo vendors, demo coupons
  (SHADIDATE10/HYDERABAD5 gone), offline demo booking/contract, or
  localStorage demo records. Real DB only; unconfigured/unreachable APIs
  fail closed (503) and pages show professional empty states. Vendors
  flagged `is_demo` in DB never surface publicly. Migration 0006 deletes
  nothing; optional demo-row cleanup SQL is commented at its bottom.
- **Theme:** semantic success/warning/error/info tokens (light+dark,
  AA+ contrast verified), `.alert-*`/`.badge-*`, kind-aware toasts.
- **Disputes:** no `window.prompt/alert/confirm` anywhere. Modal create
  (subject/category/description/evidence), `/disputes` list + detail with
  timeline/replies/evidence, admin review/respond/resolve, vendor
  visibility, RLS + server authorization, booking dispute columns synced.
- **Pre-booking chat:** "Chat with vendor" on vendor profile before any
  token; conversations/messages with RLS (participants only), unread
  badges, 5s polling, timestamps, mobile/desktop UI. Temporary photos:
  private `chat-temp` bucket only (never Cloudinary, never permanent
  URLs), 5-minute signed URLs minted per request, auto-delete on
  conversation close, 24h expiry + hourly cron cleanup, type/size/magic-
  byte checks. LIMITATION: deletion removes the server copy and future
  access; it cannot recall screenshots/downloads, browser-cached copies,
  or a signed URL inside its 5-minute life.
- **Navbar:** auth-aware (Login/Register logged out; avatar/initials +
  name dropdown, Messages/My Disputes/Settings/Logout logged in; Admin
  link only for admins, enforced server-side in admin layout + APIs).
  Mobile menu locks body scroll, drawer scrolls itself, Escape closes.
- **Registration/login:** full name, password rules + visibility,
  duplicate detection, email OTP step (Supabase-managed: expiry,
  single-use, hashed; resend cooldown/attempt limits + server rate-limit
  guards), Google unchanged, login brute-force throttling, generic errors.
- **Dashboards:** role sidebars (user/vendor/admin), collapsible desktop,
  mobile drawer, active states, no dead links. Admin: real DB stats,
  users/vendors/payments/disputes with search/filter/pagination, confirm
  dialogs, audit logs. Vendor promotions page from DB plans
  (Free / Featured Rs 3,000/30d / Season Rs 12,000/180d), paid activation
  pending admin verification of the payment reference.
- **Homepage:** original SVG Ajrak-inspired pattern + Sindhi Topi motif
  (madder/indigo/white), premium modern hero, contrast-safe both themes.
  Footer real links only; `/privacy`, `/terms`, `/help` added.
- **Migration `0006_phase5.sql`** (additive): conversations, chat_messages,
  disputes, dispute_messages, RLS helpers/policies, indexes, private
  `chat-temp` + `dispute-evidence` buckets (no client storage policies —
  service-role + signed URLs only).

### Manual configuration for Phase 5 (Muhammad)
1. Run `supabase/migrations/0006_phase5.sql` in SQL Editor (after 0001-0005).
2. Supabase Auth -> Providers -> Email: enable **Confirm email**.
3. Auth -> Email Templates -> Confirm signup: include the code, e.g.
   `Your ShadiDate confirmation code is {{ .Token }}` (keep
   `{{ .ConfirmationURL }}` too if link confirm should also work).
4. Auth -> Rate limits: set OTP expiry (10-15 min recommended) and email
   send limits. OTP hashing/expiry/single-use are Supabase-managed.
5. Verify buckets `chat-temp` and `dispute-evidence` exist and are private.
6. Supply real Easypaisa/JazzCash/bank account details to display on the
   vendor promotions page (none invented in code); admins activate paid
   promotions from Admin -> Settings after verifying the reference.
7. Live-test after migration: register+OTP, chat text/photo/close-delete,
   dispute create/resolve, promotion request. These paths are code-complete
   but untested against the live Supabase until 0006 runs.
8. Screenshot QA (mobile/tablet/desktop, light/dark) still pending a
   browser; visual-audit script passes HTML/contrast checks.
9. `npm audit` still blocked by registry policy in this environment;
   CI reports it — run before public launch.

Verified Phase 5: 69/69 unit tests, typecheck clean, lint 0/0,
production build passes (~90 routes, shared First Load JS 103 kB),
smoke 34/34, visual-audit passed. No zero-vulnerability claim.

## Phase 6 — Urdu, offline payments, disputes fix (done, migrations 0006→0007 to run)

Version 0.6.0. From Muhammad's "SECOND PHASE" spec.

- **Full Urdu**: 641-key EN/UR dictionary (exact parity, tested) + payments/
  disputes dictionaries; every UI surface translated incl. API errors mapped
  client-side; Noto Nastaliq Urdu; proper RTL (logical properties); IDs/IBAN/
  email stay LTR-readable; language persists (localStorage + cookie, SSR
  correct, switch without refresh/logout).
- **Mobile Urdu bug fixed**: root cause was the skip-link `left:-9999px`
  expanding RTL scrollable area so mobile anchored in empty overflow (only
  fixed chat assistant visible). Clip-technique skip-link + `overflow-x:clip`
  + regression tests.
- **Offline payments**: vendor bank accounts CRUD (multiple, default, PK IBAN
  mod-97 validation, AES-256-GCM encrypted, masked, never public — shown only
  to the booking customer at payment stage); payment screen with copy-IBAN,
  transaction ID required, screenshot OPTIONAL to private `payment-temp`
  bucket (never Cloudinary/public), admin-only signed view, auto-delete on
  verify/reject + daily expiry cron; admin verification dashboard (search/
  filter/history/notes/no self-verification); premium workflow via admin
  platform payment accounts + editable plan prices (existing DB plans, no
  invented prices/details; empty state until admin adds an account).
- **Self-booking blocked** in UI, booking API, and DB trigger.
- **Disputes fixed end-to-end**: root cause of live failure was migration
  0006 not run + errors masked as 500/404; now coded 503 setup message EN/UR
  naming 0006/0007. Seven statuses, user/vendor/admin views, search/filter,
  activity/audit, notifications (updated/resolved templates), eligibility.
- **Avatar initials** (first+last) everywhere; mobile avatar-only dropdown.
- **Opening animation** 4.5s logo intro, Skip, once per session,
  reduced-motion safe, sound OFF by default with toggle (original vocal hum
  `public/intro-vocal.mp3`, no instruments, no autoplay).
- **CI hardened** (smoke fail-fast with logs, typecheck after build, no
  secrets needed). Note: `next/font/google` fetches Nastaliq at build time —
  fine on Vercel/GitHub; offline builds need network or self-hosting later.
- Terms/privacy/FAQ payment policies EN+UR (offline manual verification,
  screenshot optional/private/deleted, never share OTP/PIN, no invented legal
  guarantees, professional-review note).

### Manual configuration for Phase 6 (Muhammad) — IN ORDER
1. Run `supabase/migrations/0006_phase5.sql` in SQL Editor (if not done).
2. Run `supabase/migrations/0007_phase6.sql` (additive, re-runnable; bank
   accounts, platform accounts, premium requests, payment submissions,
   private `payment-temp` bucket, self-booking trigger, dispute statuses).
3. Optional env: `BANK_ENCRYPTION_KEY` (32-byte base64). If unset, falls
   back to `CNIC_ENCRYPTION_KEY`. Never change it after bank accounts exist.
4. Admin -> Payment accounts: add your real platform account(s) for premium
   payments (none invented). Vendors add their own bank accounts.
5. Verify buckets `chat-temp`, `dispute-evidence`, `payment-temp` are private.
6. Live-test: Urdu mobile switch, bank account add, booking payment submit
   (with + without screenshot), admin verify/reject (screenshot deleted),
   premium request->verify->active, dispute create->awaiting->reply->resolve,
   self-booking blocked. Code-complete but untested against live Supabase
   until migrations run.
7. Deploy: copy changed-files ZIP over your app folder (keep `.env.local`
   and `.git`), `git add . && git commit && git push` — Vercel auto-deploys.
   Cron cleanup runs daily on Hobby (screenshot expiry deletion can lag up
   to a day; decision-time deletion is immediate).

Verified Phase 6: see Phase6-Implementation-Report.txt. No zero-vulnerability
claim. Screenshot QA on real devices still pending; guide body text and
vendor-entered content remain in their source language.
