# Feature Flags & Gated Work

The Supabase features ([05](05-cloud-backend-supabase.md)) are off unless
their environment flags are set. A feature existing in code does not mean it
is on in a deployment; check the flag before describing current behaviour.
Each flag is read only when it equals the string `'true'`. `.env.example`
lists them all with their defaults.

| Flag | Reader | Turns on |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_AUTH_ENABLED` (+ `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) | `isAuthEnabled()` in `src/lib/supabase/authConfig.ts` | Email sign-in and the `/account` page. Off means no Supabase calls. |
| `NEXT_PUBLIC_SUPABASE_DM_WORKSPACE_ENABLED` | `isDmWorkspaceCloudEnabled()` in `src/lib/supabase/dmWorkspaceService.ts` | `DmCloudWorkspaceControls` on `/dm`. Also needs auth on. |
| `SUPABASE_HYBRID_GUEST_ENABLED` | `isHybridGuestServerEnabled()` in `src/lib/guestSessionSecurity.ts` | Guest session routes and guest access to campaign routes |
| `NEXT_PUBLIC_SUPABASE_HYBRID_GUEST_UI_ENABLED` | `isHybridGuestUiEnabled()` in the same file | `DmGuestInvitationControls` and `/guest` |
| `SUPABASE_CAMPAIGN_MEMBERSHIP_ENABLED` | `isCampaignMembershipServerEnabled()` in `src/lib/campaignMembershipSecurity.ts` | Membership routes |
| `NEXT_PUBLIC_SUPABASE_CAMPAIGN_MEMBERSHIP_UI_ENABLED` | `isCampaignMembershipUiEnabled()` in the same file | `DmCampaignMembershipControls` and `/membership` |
| `BATTLEMAP_FOG_PROTOCOL_REQUIRED` | `src/app/api/campaign/[code]/battlemap-token/route.ts` | Rejects battle map clients that do not declare fog protocol 1 |

The guest and membership controls render inside `DmCloudWorkspaceControls`,
so on `/dm` they also need the DM workspace flag.

## For agents

- Don't call a gated feature live in a PR description or user-facing text
  without checking its flag's default.
- Don't remove a flag as dead code without the owner's say: the Supabase
  features are kept off on purpose.
- Add a new gate the same way: a small `is…Enabled()` function next to the
  feature that reads one `process.env` value, and a line in `.env.example`.
