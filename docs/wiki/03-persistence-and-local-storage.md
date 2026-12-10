# Persistence & Local Storage

All player and DM data lives in the browser. Every persisted Zustand store
writes to `localStorage`; nothing is stored on a server unless a separate,
flag-gated cloud feature ([05](05-cloud-backend-supabase.md)) or the live
session sync ([04](04-campaign-sync-redis.md)) sends it there.

## Store storage

Every persisted store uses `persist` with
`createJSONStorage(() => createSafeStorage())` from `src/lib/safeStorage.ts`.
`createSafeStorage` is a `localStorage` wrapper that, when a write fails
because the quota is full, dispatches `STORAGE_QUOTA_EVENT` instead of
throwing; `src/hooks/useStorageQuotaListener.ts` turns that into a warning.
The storage keys are listed in [02](02-state-management.md).

`characterStore` is the exception. It persists through
`createPerCharacterStorage()` (`src/lib/characterCanonicalStorage.ts`), which
writes one envelope per character under `rollkeeper-character:<id>`. An
envelope holds the character, the per-tab intent watermarks and the
`appliedTransferIds` ledger. A write only happens when the character id has
been armed by an explicit load (`armCanonicalPersistence`) and this tab holds
the writer lock for it. `readCharacterEnvelope` reads the envelope and falls
back to the old single-slot `rollkeeper-character` key when that key holds
the same character; the old key is never written. A per-character key whose
character has another id is treated as absent.

`startCharacterEnvelopeLifecycle` (`src/store/characterEnvelopeLifecycle.ts`,
started by `PersistedStores`) keeps envelopes in step with the roster. After
the roster hydrates, and whenever it gains an entry, `ensureCharacterEnvelopes`
(`src/lib/characterEnvelopeBackfill.ts`) writes a missing envelope from the
stored character, under that character's writer lock and only if no tab holds
it; it never overwrites a key and stops for the page's life at the first
failed write, without the quota warning. When a character is deleted (here or
by an adopted tombstone) its id is refused by the write adapter and its
envelope is removed once the saved roster records the deletion
(`src/lib/characterEnvelopeRemoval.ts`). Envelopes without an active
tombstone are never removed.

## Blocked storage

When the browser refuses `localStorage` (an opaque-origin sandboxed iframe,
site data blocked in settings), `storageFallbackScript`
(`src/lib/browserStorage.ts`) runs before hydration from `src/app/layout.tsx`,
swaps in an in-memory store and sets `<html data-storage-blocked>`.
`StorageBlockedBanner` then tells the user nothing is being saved.
`isStorageInMemoryOnly()` reports the mode to code that needs it.

## Cross-tab sync

Several tabs can have the same character or campaign open. A single-writer
protocol keeps them consistent:

- `src/lib/characterWriterLock.ts` — one tab per character holds a Web Locks
  writer lock (`navigator.locks`); without Web Locks every tab acts as the
  writer.
- `src/lib/characterIntentBus.ts` — followers send their changes as intents
  to the writer, which applies them and persists the result.
- `src/lib/characterRevision.ts`, `src/lib/characterFreshness.ts` — revision
  stamps and the "strictly fresher" check used when a tab adopts state from
  another tab.
- `src/store/characterActionClassification.ts` — classifies each
  `characterStore` action. A new action that changes character state needs an
  entry here; a plain `set()` is not enough.
- `src/lib/crossTabCharacterSync.ts`, `crossTabRosterSync.ts`,
  `crossTabEncounterSync.ts`, `crossTabNpcSync.ts` — `storage`-event adoption
  for the character, the roster (`playerStore`), encounters and NPCs.

`e2e/single-writer-sync.spec.ts`, `cross-tab-character.spec.ts`,
`cross-tab-encounter.spec.ts` and `roster-clobber.spec.ts` cover this; the
nightly `test:reconnect:nightly` repeats them and adds a leader-failover
stress run ([10](10-testing.md)).

## Device backup and restore

The player page (`src/app/player/page.tsx`) shows two controls from
`src/components/ui/feedback/`:

- `DataSafetyBanner` — a dismissible reminder that data lives only in this
  browser, with an export action.
- `DeviceRecoveryControls` — downloads a device backup (a JSON file of the
  known `rollkeeper-*` localStorage entries) and restores from one. The logic
  is in `src/lib/deviceRecovery.ts`: `captureDeviceBackup`,
  `initiateDeviceBackupDownload`, `stageRecoveryBundle`,
  `restoreRecoveryEntries`, `activateRecoveryGeneration`.
  `src/lib/deviceRecoveryRestorePolicy.ts` decides per key whether a restore
  may write. Staged imports and download receipts are kept in the
  `rollkeeper-recovery` IndexedDB database
  (`src/lib/browserRecoveryRepository.ts`).

`e2e/device-recovery.spec.ts` covers staging an import and restoring from it.

## IndexedDB

Two IndexedDB databases exist:

| Database | Opened by | Holds |
|---|---|---|
| `rollkeeper-recovery` | `browserRecoveryRepository.ts` | Staged device-backup imports and download receipts |
| `rollkeeper-local` | `src/lib/supabase/browserDmWorkspace.ts` | DM cloud workspace records (`src/lib/indexeddb/dmWorkspaceRepository.ts`, `documents` and `outbox` stores) |

`rollkeeper-local` is only opened when the DM cloud workspace controls are
enabled ([05](05-cloud-backend-supabase.md)). `src/lib/indexeddb/localDatabase.ts`
defines its schema. `e2e/local-storage-only.spec.ts` checks that opening
`/player` leaves the roster and DM entries in `localStorage` byte-identical
and does not create `rollkeeper-local`.
