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

## 2. Playwright — end-to-end

`npm run test:e2e` runs `playwright.config.ts`: every spec in `e2e/` except
the ones listed in its `testIgnore`, against a dev server it starts on port
3000 with auth off. It needs no Redis, relay or Supabase, and CI runs it in
the "Chromium integration tests" job.

**Core smoke — run it first after a refactor.**
`npx playwright test e2e/core-smoke.spec.ts` (about 20 seconds on a warm dev
server) walks the core flows through the visible UI under the default config,
with no Redis, relay or Supabase. The player test creates a wizard, raises
Intelligence and checks the modifier and spell save DC, takes damage and
heals, spends a level 1 slot, long rests, adds a weapon, then reloads and
checks the name, score and weapon are still there. The DM test creates an
encounter, adds a goblin from the bestiary and a one-off combatant, starts
combat and checks the turn moves. Each numbered stage is a `test.step`, so
the report names the stage that broke.

Specs that need other services have their own config in `config/playwright/`
and their own npm script:

| Script | Config | Specs | Needs | Runs in |
|---|---|---|---|---|
| `test:fog:e2e` | `fog.config.ts` | `fog-of-war`, `fog-preset-library` ([07](07-battlemap-fog-fieldnotes.md)), desktop and iPad projects | nothing extra | manual only |
| `test:loot:e2e` | `loot.config.ts` | `marker-loot-locked-claim` | Redis (`docker-compose up -d`); the config starts the relay | manual only |
| `test:shop:e2e` | `shop.config.ts` | `shop-purchase-reconciliation` | same as loot | manual only |
| `test:sheet-drawer:e2e` | `sheet-drawer.config.ts` | `map-sheet-drawer`, `dm-creature-drawer` | same as loot | nightly |
| `test:auth:e2e` | `auth.config.ts` | `e2e/auth/` | local Supabase (`npm run db:start`) | CI, "Local OTP and Chromium auth tests" |
| `test:reconnect:nightly` | default, then `reconnect.nightly.config.ts` | the four cross-tab specs repeated 3x, then `e2e-nightly/reconnect-stress.nightly.spec.ts` | nothing extra | nightly |

The cross-tab specs and the reconnect stress run cover the single-writer
protocol described in [03](03-persistence-and-local-storage.md).

## 3. Node's built-in test runner — backend integration tests

`node --test`, run against a real local Supabase stack (`npm run db:start`
first; `db:reset` and these suites change its data):

| Script | Covers | Runs in |
|---|---|---|
| `test:db:integration` | DM workspace RPCs, hybrid guest redemption and rotation | CI, "Local Supabase database suite" |
| `test:membership:integration` | Membership acceptance, readiness, cutover, removal and rollback | CI, same job |
| `test:membership:http` | Membership routes: session cookie and CSRF | CI, same job |
| `test:db:replay` | Deterministic reset and migration replay | CI, same job |
| `test:auth:integration` | Local OTP lifecycle through Mailpit | CI, auth job |
| `test:guest:http` | Guest session routes | nightly |
| `test:db:backup-restore` | Database dump and restore drill | nightly |

Two more run against Redis instead of Supabase, nightly: `test:loot:redis`
(`scripts/marker-loot-redis.integration.test.mjs`) and `test:shop:redis`
(`scripts/shop-redis.integration.test.mjs`).

`npm run test:ci-tools` runs the unit tests of the CI scripts themselves
(ratchets, knip gate, design checks) in the "Quality checks" job.

## Quality gates (not tests, but adjacent)

`npm run lint:ci` / `format:ci` run `scripts/quality-ratchet.mjs`. `lint:ci`
allows no errors and no warnings, with old violations frozen per file (below);
`format:ci` fails on any file Prettier would change (`npx prettier --check .`
lists them, `npx prettier --write <file>` fixes one). `npm run db:types:check`
verifies generated Supabase types match the schema
(`scripts/verify-supabase-types.mjs`).

### Unused code gate (knip)

[knip](https://knip.dev) finds unused files, dependencies and exports. Its
config is `knip.jsonc`; most entry points come from knip's plugins (Next.js,
Vitest, Storybook, Playwright, Supabase, GitHub Actions, the package.json
scripts), and `relay/` is configured as a second workspace.

- `npm run knip` prints the full report for people: unused files,
  dependencies, devDependencies, unlisted dependencies (imported but not in
  package.json), unlisted binaries, unresolved imports, unused exports and
  types, and duplicate exports. It exits non-zero while any of these exist,
  and today unused exports and types do.
- `npm run knip:ci` (CI, `quality` job) runs `scripts/knip-gate.mjs`. It fails
  on any dependency issue (unused, unlisted, unlisted binary, unresolved
  import) and on any unused file that is not in `scripts/knip-baseline.json`.
  It also fails when a baseline entry is no longer unused or no longer exists,
  so the list only shrinks. It does not check unused exports or types.

When you import a file from the baseline or delete it, remove its line from
`scripts/knip-baseline.json` (or run `npm run knip:baseline`, which rewrites
the file from the current report, and check its diff adds nothing).

A false positive means knip cannot see how something is used: a file run by a
tool knip has no plugin for, or a package loaded by name. Teach `knip.jsonc`
about it (an `entry` pattern, a plugin `config`, or `ignoreDependencies`) with
a comment saying why. Don't add a real finding to an ignore list or the
baseline to get a PR green. `relay/` is not installed in the `quality` job, so
knip cannot map relay binaries to packages there; `tsx` is ignored for that
reason. `zod` is ignored on purpose: it is unused today and kept for a
planned phase.

### Lint errors with bulk suppressions

`eslint.config.mjs` makes these rules errors: `max-lines` 400,
`max-lines-per-function` 120 (200 in `.tsx`), `complexity` 15, `max-depth` 4,
`max-params` 4 (blank lines and comments not counted), `no-console` (only
`console.warn` and `console.error` allowed) and
`@typescript-eslint/no-unused-vars` (unused imports are removed by `--fix`).
Tests allow 1000 lines and have no
per-function limit; stories allow 600 lines; `scripts/` allows 600 lines, 200
per function and any console call; tool config files have no per-function
limit; `*.generated.*` files skip the size and complexity rules.

No rule is a warning. Every rule that `eslint-config-next` and
`eslint-plugin-storybook` set to "warn" (`react-hooks/exhaustive-deps`,
`@next/next/no-img-element`, `jsx-a11y/alt-text`, the other `@next/next/*`,
`jsx-a11y/aria-*` and `storybook/*` warnings, and a few more; the list is
`RAISED_SHARED_CONFIG_RULES` and `RAISED_STORYBOOK_RULES` in
`eslint.config.mjs`) is raised to "error". When a dependency upgrade brings
in a new warning-level rule, add it to that list and freeze its existing hits
with `npx eslint . --suppress-rule <rule>` (not `--suppress-all`). The only warning ESLint can
still print is an unused `eslint-disable` comment, and `--fix` removes it.

Violations that existed when the rules were added are frozen in
`eslint-suppressions.json`: a count per file per rule. A file passes while its
count for a rule is at or under the frozen count. If it rises, every
violation of that rule in the file is reported, old ones included. ESLint
counts violations, not their size: one more parameter on a function that
already has too many, or more lines in a function already over the limit,
does not raise the count and is not caught.

`lint:ci` runs the ESLint CLI (the Node API ignores suppressions), fails on
any error or warning, and fails when a frozen count is higher than the file
still needs. After fixing violations, run `npm run lint:prune` and commit
`eslint-suppressions.json`. Never raise a count by hand or with
`--suppress-all` to get a PR green; a count that goes up in a PR diff needs a
reason. On a merge conflict in the file, keep the higher count, then run
`npm run lint:prune`.

Suppressions are keyed by path, so a moved or renamed file loses them: run
`npx eslint --suppress-all <new path>` and `npm run lint:prune` in the same
PR. Reviewers should watch for counts that go up in
`eslint-suppressions.json`.

**On commit**, lint-staged runs `eslint --fix --prune-suppressions
--max-warnings 0` and then `prettier --write` on the staged `.js`, `.jsx`,
`.ts` and `.tsx` files. The commit is refused when a staged file has an error
above its frozen count or any warning left after `--fix`. `--fix` also
applies to frozen violations, so it removes unused imports in every touched
file. Prune lowers that file's counts in `eslint-suppressions.json`, and the
hook stages that file. The hook does not lint `.mjs` or `.cjs` files; CI
does. `npm run lint:fix` (and `npm run format`) does the same to every file
at once, so don't run it on a shared branch.

#### Import boundaries

`eslint.config.mjs` stops these imports between `src/` layers:

1. `src/utils/` and `src/types/` may not import from `src/store/`,
   `src/components/` or `src/hooks/` (`import/no-restricted-paths`).
2. `src/lib/` may not import from `src/components/`
   (`import/no-restricted-paths`).
3. Design-system primitives may not import from `src/store/`
   (`import/no-restricted-paths`). Primitives are `src/components/ui/`
   `feedback`, `forms`, `foundations`, `icons`, `layout`, `primitives`,
   `utils` and the files directly in `ui/`. The other `ui/` folders are domain
   components and may read stores.

The rules skip tests (`*.test.*`, `*.spec.*`, `__tests__/`, `src/test/`) and
stories. The rule resolves each import to a file through the
TypeScript resolver, so `@/` and relative paths, `import type`,
`export … from`, dynamic `import()` and `require()` are all caught. An import
that does not resolve (a typo, a missing file) is not checked; TypeScript
reports it instead.

When you hit one, follow the rule's message: move the shared type or helper
down into `src/types`, `src/utils` or `src/lib`, or pass the value in from the
caller (for a primitive, read the store in the domain component that renders
it). The violations that existed when the rules were added are frozen in
`eslint-suppressions.json` like every other rule above; that list is the
refactor backlog, and fixing one means running `npm run lint:prune`.

**Not enforced yet (owner decision):**
- `@typescript-eslint/consistent-type-imports`: 408 violations in 276 files
  when this was written. Its autofix would rewrite import lines in nearly
  every touched file. The choice is between fixing files gradually as they
  are touched or in one codemod PR.
- Import order: AGENTS.md does not say where `@/lib`, `@/store`, `@/test`,
  `@/contexts`, relative imports and node built-ins go.

### Type-aware lint

`npm run lint:types` runs four rules that need the TypeScript program, all
errors:

- `@typescript-eslint/no-floating-promises` (`ignoreVoid: true`,
  `ignoreIIFE: false`): a promise that is neither awaited, returned, nor given
  a `.catch` or rejection handler. An async IIFE counts too.
- `@typescript-eslint/no-misused-promises` (`checksVoidReturn.attributes:
  false`): an async function passed where a `void` callback is expected
  (`setTimeout`, `setInterval`, subscriptions, object properties) or a promise
  used as a condition. Async JSX handlers (`onClick={async () => ...}`) are
  not reported.
- `@typescript-eslint/await-thenable`: `await` on a value that is not a
  promise.
- `@typescript-eslint/switch-exhaustiveness-check`
  (`considerDefaultExhaustiveForUnions: false`): a `switch` over a union
  must name every member; a `default` case does not count.

It lints the TypeScript files in the root `tsconfig.json` (`src/`, `e2e*/`,
`config/`, the `.ts` files in `scripts/`, root config files). Plain JS, `relay/` (its own package and CI
job), `.storybook/`, `*.d.ts` and `*.generated.*` are skipped.

The rules live in `eslint.types.config.mjs`, which reuses `eslint.config.mjs`
with every other rule off. Building the program makes this run about twice
as slow as `npm run lint`, so it is not part of `npm run lint`, `lint:ci` or
the commit hook; CI runs it in its own job ("Type-aware lint").

Existing violations are frozen in `eslint-suppressions.types.json`, a
separate file because a run reports every entry for a rule it does not run
as unused. `lint:types` has the same semantics as `lint:ci`: it fails on a
new violation and on a frozen count the file no longer needs, and allows no
warnings. The commit hook does not prune this file. When CI says an entry is
no longer needed, run `npm run lint:types:prune` and commit
`eslint-suppressions.types.json`.

When the rule flags a floating promise:

1. Prefer `await` inside a `try`/`catch`, and handle the failure where a
   user or a retry can see it: set an error state, keep the data pending for
   the next attempt, or rethrow. Check `res.ok` too: `fetch` resolves on a
   4xx or 5xx response.
2. For intentional fire-and-forget (a poll, a best-effort refresh), make
   sure the function handles its own failure, then write `void doThing()`.
   `void` says "nothing to wait for here"; it does not catch anything.

## Seeded local setup

`npm run dev:seeded` starts a local RollKeeper with a rich, fixed dataset to
test against, and keeps it between runs:

- its own Redis (`docker-compose.seed.yml`, compose project
  `rollkeeper-seed`, named volume `rollkeeper-seed_seed-redis-data`):
  serverless-redis-http on `127.0.0.1:8089` (token `seed_dev_token`), raw
  Redis on `127.0.0.1:6389` for the relay. The normal stack (6379/8079) is
  untouched;
- the battle-map relay (`relay/`) on port 8788;
- `next dev` on port 3100 with `ROLLKEEPER_DEV_SEED=1`.

All settings go to the children as process environment variables, which
Next.js reads before `.env.local`, so `.env.local` (including real Redis or
S3 values) is never used for Redis, the relay or the Supabase flags (all
off). Next.js allows one `next dev` per checkout, so stop any other dev
server in the same directory first.

Open `http://seed.localhost:3100/dev/seed` and press **Load seed data**. The
page resets the `SEEDCAMP` campaign in Redis, replaces this origin's
RollKeeper localStorage (theme and UI preferences stay) and links to the DM
campaign, the battle map and the player sheets. Use a `*.localhost` origin of
its own so your normal `localhost` data is not touched.

| Option | Effect |
|---|---|
| `--reset` | Delete the seed Redis volume first |
| `--down` | Stop the seed Redis containers on exit (the volume stays) |
| `--port <n>`, `--relay-port <n>` | Other ports |
| `--no-docker` | Use `UPSTASH_REDIS_REST_URL`/`_TOKEN` (and `REDIS_URL` for the relay) from the environment |
| `--no-relay` | Skip the relay |

What the seed holds (`src/dev/seed/`, version `SEED_VERSION`):

- Campaign `SEEDCAMP` "The Saltreed Marches", DM id `dm-seed-local` (the
  same id in the dm store and the Redis record, so sync routes accept it),
  custom counter, stackable inspiration and three campaign custom conditions.
- Party of four, all joined and synced: Sereth Vael (Wizard 5 / Cleric 1,
  spent slots, concentrating on Hold Person), Brakka Stonejaw (Fighter 6:
  weapons, armor, attuned items, currency, Poisoned), Wren Ashgrove
  (Warlock 5: pact slots, Hex, an innate spell), Pip Tallow (Rogue 2,
  stacked inspiration).
- NPC library: a slot caster with class levels and spells, a martial NPC with
  resources and a once-per-rest ability, a shopkeeper (shop closed) and a
  custom monster.
- An active encounter (round 2, Sereth's turn) linked to the battle map:
  the party, two library NPCs and bestiary creatures built by
  `monsterToEncounterEntity` (MM Mage with slots, MM Drow with innate
  spells, XMM Ogre, the caster-dependent Bestial Spirit at the 1 HP floor) and
  the custom monster, with conditions and spent slots. A planned encounter
  and its open combat log archive.
- Battle map "Saltreed Bridge": grid, a token for every combatant, a
  standalone token, trap (DM-only), loot and door markers, a note. A
  location map with markers and a portal, a Harptos calendar with events,
  and two library magic items.

The players and the DM run in one browser profile here. What only the DM's
open session publishes (shared initiative, the shared battle map pointer,
battle-map metadata) appears once the DM opens the campaign and the map.

`src/dev/seed/__tests__/` checks the seed is deterministic, hydrates every
store without loss, loads in a Field Notes viewport and points its tokens at
real combatants; `src/app/api/dev/seed/__tests__/` checks the route and page
are 404 without the flag and in production.

Agents: use the seeded setup when a change needs realistic DM or player data.
It is not the manual browser gate; it can be that gate's data source, under
the gate's own isolation rules.

## Manual browser acceptance (Claude-specific)

For PRs touching browser-visible UI, navigation, auth, local persistence,
IndexedDB, offline behavior, downloads, network failures, or cloud-sync
controls: run `/rollkeeper-manual-browser` after automated checks pass. See
[14-agent-guidance.md](14-agent-guidance.md) — do not substitute this with
Storybook/Vitest/Playwright/curl/headless Chromium.
