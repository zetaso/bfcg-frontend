# BFCG website — project notes

Planning notes, decisions and next steps. Last updated: 2026-11-27.

Prices, fees and legal details below were checked on that date and change often. **Verify them at the
official source before relying on them** (links at the end).

---

## 1. Current state

**Nothing here is in production yet.** This is a rebuild of the live site, which is still the old
Vue 3 + Express (`bfcg90/bfcg-front`, `bfcg90/bfcg-api`) on Vercel. The new app replaces it once the SSR
version is ready (see `TODO.md` steps 8–9).

| Part | Stack | Repo / branch |
|---|---|---|
| Frontend | React Router 8 (framework mode, **SPA**: `ssr: false`), Tailwind 4, on Vercel | `zetaso/bfcg-frontend` · `wip/admin-panel` |
| API | Express 5 + Supabase JS (publishable key only) | `zetaso/bfcg-api` · `wip/admin-panel` |
| Data / auth / files | Supabase (Postgres + RLS, Auth, Storage bucket `images`) | migrations in `api/supabase/migrations` |

**Built so far**
- Flat, sharp restyle with the BFCG palette as Tailwind tokens (`app/app.css`). Radius and shadow
  tokens are disabled on purpose; no gradients.
- All public text lives in `site_settings` (with `section`, `kind`, `display_order`) and is loaded once by
  the `layouts/Main` clientLoader, with code fallbacks in `app/lib/settings.tsx`.
- Admin panel at `/admin`:
  - site text editor (form generated from `site_settings`);
  - services (show/hide, reorder, edit, image upload, highlights);
  - testimonials.
- Admin auth:
  - Supabase Auth plus the `public.admins` table;
  - tokens live in **httpOnly cookies** (scoped to `/api/v1/admin`); nothing is kept in `localStorage`;
  - **session limits enforced in the database**: 1 h idle, 8 h absolute
    (`admin_session_policy`, `admin_session_touch()`). `is_admin()` also requires a live session;
  - Origin check (CSRF), CORS allowlist, login rate limiting;
  - the panel warns 2 minutes before expiry.
- Uploads are resized to at most 1600 px and stored as WebP (sharp).

**Open items**
- [ ] Apply migrations `20261125140000_testimonials_settings.sql` and `20261126120000_admin_session_limits.sql`
      (the API needs the second one before deploying).
- [ ] Test the admin flow end to end: login, edit, upload, idle warning, logout.
- [ ] Re-upload the 9 existing service images through the admin panel (originals are 0.75–3.5 MB / up to 8000 px).
- [ ] Delete or hide the English sample testimonial ("Tragal").
- [ ] Production env vars: `ALLOWED_ORIGINS`, `TRUST_PROXY=1` if behind a proxy, cookie settings (see the API `.env.example`).
- [ ] Frontend and API must share a site (`bfcg.cl` + `api.bfcg.cl`, or a proxy), otherwise Safari/Firefox block the cookie.
      This goes away with the SSR consolidation below.
- [ ] Optional: a "close my other sessions" button (the API endpoint already exists).
- [ ] Optional: remove the unused `bcrypt` and `jsonwebtoken` from the API, and `JWT_SECRET` from `.env`.
- [ ] Merge `wip/admin-panel` into `main` / `master` once tested.

---

## 2. Decision: move to SSR (for SEO)

The goal of the site is to position BFCG online, so SEO matters. With SSR the HTML arrives with the real
content already in it (services, texts), instead of an empty page that JavaScript fills in later.

### Target architecture: one full-stack React Router app

```
Browser ──► React Router app (SSR, on the host)
              ├─ loaders / actions (server)  ──► Supabase (secret key, server-only)
              ├─ resource routes: webhooks, video tokens, sitemap.xml
              └─ admin panel (same app, same domain, first-party cookies)
```

- **Drop the separate Express API.** With SSR, loaders, actions and resource routes *are* the backend.
  Express would only duplicate them. Keep a separate API only if another client (mobile app,
  integrations) ever needs it.
- **What carries over unchanged:** DB schema, migrations, RLS, session-limit design, UI components,
  admin pages.
- **What moves:** Express controllers become loaders/actions. The session logic (`src/auth/session.js`,
  `requireAdmin`, origin check) moves into server modules (`*.server.ts`).
- **Benefits:**
  - one deployment and one domain;
  - the cookie cross-site problem disappears;
  - admin forms can use `action`s;
  - fewer places to secure.

### SSR migration steps
1. `ssr: true` in `react-router.config.ts`. The host adapter is the Vercel preset today (or Cloudflare; see §3).
2. Public data → `loader`: `layouts/Main` (site_settings), services list (currently a `useEffect`),
   service detail, testimonials.
3. Add `meta` exports per route: title, description, canonical, Open Graph image for WhatsApp/LinkedIn
   previews. Add a `sitemap.xml` and a `robots.txt` resource route, plus structured data
   (`Organization`, `Service`) as JSON-LD.
4. Guard browser-only code: no `window` or `localStorage` outside effects. The only global
   `HydrateFallback` concern is for the remaining client loaders.
5. Port the API:
   - Supabase clients in `app/lib/supabase.server.ts` (secret key server-only);
   - admin auth middleware as a helper used by admin loaders/actions;
   - same cookie, origin-check and rate-limit rules.
6. Admin routes: replace `adminFetch` + `clientLoader` with `loader`/`action` on the server. Keep
   `SessionWatcher` for the expiry warning.
7. Uploads: an action that receives the file, runs sharp, and stores it in Supabase Storage.
   Check the host's body size limit (Vercel functions have one), or upload straight to Storage with a
   signed upload URL.
8. Remove the Express repo from deployment once everything is ported. Archive it.

Rough effort: about 2–4 focused weeks including the port. The SSR switch for public pages alone takes 1–2 days.

---

## 3. Hosting: free tiers now, what to pay for later

### Important now
- **Vercel Hobby (free) is for non-commercial use only.** A business website counts as commercial use,
  so strictly it needs **Pro** (Vercel lists Pro with $20/month of included usage credit; check the base
  price on vercel.com/pricing). If unsure, Vercel says to ask their support.
- **Supabase Free pauses a project after 1 week of inactivity.** You then have to restore it by hand,
  and while paused the site loses its texts and services. Every visit reads the DB, so real traffic
  keeps it awake, but a quiet week would break the site. The free plan also has **no backups**.

### Recommendation (decided 2026-11-27: Cloudflare Workers, see `TODO.md`)

| Stage | Frontend host | Supabase | Approx. cost |
|---|---|---|---|
| Launch (no payments) | **Cloudflare Workers free**: commercial use allowed. If its 10 ms CPU limit per request is ever hit, Workers Paid is ~$5/month | Free, plus a daily keep-alive ping and weekly `supabase db dump` backups | $0 / month |
| Selling (payments, customer accounts) | Vercel Pro (or Cloudflare paid) | **Pro ($25/month)**: no pausing, daily backups, more resources | ~$45 / month + usage |
| Courses | same | Pro, plus storage/egress as needed | + video platform usage (§5) |

Why upgrade Supabase as soon as money is involved:
- orders, enrollments and customer accounts can't be lost, so daily backups are essential;
- a paused database during a sale is unacceptable.

Also plan for, all with free tiers to start:
- **Domain:** `bfcg.cl` through NIC Chile.
- **Transactional email:** purchase confirmations (legally required, §4.4), password resets.
  Resend, Postmark or similar.
- **Error monitoring:** Sentry.
- **Uptime check:** e.g. UptimeRobot, so you hear about outages before customers do.

---

## 4. Payments in Chile

### 4.1 First, what will actually be sold online
- **Consultancy for mining/industrial companies** (the Collahuasi/SQM-type clients) is B2B. It's sold by
  quote and contract, invoiced with a **factura**, and paid by bank transfer. That doesn't need a cart:
  keep the contact form and maybe add a "request a quote" flow.
- **Online checkout makes sense for:** video courses, fixed-price packages for pymes, workshop seats.
  Design the payments work around those.

### 4.2 Providers

| Provider | What it is | Card fees (approx., + IVA) | Payout | Notes |
|---|---|---|---|---|
| **Webpay Plus** (Transbank) | The standard Chilean card checkout; customers trust it | credit ~2.29–2.35 %, debit ~1.49–1.75 %, plus small UF minimums per transaction | debit ~1, credit ~2 business days | Lowest card fees. Official SDK (`transbank-sdk`). Needs a commerce affiliation and passing their integration validation. |
| **Mercado Pago** (Checkout Pro / API) | Hosted checkout + wallet | ~3.19 % instant, ~2.89 % with 10-day release (sources vary for Checkout Pro) | instant to MP balance; slower to the bank | Easiest onboarding; good SDKs and webhooks; installments; bank transfers via Fintoc. |
| **Flow** | Aggregator: Webpay, transfers (Khipu/Etpay) and more behind one integration | cards ~2.89 %; transfers ~0.99 % + $100 CLP | transfers ~3 business days | Easy for small businesses; one integration, many methods. Confirm current rates with Flow. |
| **Khipu / Fintoc** | Pay by bank transfer | usually cheaper than cards (Khipu ~2.98 % per third parties; Fintoc not published) | — | No chargebacks. Good for high-ticket items. Fintoc now also does cards. |
| **Stripe** | — | — | — | **Not available for Chilean companies** without a foreign entity (e.g. a US LLC). Skip it. |

**Recommendation**
1. **Start with Flow or Mercado Pago.** Fast onboarding, cards and transfers through one integration,
   good docs. Mercado Pago if you want the quickest setup and wallet users; Flow if you want Webpay's
   familiarity plus transfers.
2. **Move to Webpay Plus directly** once volume makes the fee difference worth the affiliation and
   validation work.
3. Offer a **bank-transfer option** (Fintoc/Khipu, or via Flow/MP) for expensive items: cheaper, and no chargebacks.

### 4.3 Integration best practices
- **Never touch card data.** Use the provider's hosted checkout or redirect (Webpay Plus, MP Checkout
  Pro, Flow). Card numbers never reach our servers, which keeps PCI compliance minimal.
- **The server decides the price.** Create the order on the server with the amount read from the DB.
  Never trust an amount sent by the browser. Store CLP as **integers** (CLP has no decimals).
- **Order state machine:** `pending → paid → fulfilled`, plus `failed`, `expired`, `refunded`.
  Expire unpaid orders after N minutes.
- **Confirm payments server-to-server.** Never grant access because the customer landed on a "success" page:
  - Webpay: call `commit` on return and check the response status/amount.
  - Mercado Pago: on webhook, fetch the payment by ID from their API and check status/amount/reference.
  - Flow: call `payment/getStatus` with signed parameters.
- **Webhooks:**
  - verify signatures (MP `x-signature` HMAC; Flow HMAC-SHA256 with the secret key);
  - HTTPS only; answer 200 quickly and process afterwards;
  - expect duplicates and out-of-order delivery.
- **Idempotency:** a unique constraint on the provider's transaction/payment ID. Processing the same
  notification twice must not grant access twice or double-count.
- **Secrets:** server-only env vars, separate sandbox and production credentials, never in the frontend.
  Rotate them if leaked.
- **Test in sandbox first:** Transbank integration environment and test cards; MP and Flow sandboxes.
  Include failed and cancelled payments, and a user closing the tab mid-payment.
- **Reconciliation:** a daily (later automated) comparison of provider reports against `paid` orders.
- **Refunds:** an admin action that calls the provider's refund API and records it. Revoke course
  access on refund.
- **Chargebacks:** keep evidence (order, confirmation email, course access logs).
- **Logging and audit:** log order and payment events. Never log credentials or tokens.

### 4.4 Legal and tax (confirm with BFCG's accountant)
- **Consumer law** (Ley 19.496 as amended by Ley 21.398 "Pro Consumidor"; SERNAC):
  - **Right of withdrawal (retracto):** 10 days for online purchases. For services it runs from
    contracting. It can be excluded for some services, but **only if the exclusion is shown clearly and
    prominently before the purchase**.
  - **Written confirmation:** a confirmation of the contract must be sent (email works). **Without it,
    the withdrawal period extends to 90 days.**
  - **Before payment (DS 6/2021 e-commerce rules), show:** who sells (company name, RUT), the total
    price including taxes, conditions, and how to contact them.
  - For **digital courses**, decide and clearly state the withdrawal policy (e.g. excluded once the
    content has been accessed, if the law allows it for that case; confirm).
- **Tax (IVA):**
  - Since 2023 (Ley 21.420) services are subject to IVA by default. Company consultancy is generally
    taxed (19 %).
  - **Courses and training may be exempt** (art. 13 N° 4 Ley IVA). Confirm how BFCG's courses
    classify (SENCE-certified or not, etc.).
  - Prices shown to consumers must include IVA where it applies.
- **Receipts:** each online sale needs an electronic **boleta** (or a **factura** for companies).
  Automate it on the `paid` webhook through an e-invoicing provider with an API (e.g. OpenFactura/Haulmer,
  Bsale, LibreDTE) or the SII system. Ask the accountant which document and tax treatment applies to each product.
- **Required pages:** terms and conditions, privacy policy (customer data), withdrawal/refund policy,
  contact details.

---

## 5. Video courses (future, a few months after launch)

### Build vs buy
- **Buy:** Hotmart (big in LatAm), Teachable or Thinkific handle hosting, payments, receipts and piracy
  protection for a commission. The BFCG site markets the courses and links out.
- **Build:** more control and no commission, but we own payments, receipts and video security.
- The old Vue site sold courses through **Shopify** (`@shopify/storefront-api-client`, a cart, `hls.js`).
  Ask BFCG how that went before deciding.

### If we build
- **Customers:** Supabase Auth for buyers (magic link / Google). Admins keep the strict session limits;
  customers get normal sessions.
- **Data:** `courses`, `lessons`, `orders`, `enrollments (user_id, course_id, source, expires_at)`.
  A payment webhook creates the enrollment.
- **Video platform** (don't serve video from Supabase Storage): Bunny Stream (cheap, DRM option),
  Mux (best developer experience, DRM) or Cloudflare Stream. All provide HLS adaptive streaming,
  signed playback URLs and domain restriction.

### Anti-piracy layers
You can't stop every screen recording. The aim is to make piracy hard, traceable and not worth it.
1. **Signed, short-lived playback tokens.** A server route checks the enrollment, then signs a token
   valid for minutes and tied to the user. Shared links stop working.
2. **Encrypted HLS.** Keys are only served to authorized sessions, which defeats casual "video
   downloader" extensions.
3. **DRM (Widevine / FairPlay / PlayReady).** Stops most download tools. On many devices screen
   recording shows black. Extra cost: add it when revenue justifies it.
4. **Dynamic visible watermark** with the buyer's email or ID, moving around the player. The strongest
   deterrent against re-uploads, and it makes leaks traceable.
5. **Concurrent-stream and device limits per account.** Stops one paid account being shared by many people.
6. **Legal:** terms of use, plus takedown requests where copies appear.

Layers 1, 2, 4 and 5 are cheap and cover most real-world piracy. DRM is the upgrade.

---

## 6. Roadmap

1. **Now:** finish the open items (§1) and test, then merge.
2. **Next (SEO), before replacing the live site:**
   - SSR migration and consolidation into one React Router app (§2);
   - meta tags, sitemap, JSON-LD;
   - one domain;
   - 301 redirects from the old site's URLs, then replace the old Vue site.
   - Fix hosting terms: Vercel Pro or a commercial-friendly free host (§3).
3. **Before selling anything:**
   - Supabase Pro and transactional email;
   - legal pages; accountant sign-off on boleta/IVA (§4.4).
4. **Payments:**
   - provider (Flow or Mercado Pago first);
   - orders, webhooks, receipts automation (§4.3).
5. **Courses:** build vs buy decision. If build: customer auth, enrollments, video platform, anti-piracy
   layers 1/2/4/5, DRM later (§5).

---

## Sources (checked 2026-11-27)

Hosting
- Vercel Hobby plan (non-commercial): https://vercel.com/docs/plans/hobby
- Vercel fair use: https://vercel.com/docs/limits/fair-use-guidelines
- Vercel pricing: https://vercel.com/pricing
- Supabase pricing: https://supabase.com/pricing
- Supabase billing FAQ: https://supabase.com/docs/guides/platform/billing-faq

Payments
- Transbank official rates (verify here): https://publico.transbank.cl/tarifas
- Fee comparisons (third-party, 2026):
  - https://digitalizame.cl/comisiones-pasarelas-de-pago-chile/
  - https://comocobro.cl/medios-de-pago/transbank
  - https://comocobro.cl/medios-de-pago/mercado-pago
  - https://vendeweb.cl/blog/webpay-vs-mercado-pago-vs-flow
- Flow (transfer rates guide): https://web.flow.cl/Guía de transferencias bancarias con Flow.pdf
- Flow payment links: https://web.flow.cl/en-cl/link-de-pago
- Mercado Pago + Fintoc transfers: https://www.df.cl/mercados/banca-fintech/mercado-pago-ofrecera-transferencias-bancarias-en-su-checkout-tras-alianza
- Fintoc adds cards: https://chocale.cl/2026/01/fintoc-suma-pagos-con-tarjetas-a-su-pasarela/
- Stripe in Chile: https://decixium.com/es/global-commerce/stripe-chile-disponibilidad-limites-alternativas/

Legal and tax
- SERNAC, e-commerce rights: https://www.sernac.cl/portal/618/w3-propertyvalue-20982.html
- SERNAC, derecho a retracto: https://www.sernac.cl/portal/617/w3-propertyvalue-64530.html
- What an online store must show (DS 6/2021): https://klevo.cl/blog/que-debe-informar-tienda-online-chile-ley/
- IVA on services, Ley 21.420 (SII jurisprudence): https://www.sii.cl/normativa_legislacion/jurisprudencia_administrativa/ley_impuesto_ventas/2022/ley_impuesto_ventas_jadm2022.htm
- Advisory services and IVA: https://transtecnia.cl/noticias/los-servicios-de-asesorias-y-su-tratamiento-en-el-iva/
- Ley 21.420 summary: https://facele.cl/ley-21-420-modificaciones-a-la-ley-del-iva/
