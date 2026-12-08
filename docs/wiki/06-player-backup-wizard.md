# Player Backup Wizard

A player-facing feature for backing up a character to the cloud (Supabase) and
restoring it later — with conflict resolution when the local and cloud copies
have diverged. This is distinct from:

- the automatic background character sync in
  [05](05-cloud-backend-supabase.md) (`automaticCharacterSync*` — a separate
  always-on engine), and
- the Redis live-session sync in [04](04-campaign-sync-redis.md) (ephemeral,
  session-only).

## Where it lives

`src/lib/playerBackup/`: `playerBackupCoordinator.ts` (entry point),
`playerBackupDashboard.ts`, `playerBackupEligibility.ts`,
`playerBackupFlags.ts` (feature-flag gate — check this before assuming the
wizard is enabled), `playerBackupManagement.ts`,
`playerBackupOngoingExecution.ts` / `playerBackupOnlineExecution.ts`,
`playerBackupRecoveryPolicy.ts`, `playerBackupRunFence.ts` /
`playerBackupRunRepository.ts`, `playerBackupSafety.ts`,
`playerBackupStatus.ts`, `playerBackupConflictCoordinator.ts` /
`playerBackupConflictResolution.ts`, `playerBackupActiveSelection.ts`,
`playerBackupCloudPreview.ts`, `playerBackupCopy.ts` (user-facing copy strings
— check here before hand-writing new UI text for this feature).

## UI surface

None. The wizard components and the `/player/backup` route have been
removed; only the logic in `src/lib/playerBackup/` is left.

## Flow, at a high level

1. **Eligibility** check (`playerBackupEligibility.ts`) — not every
   character/account state is backup-eligible.
2. **Backup** (online or "ongoing" background execution) writes the character
   snapshot to Supabase via the `characterCloud*` codec/gateway
   ([05](05-cloud-backend-supabase.md)).
3. **Restore** re-hydrates from the cloud copy, going through
   `playerBackupRecoveryPolicy.ts`.
4. **Conflict resolution**: if local and cloud have diverged since the last
   backup, `playerBackupConflictCoordinator`/`ConflictResolution` surfaces a
   choice to the user rather than silently picking a side.

## e2e coverage

The player-backup Playwright suite was removed with the UI. `npm run
test:db:backup-restore` (Node integration test against a real local Supabase
instance) still runs.

## Known-issue notes (unmerged, as of 2026-09)

At the time this wiki was written, several untracked investigation docs exist
at the repo root/`docs/` describing specific bugs under active investigation
(fresh-browser recovery, post-restore false-conflict, rollback stale-status).
These are the maintainer's in-progress working notes, not committed project
documentation — don't treat them as a canonical bug list; check `git log` and
open PRs/issues for current status instead.
