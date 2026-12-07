# Testing

There are **three separate test runners** in this repo, plus a large family of
purpose-specific Playwright e2e suites. `package.json`'s `"test"` script name
history is confusing — read this before assuming what `npm run test` actually
does.

## 1. Vitest — component/unit tests

`vitest.config.ts` defines two **projects**:

- **`unit`** — jsdom, `src/**/*.test.{ts,tsx}`, setup at `src/test/setup.ts`.
  Node is launched with `--no-experimental-webstorage` to stop Node's native
  global `localStorage` from shadowing jsdom's implementation.
  → `npm run test` = `vitest run --project unit`. **This is plain jsdom, no
  real browser.**
- **`storybook`** — real Chromium via `@vitest/browser-playwright`, driven by
  `.storybook/` config and `.storybook/vitest.setup.ts` (Storybook Component
  Tests).
  → `npm run test:visual` = `vitest run --project storybook`.

`npm run test:all` runs both. `npm run test:watch` watches the `unit` project
only. **Correction to a common assumption:** `npm run test` alone does *not*
touch Storybook or a real browser — only `test:visual` does.

CI runs the `unit` project in four parallel jobs, "Unit tests (1/4)" to
"(4/4)", each with Vitest's `--shard`. Shards split by test file, so a shard
failure reproduces locally with the same flag: `npm run test -- --shard=2/4`.

A new push to a pull request cancels that PR's in-flight CI run; runs on
`master` are never cancelled. Jobs that need Chromium restore it from the
Actions cache (keyed on the Playwright version) via
`.github/actions/install-playwright-chromium`.

The per-slice coverage contracts for the cloud migration work were removed;
their tests still run in the `unit` project.

## 2. Playwright — end-to-end

`npm run test:e2e` is the general suite. Purpose-specific configs, each with
its own npm script:

**Core smoke — run it first after a refactor.**
`npx playwright test e2e/core-smoke.spec.ts` (about 20 seconds on a warm dev
server) walks the core flows through the visible UI under the default config,
with no Redis, relay or Supabase. The player test creates a wizard, raises
Intelligence and checks the modifier and spell save DC, takes damage and
heals, spends a level 1 slot, long rests, adds a weapon, then reloads and
checks the name, score and weapon are still there. The DM test creates an
encounter, adds a goblin from the bestiary and a one-off combatant, starts
combat and checks the turn moves. Each numbered stage is a `test.step`, so
the report names the stage that broke. It runs in CI with the rest of
`test:e2e`.


| Script | Covers |
|---|---|
| `test:fog:e2e` | Fog of war ([07](07-battlemap-fog-fieldnotes.md)) |
| `test:indexeddb:e2e` | IndexedDB migration + player-backup recovery together ([03](03-persistence-and-storage-migration.md), [06](06-player-backup-wizard.md)) |
| `test:automatic-sync:e2e` | Automatic character cloud sync |
| `test:auth:e2e` | Auth + auth wizard flows |
| `test:reconnect:nightly` | Cross-tab/single-writer sync repeated 3x, plus a dedicated reconnect drill — nightly, not part of normal CI |
| `test:checkpoint-matrix:nightly` | Storage checkpoint matrix — nightly |
| `test:sheet-drawer:e2e` | Player battle-map character-sheet drawer ([relay](07-battlemap-fog-fieldnotes.md)-backed) and the DM battle-map creature drawer — nightly only, not part of normal CI |
| `test:rollback:drill` | `scripts/run-rollback-drill.mjs` — storage rollback verification |

Nightly/drill suites are **not** expected to run on every PR — they exist for
scheduled verification of the storage-migration and sync subsystems
specifically. If you're changing code in [03](03-persistence-and-storage-migration.md)
or [05](05-cloud-backend-supabase.md), consider running the relevant one
manually rather than relying on default CI.

## 3. Node's built-in test runner — backend integration tests

`node --test scripts/*.integration.test.mjs`, run against a real local
Supabase instance. Covers: DB integration, guest-session HTTP, membership
(integration + HTTP), campaign-settings (integration + HTTP + Redis),
calendar (integration + Redis), magic-item, npc, encounter,
combat-log-archive, auth, backup-restore drill, and a Supabase reset/replay
check. Scripts: `test:db:integration`, `test:guest:http`,
`test:membership:integration`/`:http`, `test:campaign-settings:integration`/
`:http`/`:redis`, `test:calendar:integration`/`:redis`,
`test:magic-item:integration`, `test:npc:integration`,
`test:encounter:integration`, `test:combat-log-archive:integration`,
`test:auth:integration`, `test:db:backup-restore`, `test:db:replay`. Requires
`npm run db:start` first.

## Quality gates (not tests, but adjacent)

`npm run lint:ci` / `format:ci` run `scripts/quality-ratchet.mjs` — a
ratchet script, not a plain lint/format pass. `npm run db:types:check`
verifies generated Supabase types match the schema
(`scripts/verify-supabase-types.mjs`).

## Manual browser acceptance (Claude-specific)

For PRs touching browser-visible UI, navigation, auth, local persistence,
IndexedDB, offline behavior, downloads, network failures, or cloud-sync
controls: run `/rollkeeper-manual-browser` after automated checks pass. See
[14-agent-guidance.md](14-agent-guidance.md) — do not substitute this with
Storybook/Vitest/Playwright/curl/headless Chromium.
