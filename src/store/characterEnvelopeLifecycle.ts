import { isStorageInMemoryOnly } from '@/lib/browserStorage';
import { setRetiredCharacterIds } from '@/lib/characterCanonicalStorage';
import {
  clearEnvelopeHeadroomProbe,
  ensureCharacterEnvelopes,
  type ExclusiveCharacterRunner,
} from '@/lib/characterEnvelopeBackfill';
import {
  deletedCharacterIds,
  removeDeletedCharacterEnvelopes,
} from '@/lib/characterEnvelopeRemoval';
import { usePlayerStore } from '@/store/playerStore';

export interface CharacterEnvelopeLifecycleOptions {
  /** Test seam; defaults to the character writer lock. */
  runExclusive?: ExclusiveCharacterRunner;
}

/** Set when a backfill write failed (quota): no further pass in this page
 * life. The roster blobs are still there; nothing is lost. */
let backfillHalted = false;

type RosterState = ReturnType<typeof usePlayerStore.getState>;

function idsOf(state: RosterState): string[] {
  return state.characters.map(entry => entry.id);
}

/**
 * Keeps per-character envelopes in step with the roster, for this tab:
 *
 * - After the roster hydrates, and whenever it gains an entry (create,
 *   import, duplicate, legacy migration, cross-tab adoption), seeds a
 *   missing envelope for every roster character (`ensureCharacterEnvelopes`).
 *   Entries added in one task share one pass.
 * - Whenever the roster's deleted ids change (a delete here, or another
 *   tab's tombstone adopted), marks them so the character store never writes
 *   them, and removes their envelopes once the saved roster records the
 *   deletion. Envelopes of ids with no active tombstone are never removed.
 *
 * Client only; returns a stop function.
 */
export function startCharacterEnvelopeLifecycle(
  options: CharacterEnvelopeLifecycleOptions = {}
): () => void {
  if (typeof window === 'undefined') return () => {};
  // A pass interrupted mid-probe (crash, closed tab) may have left it.
  clearEnvelopeHeadroomProbe();
  // zustand persist leaves the API out when the browser refuses storage.
  const persistApi = (usePlayerStore as Partial<typeof usePlayerStore>).persist;
  if (!persistApi) return () => {};
  let stopped = false;
  let knownIds = new Set<string>();
  let passScheduled = false;
  let passRunning = false;
  let passQueued = false;

  const runPass = async (): Promise<void> => {
    if (passRunning) {
      passQueued = true;
      return;
    }
    passRunning = true;
    try {
      do {
        passQueued = false;
        if (stopped || backfillHalted || isStorageInMemoryOnly()) return;
        const result = await ensureCharacterEnvelopes(
          usePlayerStore.getState().characters,
          {
            runExclusive: options.runExclusive,
            isStillListed: id =>
              usePlayerStore.getState().characters.some(c => c.id === id),
          }
        );
        if (result.stopped) backfillHalted = true;
      } while (passQueued);
    } finally {
      passRunning = false;
    }
  };

  const schedulePass = (): void => {
    if (passScheduled) return;
    passScheduled = true;
    queueMicrotask(() => {
      passScheduled = false;
      void runPass();
    });
  };

  // After the roster write that recorded the deletion (persist writes
  // right after subscribers run), so the saved roster can be checked.
  const syncDeleted = (state: RosterState): void => {
    const deleted = deletedCharacterIds(state);
    setRetiredCharacterIds(deleted);
    if (deleted.size === 0) return;
    queueMicrotask(() => {
      if (stopped) return;
      removeDeletedCharacterEnvelopes(
        deletedCharacterIds(usePlayerStore.getState())
      );
    });
  };

  const onHydrated = (): void => {
    if (stopped) return;
    const state = usePlayerStore.getState();
    knownIds = new Set(idsOf(state));
    syncDeleted(state);
    schedulePass();
  };

  const unsubscribe = usePlayerStore.subscribe((state, previous) => {
    if (!persistApi.hasHydrated()) return;
    const tombstonesChanged =
      state.characterTombstones !== previous.characterTombstones;
    if (state.characters === previous.characters && !tombstonesChanged) return;
    const ids = idsOf(state);
    const gained = ids.some(id => !knownIds.has(id));
    const lost = ids.length !== knownIds.size || gained;
    if (gained) schedulePass();
    if (lost || tombstonesChanged) syncDeleted(state);
    knownIds = new Set(ids);
  });

  const unsubscribeHydration = persistApi.onFinishHydration(onHydrated);
  if (persistApi.hasHydrated()) onHydrated();

  return () => {
    stopped = true;
    unsubscribe();
    unsubscribeHydration();
  };
}
