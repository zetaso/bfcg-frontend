# TODO: SSR and moving the API into React Router

Goal: one React Router 8 app with SSR, deployed on **Cloudflare Workers**, talking to Supabase directly.
The new Express API (`zetaso/bfcg-api`) gets folded into it. Background and reasoning are in `NOTES.md` §2–3.

Context: **none of the new code is in production.** The live site is still the old Vue 3 + Express
(`bfcg90/bfcg-front`, `bfcg90/bfcg-api`) on Vercel. The new app replaces it at the end (step 9).
The new Express API was never deployed, so it can be removed freely.

Ground rules for this work:

- Work on a new branch `feat/ssr`, created from `wip/admin-panel`. Commit after every step that works.
- Keep the security model as it is:
  - publishable key on the server;
  - admin writes carry the admin's JWT, so RLS and `is_admin()` (session limits) stay the authority;
  - **no Supabase secret key needed.**
- Until step 9 the old Vue site stays live on the domain. Don't touch its DNS or deployments.

---

## Step 0: Setup (≈1 h) ✅

- [x] `git switch wip/admin-panel && git switch -c feat/ssr`
- [x] Checked Cloudflare's React Router template (`npm create cloudflare@latest -- --framework=react-router`)
      in a scratch folder. Differences from what this plan expected:
  - `workers/app.ts` **doesn't pass `env` through `context`** any more. Server code imports it:
    `import { env } from "cloudflare:workers"`. Step 1 is updated to match.
  - typecheck runs `wrangler types`, which writes `worker-configuration.d.ts` (gitignored) with a typed
    `Env` built from `wrangler.jsonc` and `.dev.vars`. Rerun it (`pnpm cf-typegen`) after changing either.
  - TypeScript is split: `tsconfig.cloudflare.json` (app + worker) and `tsconfig.node.json` (vite config).
- [x] Applied the same setup here:
  - [x] `@cloudflare/vite-plugin` and `wrangler` (dev dependencies). pnpm 11 needed `esbuild` and
        `workerd` allowed to run install scripts (`allowBuilds` in `pnpm-workspace.yaml`);
  - [x] `wrangler.jsonc` (name `bfcg`, entry `workers/app.ts`). `compatibility_date` is `2026-11-30`,
        the newest date the installed `workerd` supports (pnpm 11 holds back brand-new releases);
  - [x] `workers/app.ts`, copied from the template;
  - [x] removed `@vercel/react-router`, `@react-router/node`, `@react-router/serve`, `vercelPreset()`,
        the old Node `Dockerfile` and the tracked `.vercel/` build output;
  - [x] scripts: `dev`, `build`, `typecheck`, `deploy`, `preview`, `cf-typegen`;
  - [x] `react-router.config.ts`: `ssr: true`.
- [x] `.dev.vars` (gitignored) created from `.dev.vars.example`. **Fill in** `SUPABASE_URL` and
      `SUPABASE_PUBLIC_KEY` before step 1.
- [x] `pnpm typecheck` and `pnpm build` pass; `pnpm dev` serves every route (unknown URLs give 404).
      Cloudflare's types make `res.json()` return `{}`, so the old `fetch(API_URL…)` calls got a
      temporary `any` (marked `TODO(ssr)`; they disappear in steps 2, 5 and 7).
      Note: the server still sends only the `HydrateFallback` shell, because every route uses a
      `clientLoader`. Real server HTML starts in step 2.

## Step 1: Server modules (≈2 h)

Everything under `app/lib/.server/` is never sent to the browser (React Router enforces this).

- [x] `app/lib/.server/env.ts`: a typed helper around `import { env } from "cloudflare:workers"`
      that fails loudly if a variable is missing (the `Env` type comes from `worker-configuration.d.ts`).
- [x] `app/lib/.server/supabase.ts`: port of `api/src/config/supabase.js`:
  - `anonClient(env)`
  - `authClient(env)` (fresh per login/refresh)
  - `userClient(env, accessToken)`
- [x] `app/lib/.server/session.ts`: port of `api/src/auth/session.js`:
  - cookies via React Router `createCookie`: names `bfcg_admin_at` / `bfcg_admin_rt`, `httpOnly`,
    `secure` (env), `sameSite: "lax"`, **path `/`** (not `/admin`: React Router fetches loader data from `/admin.data`, which a `/admin` cookie path doesn't cover);
  - `touchSession`, `refreshTokens`, `signOutAtSupabase`;
  - `jwtClaims` using `atob` instead of `Buffer` (the Workers runtime has no `Buffer` unless `nodejs_compat` is on).
- [x] `app/lib/.server/admin.ts`: `requireAdmin(request)`, a port of `middleware/requireAdmin.js`:
  - returns `{ db, user, session, headers }` (`headers` holds `Set-Cookie` when tokens were refreshed);
  - on failure it **throws** `redirect("/admin/login?expired=1")` with cookie-clearing headers;
  - every admin loader and action starts with `const admin = await requireAdmin(request)`
    and returns `data(payload, { headers: admin.headers })`.
- [x] `app/lib/.server/security.ts`:
  - `assertSameOrigin(request)` for every action (the `Origin` header must equal `new URL(request.url).origin`).
    This replaces the `ALLOWED_ORIGINS` list, since everything is same-origin now.
  - Login rate limiting: use the Workers **Rate Limiting binding** in `wrangler.jsonc`
    (10 attempts / 15 min per IP, IP from the `CF-Connecting-IP` header). Check it's available on the
    free plan; fallback is a Cloudflare dashboard rate-limiting rule on `POST /admin/login`.
- [x] Commit: "Add server modules for Supabase, sessions and admin guard".

## Step 2: Public pages to loaders (≈2–3 h)

- [x] **URL decision first:** rename the public routes to Spanish (`/servicios`, `/servicios/:slug`)
      in `routes.ts` and every link. The site is in Spanish, Spanish keywords in URLs help search, and
      `/servicios` matches the old site's URL, so it needs no redirect. Admin routes can stay as they are.
- [x] `layouts/Main.tsx`: `clientLoader` becomes `loader`, reading `site_settings` with `anonClient`.
      Keep the fallbacks from `app/lib/settings.tsx`.
- [x] `pages/Home.tsx`: a `loader` returning `{ services, testimonials }` together (`Promise.all`).
      Pass them as props to `ServicesComponent` / `TestimonialsComponent` and delete their `useEffect` fetches.
- [x] `pages/Services.tsx`: a `loader` for the services list.
- [x] `pages/ServiceDetail.tsx`: a `loader` by slug. On a missing slug,
      `throw data(null, { status: 404 })` so search engines get a real 404.
- [x] Remove the `HydrateFallback` from `root.tsx` if no `clientLoader` is left; otherwise keep it.
- [x] Browser-only code check: `NavbarComponent` (scroll listener), `SessionWatcher`, and the
      `localStorage` cleanup in `api.ts` only run in effects. No `window` at module level.
- [x] Check with JS disabled in the browser: the home page, a service and the service list show real
      content. Commit: "Load public data on the server".

## Step 3: SEO basics (≈2 h)

- [ ] `meta` export on each public route: `title`, `description`, `og:title`, `og:description`,
      `og:image` (absolute URL), `og:type`, and a `canonical` link. The service detail page takes them
      from the service (title, short description, image).
- [ ] Add site settings rows (new migration) for the default SEO title, description and share image,
      editable in the admin panel.
- [ ] Resource route `sitemap.xml`: home, `/services`, and every active service slug.
- [ ] Resource route `robots.txt`: allow everything except `/admin`; point to the sitemap.
- [ ] JSON-LD in the home page: `Organization` (name, logo, contact, social profiles from settings).
      Each service page gets a `Service`.
- [ ] `<html lang="es">` is already set. Check there's one `h1` per page.
- [ ] **301 redirects from the old site's URLs**, so Google keeps the ranking the old pages earned and
      old links/bookmarks keep working. Old Vue routes (from `bfcg-front/src/router/index.js`), with
      `/servicios` kept as is:

      | Old URL | Redirect to |
      |---|---|
      | `/nosotros` | `/#nosotros` (or a real `/nosotros` page later) |
      | `/contacto` | `/#contacto` |
      | `/servicio/:id` (numeric id) | `/servicios/<slug>` via a fixed id→slug map, else `/servicios` |
      | `/cursos`, `/video/:id`, `/videoDetalle/:id` | `/` for now (courses come back later) |
      | `/login`, `/registrar`, `/perfil`, `/olvidasteContrasena`, `/underconstruction` | `/` |
      | `/admin`, `/adminVideos/:id`, `/adminServicioDetalle/:id` | `/admin` |

      Implement them as `loader`s that `throw redirect(url, 301)`, or as a single catch-all route that
      looks up the map. Build the id→slug map from the old database (the old services' ids and titles).
      Hash targets (`/#contacto`) can't come from a server redirect, so redirect to `/` and let the
      page handle it, or create real `/nosotros` and `/contacto` pages (better for SEO anyway).

- [ ] Commit: "Add meta tags, sitemap, robots, structured data and legacy redirects".

## Step 4: Admin auth (≈2 h)

- [ ] `pages/admin/Login.tsx`: an `action` (port of `authController.login`):
  - same-origin check, then rate limit;
  - `signInWithPassword`, then `touchSession`;
  - set the cookies and `redirect("/admin")`.
    The page uses `<Form method="post">` and shows `actionData.error`. Its `loader` redirects to
    `/admin` if a valid session exists, and shows the `?expired=1` notice.
- [ ] Resource route `admin/logout` (action only): revoke the session and Supabase sign-out, clear
      the cookies, redirect to the login page. The header button becomes `<Form method="post" action="/admin/logout">`.
- [ ] Resource route `admin/session` (loader only): returns `session` info. `SessionWatcher`'s
      keep-alive calls it with `fetch` (same origin, so cookies are sent automatically).
- [ ] `layouts/Admin.tsx`: a `loader` with `requireAdmin`, returning `{ email, session }`.
- [ ] Optional: resource route `admin/sessions/revoke-others`, plus a button.
- [ ] Commit: "Move admin auth to loaders and actions".

## Step 5: Admin pages (≈4–6 h)

Pattern: each page's `loader` reads with `admin.db`, and its `action` handles writes. One form field
`intent` says which write. Inline actions (toggle, reorder, delete) use `useFetcher()`, so the page
doesn't navigate. After an action React Router reloads the loader data automatically, so most manual
local-state syncing can be deleted.

- [ ] **Settings:** a loader (port of `listSettings`) and an action (port of `updateSettings`, only
      changed keys). Keep the sticky save bar and unsaved-changes blocker.
- [ ] **Services list:** a loader (port of `listServices`); action intents `toggle`, `reorder`, `delete`.
- [ ] **Service edit:** a loader by id, or empty for `new`; action intents `save`, `highlight-create`,
      `highlight-update`, `highlight-delete`. After creating, redirect to `/admin/services/:id`.
- [ ] **Testimonials:** a loader (testimonials + service titles); action intents `save`, `create`,
      `reorder`, `delete`.
- [ ] Move the validation helpers from `adminController.js` (`pick`, `nullifyEmpty`, `slugify`,
      `checkHighlight`, `checkTestimonial`, `fromDb`) into `app/lib/.server/validation.ts`, unchanged.
- [ ] Delete `adminFetch` and `app/lib/api.ts` once nothing imports them.
- [ ] Commit per page.

## Step 6: Image uploads without `sharp` (≈2 h)

`sharp` is a native Node module and doesn't run on Workers. Resize **in the browser** before
uploading, and validate on the server:

- [ ] `app/lib/resizeImage.ts` (client):
  - `createImageBitmap(file, { imageOrientation: "from-image" })` (fixes photo rotation);
  - draw on a canvas that fits 1600 px;
  - `canvas.toBlob(cb, "image/webp", 0.8)`.
- [ ] Resource route `admin/upload` (action):
  - `requireAdmin`, then same-origin check;
  - accept only `image/webp`, max **2 MB**;
  - check the file's first bytes really are WebP (`RIFF....WEBP`);
  - upload to Supabase Storage with `admin.db` (RLS applies), `cacheControl` one year;
  - return `{ url }`.
- [ ] Wire it into the service editor (replaces `uploadImage` from `api.ts`).
- [ ] Test with a large phone photo, including a portrait one, to confirm the orientation.
- [ ] Commit: "Resize images in the browser; upload through a resource route".

## Step 7: Clean up and check (≈2 h)

- [ ] Remove `VITE_API_URL` and all `fetch(API_URL…)` calls (search for `API_URL`).
- [ ] `pnpm typecheck` and `pnpm build` pass.
- [ ] Security checklist:
  - [ ] admin loaders and actions without cookies redirect to the login page;
  - [ ] an action called with a foreign `Origin` returns 403;
  - [ ] the 11th login attempt within 15 min is blocked;
  - [ ] cookies are `HttpOnly; Secure; SameSite=Lax; Path=/` (check in devtools);
  - [ ] the idle warning appears and expiry redirects with the notice (test by temporarily setting
        `idle_timeout` to 3 minutes in SQL);
  - [ ] nothing from `.server` shows up in the browser bundle (search the client build for
        `signInWithPassword`).
- [ ] Lighthouse on the home page: SEO and performance scores, and no layout shift from images
      (give `img` tags `width`/`height`).

## Step 8: Deploy to Cloudflare and test in parallel (≈1–2 h)

- [ ] Create the Cloudflare account **under BFCG's email**, not a personal one, so the business owns
      its infrastructure. Do the same for the domain and Supabase (invite yourself as a member).
- [ ] `wrangler secret put SUPABASE_URL` and `SUPABASE_PUBLIC_KEY` (production). Leave
      `COOKIE_SECURE` unset, so cookies are secure.
- [ ] `pnpm run deploy` to the `*.workers.dev` URL and test everything there, while the old site keeps
      serving `bfcg.cl`. Block search engines from the test URL (e.g. `X-Robots-Tag: noindex` when
      the host isn't the real domain), so Google doesn't index a duplicate site.
- [ ] Let BFCG review the new site on that URL and load the real content through the admin panel
      before the switch.

## Step 9: Replace the old site (≈1–2 h plus DNS wait)

- [ ] **Before switching, check what the old site still does.** It has a Shopify cart and course
      videos (`/cursos`). Is anyone buying or watching courses there now? If yes, agree with BFCG how
      those customers keep access (e.g. keep Shopify running) before the switch.
- [ ] Find out where `bfcg.cl`'s DNS is managed today (NIC Chile → Vercel?) and write down the
      current records, so you can roll back.
- [ ] Add the domain to Cloudflare (moving the DNS there is simplest), then attach `bfcg.cl` to the
      Worker as a custom domain. Redirect `www` to the bare domain, or the other way round, but pick one.
- [ ] Right after the switch, check: home, a service, every legacy redirect from step 3, admin login.
- [ ] Google Search Console: verify the domain, submit `https://bfcg.cl/sitemap.xml`, and watch the
      coverage report for 404s over the following weeks (add redirects for any old URL that shows up).
- [ ] Keep the old Vercel deployment for a few weeks as a rollback, then remove it. Archive the
      `bfcg90/bfcg-front` and `bfcg90/bfcg-api` repos, and the new `zetaso/bfcg-api`, which is now
      folded into this app.
- [ ] Later: move `api/supabase/` (migrations) into this repo so the schema lives with the app.

## Alongside (no code, cheap insurance while on the free tiers)

- [ ] **Supabase keep-alive:** a scheduled ping once a day so a quiet week doesn't pause the project.
      Use a Cloudflare Cron Trigger on the Worker calling a tiny `select`, or a GitHub Actions schedule.
- [ ] **Backups:** a weekly GitHub Action running `supabase db dump`, storing the file as an artifact
      or in a private repo. The free plan has no backups.
- [ ] Error monitoring (Sentry free tier) once deployed.

---

## If we end up on Vercel instead of Cloudflare

Only these steps change:

- Step 0: keep `@vercel/react-router` and its preset, and skip `wrangler`.
- Step 1: env comes from `process.env`; rate limiting needs another store (e.g. a DB counter).
- Step 6: `sharp` works on Vercel's Node functions, so server-side resizing could stay. Browser-side
  resizing is still nice (smaller uploads), but mind Vercel's request body size limit.
- Hosting terms: Hobby is non-commercial, so a business site needs Pro (see `NOTES.md` §3).
