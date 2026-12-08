# Cloud Backend (Supabase)

Supabase is the durable, cross-device backend — auth, campaign membership
and guest sessions. It is separate from the ephemeral Redis session sync
([04](04-campaign-sync-redis.md)) and from the player-facing backup/restore
wizard ([06](06-player-backup-wizard.md)), though the backup wizard also
writes to Supabase.

## Local development

```bash
npm run db:start   # supabase start (local stack)
npm run db:reset   # supabase db reset --local
npm run db:types    # regenerate src/types/database.generated.ts
```

## Schema evolution (read `supabase/migrations/` for ground truth)

18 migrations dated 2026-08-16 through 2026-08-26, evolving from a full schema
reset through: character table + RPC-only writes + hardened privileges →
manual backup table → DM workspace identity → hybrid guest sessions (private
RLS) → campaign membership cutover → a **generic `campaign_documents` table
pattern**, with per-entity-type documents then registered on top of it
(calendar, magic-item, npc, encounter, combat-log-archive) — plus one fix
migration for JSON-key collation. The generic documents table is the storage
substrate for the entire "durable DM family" system below, not a set of
separate per-entity tables.

## `src/lib/supabase/` — server-side gateways/services

`authService` / `authConfig`, `campaignMembershipGateway` /
`campaignMembershipGatewayServer`, `characterCloud` /
`characterCloudCodec` / `characterCloudGateway` / `characterCloudLinks` /
`characterCloudRecovery`, `dmWorkspaceGateway` / `dmWorkspaceService`,
`guestSessionGateway` / `guestSessionGatewayServer`, and the
`automaticCharacterSync*` family
(`Coordinator`/`Puller`/`Runtime`/`Service`/`Worker`/`Preferences`/
`Validation`) — the background engine that pulls/pushes character data to
Supabase automatically (distinct from the manual backup wizard in
[06](06-player-backup-wizard.md)).

## Durable DM families (removed)

The flag-gated `src/lib/durableDm/` layer that moved calendar, campaign
settings, combat log archive, encounter, magic item and NPC data to the
`campaign_documents` table was never switched on and has been removed. The
six DM stores persist to plain localStorage, and the legacy Redis pushes are
the only sync. What remains: the SQL schema, the per-family `*Family.ts`
codecs and `familyAuthorityNormalizer.ts` in `src/lib/durableDm/`, the DM
family authority/migration/repository/selection files in `src/lib/indexeddb/`
(reached only by their tests), and the flag-independent campaign settings
marker reader in `src/lib/campaignSettingsProjectionMarker.ts` that `/dm`
uses.

## Guest sessions & campaign membership

`src/lib/guestSessionService.ts`, `guestSessionCrypto.ts`,
`guestSessionSecurity.ts`, `guestPlayerProjection.ts`,
`guestRouteAuthorization.ts` handle the "join a campaign without a full
account" flow. `campaignMembershipAuthority.ts`,
`campaignMembershipService.ts`, `campaignMembershipSecurity.ts`,
`campaignMembershipToken.ts`, `campaignAuthorityRouter.ts` handle the
authenticated-DM/player membership model. Both are backed by the
`campaign/[code]/membership-*` and `campaign/[code]/guest-*` API routes — see
[08-api-routes.md](08-api-routes.md).

## Integration test coverage

Node's built-in test runner (not vitest) exercises this layer directly against
a local Supabase instance: `npm run test:db:integration`,
`test:guest:http`, `test:membership:integration` / `test:membership:http`,
`test:campaign-settings:integration` / `:http`,
`test:calendar:integration`, `test:magic-item:integration`,
`test:npc:integration`, `test:encounter:integration`,
`test:combat-log-archive:integration`, `test:auth:integration`,
`test:db:replay`. See [10-testing.md](10-testing.md).
