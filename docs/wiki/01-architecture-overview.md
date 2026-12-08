# Architecture Overview

## Stack

- **Next.js App Router** — a newer major version than most training data covers.
  Before writing App Router code, read the docs bundled in
  `node_modules/next/dist/docs/` (resolved relative to the repo, since in some
  setups `next` isn't visible from the root) — conventions, file structure, and
  APIs may differ from what you remember. See `CLAUDE.md`'s "This is NOT the
  Next.js you know" section.
- **React 19**, **TypeScript 5**, **Tailwind 4**.
- **Zustand 5** for all client state (see [02](02-state-management.md)).
- **Upstash Redis** (`@upstash/redis`) for ephemeral live-session sync (see
  [04](04-campaign-sync-redis.md)).
- **Supabase** (`@supabase/supabase-js`, `@supabase/ssr`) for sign-in, DM
  cloud workspaces, guest sessions and campaign membership (see
  [05](05-cloud-backend-supabase.md)).
- **`@fieldnotes/core` / `@fieldnotes/react` / `@fieldnotes/sync`** — the
  battle-map canvas SDK. Authored by this project's maintainer, not a
  third-party dependency to treat as a black box — see
  [07](07-battlemap-fog-fieldnotes.md).
- **`pollyroll`** — 3D dice (`pollyroll` core, `pollyroll/render` tray). **`@tiptap/*`** — rich
  text editor (background/notes). **`tldraw`** and **`reactflow`** — canvas
  primitives used in the VTT/map surfaces.

## Path alias

`@/*` maps to `src/*`. Use it for all internal imports.

## Top-level `src/` layout

| Dir | Purpose |
|---|---|
| `app/` | Pages and API routes (App Router) |
| `components/` | `shared/` (domain components) and `ui/` (design system) — see [09](09-design-system-ui.md) |
| `store/` | Zustand stores — see [02](02-state-management.md) |
| `hooks/` | Custom hooks: data-fetching (`use*Data`) and live-sync (`use*Sync`) |
| `lib/` | Non-React logic: sync engines, cross-tab sync, device backup, Supabase gateways, fog of war, guest sessions, battle-map auth |
| `utils/` | Pure helpers: D&D math, data loaders, JSON→type conversion |
| `types/` | TypeScript interfaces; `character.ts` is the central type file |
| `contexts/` | React context providers |
| `test/` | Shared test setup (`setup.ts` for the vitest `unit` project) |
| `examples/`, `docs/` | Scratch/reference code not part of the shipped app — check before assuming something here is live |

Lint enforces the direction between these layers (utils and types below
stores, components and hooks; lib below components; design-system primitives
without stores). See
[Import boundaries](10-testing.md#import-boundaries).

## `src/app/` structure

- `player/` — character list (`/player`), new character (`/player/characters/new`),
  character sheet (`/player/characters/[characterId]`)
- `dm/` — campaign dashboard (`/dm`), campaign detail (`/dm/campaign/[code]`)
- `bestiary/`, `spellbook/`, `classes/` — read-only reference compendiums
- `api/` — see [08-api-routes.md](08-api-routes.md)

## Where the complexity actually lives

Reading only the page/component tree under-represents this codebase. The
biggest, least-obvious subsystems are all under `src/lib/`:

- Cross-tab single-writer sync (`characterWriterLock`, `characterIntentBus`,
  `crossTab*Sync`) and device backup (`deviceRecovery`) directly under
  `lib/` ([03](03-persistence-and-local-storage.md))
- `lib/supabase/` — Supabase clients, gateways and services
  ([05](05-cloud-backend-supabase.md))
- `lib/indexeddb/` — the `rollkeeper-local` database and the DM workspace
  repository ([03](03-persistence-and-local-storage.md))
- Fog of war / battle-map sync/auth files directly under `lib/`
  ([07](07-battlemap-fog-fieldnotes.md))

`characterStore.ts` alone is ~5,800 lines: game mechanics plus per-character
persistence and cross-tab sync. Don't expect a single, small "the character
store" — read [02](02-state-management.md) and
[03](03-persistence-and-local-storage.md) before making changes there.

## Environment variables

| Variable | Purpose |
|---|---|
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Redis HTTP proxy (local: `http://localhost:8079` / `local_dev_token` via `docker-compose up -d`) |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_S3_REGION` / `AWS_S3_BUCKET_NAME` | S3 image uploads (optional) |
| Supabase env vars | See `.env.example`; local dev uses the Supabase CLI (`npm run db:start`) |

Copy `.env.example` to `.env.local`.

## Security headers

`next.config.ts` `headers()` adds the list from `src/lib/securityHeaders.ts`
to every response (pages, API routes, `public/` files, the `/` launcher):
`X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`,
`Strict-Transport-Security` (no `preload`), a `Permissions-Policy` that turns
off unused features (camera, microphone, geolocation, payment, USB, …), and a
**report-only** `Content-Security-Policy-Report-Only`. The CSP blocks nothing;
violations only show in the browser console, and there is no reporting
endpoint. For a key a route handler also sets, the `next.config.ts` value
wins. That is why `Referrer-Policy` is not set globally: several API routes
send `no-referrer`, and the browser default is already
`strict-origin-when-cross-origin`. Don't add a global key that a route sets
to a different value. The asset proxy's own enforced
`Content-Security-Policy` is a different key and still arrives.

Hosts that depend on config come from the same env vars the app reads
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_BATTLEMAP_RELAY_URL`,
`AWS_S3_BUCKET_NAME` + `AWS_S3_REGION`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`) and
are left out when unset. `next build` writes the headers into
`.next/routes-manifest.json`, so they use the env vars present at build time;
a changed env var needs a rebuild (on Vercel, a redeploy).

To load something from a new external host, add it to the right directive in
`buildContentSecurityPolicy()` (fixed hosts as a constant, env-based ones as
an option read in `securityHeaderOptionsFromEnv()`), add a case to
`src/lib/securityHeaders.test.ts`, and check the console on the page that
uses it for `Content-Security-Policy-Report-Only` warnings.
