# Cloud Backend (Supabase)

Supabase provides email sign-in, DM cloud workspaces, hybrid guest sessions
and campaign membership. Each is off unless its flags are set
([13](13-feature-flags-and-gated-work.md)). It is separate from the Redis
live-session sync ([04](04-campaign-sync-redis.md)); character and campaign
data itself stays in the browser ([03](03-persistence-and-local-storage.md)).

## Local development

```bash
npm run db:start        # supabase start (local stack, Mailpit for OTP mail)
npm run db:reset        # supabase db reset --local (replays migrations + seed.sql)
npm run db:lint         # SQL lint
npm run db:test         # pgTAP tests in supabase/tests/
npm run db:types        # regenerate src/types/database.generated.ts
npm run db:types:check  # fail if the generated types are out of date
```

`db:reset` wipes the local database. The local config is
`supabase/config.toml`; the OTP email template is `supabase/templates/otp.html`.

## Schema

`supabase/migrations/` is the ground truth. It defines, among others, the
`campaigns` workspace table and its authority records, hybrid guest
invitations and sessions, campaign membership, a `characters` table with its
write RPCs, and a generic `campaign_documents` table with per-family
registrations (calendar, magic item, NPC, encounter, combat log archive,
campaign settings). The app does not call the `characters` or
`campaign_documents` RPCs; their pgTAP tests still run in `db:test`.

## Sign-in

Email one-time codes. `src/lib/supabase/authConfig.ts` reads the public config
(`isAuthEnabled()`), `authService.ts` requests and verifies the code
(`requestEmailOtp`, `verifyEmailOtp`), and `browser.ts` / `server.ts` create
the clients. `src/proxy.ts` refreshes the session cookie on each request.
The UI is in `src/components/auth/` and the `/account` page.

## DM cloud workspace

`DmCloudWorkspaceControls` on `/dm` lets a signed-in DM create a cloud
workspace, either new or from one of the local campaigns. It goes through
`src/lib/supabase/browserDmWorkspace.ts` → `dmWorkspaceService.ts` →
`dmWorkspaceGateway.ts` (`create_campaign_workspace` RPC), and records the
workspace locally in the `rollkeeper-local` IndexedDB database
(`src/lib/indexeddb/dmWorkspaceRepository.ts`). The guest invitation and
membership controls render inside it.

## Guest sessions

A player can join a campaign from an invitation link without an account.

- UI: `DmGuestInvitationControls` (DM side), `/guest`
  (`GuestRedemptionPage`).
- Routes: `/api/campaign/guest-invitations`, `/api/campaign/guest-sessions`,
  `/api/campaign/guest-session/{redeem,status,rotate}`.
- Server: `src/lib/supabase/guestSessionGateway.ts`, `guestSessionServer.ts`,
  and in `src/lib/`: `guestSessionService.ts`, `guestSessionCrypto.ts`,
  `guestSessionSecurity.ts` (flags, cookie options),
  `guestRouteAuthorization.ts`, `guestRouteResponses.ts`,
  `guestPlayerProjection.ts`.

## Campaign membership

Signed-in players join a DM's workspace by invitation.

- UI: `DmCampaignMembershipControls` (DM side), `/membership`
  (`MembershipInvitationPage`).
- Routes: `/api/campaign/membership-invitations` (and `/respond`),
  `/api/campaign/membership-links`, `/api/campaign/membership-readiness`.
- Server: `src/lib/supabase/campaignMembershipGateway.ts`,
  `campaignMembershipServer.ts`, and in `src/lib/`:
  `campaignMembershipService.ts`, `campaignMembershipAuthority.ts`,
  `campaignMembershipSecurity.ts`, `campaignMembershipToken.ts`,
  `campaignAuthorityRouter.ts`.

## Tests

Besides the unit tests next to each file, Node's test runner runs suites
against the local stack: `test:db:integration` (workspace and guest RPCs),
`test:membership:integration`, `test:membership:http`, `test:guest:http`,
`test:auth:integration`, `test:db:replay` and `test:db:backup-restore`. The
Chromium auth suite is `test:auth:e2e`. See [10](10-testing.md).
