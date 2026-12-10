import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import { isActiveTombstone } from '@/lib/crossTabRosterSync';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterDeletionTombstone } from '@/store/playerStore';

interface RosterIdsLike {
  characters: readonly { id: string }[];
  characterTombstones: Record<string, CharacterDeletionTombstone>;
}

/** Ids a roster records as deleted: an active tombstone and no entry. */
export function deletedCharacterIds(roster: RosterIdsLike): Set<string> {
  const listed = new Set(roster.characters.map(entry => entry.id));
  const deleted = new Set<string>();
  for (const [id, marker] of Object.entries(roster.characterTombstones)) {
    if (isActiveTombstone(marker) && !listed.has(id)) deleted.add(id);
  }
  return deleted;
}

function readPersistedRoster(): RosterIdsLike | null {
  try {
    const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
    if (!raw) return null;
    const state = (JSON.parse(raw) as { state?: Partial<RosterIdsLike> })
      ?.state;
    if (!state || !Array.isArray(state.characters)) return null;
    const tombstones = state.characterTombstones;
    if (typeof tombstones !== 'object' || tombstones === null) return null;
    return { characters: state.characters, characterTombstones: tombstones };
  } catch {
    return null;
  }
}

/**
 * Removes the per-character envelope of each given id that the roster
 * SAVED in localStorage records as deleted (active tombstone, no roster
 * entry), and returns the ids removed. An id the saved roster does not
 * record as deleted keeps its envelope: if the roster write failed, or the
 * envelope is the only copy of a character (failed roster hydration,
 * partial device restore), it stays. Parses the saved roster only when one
 * of the ids still has an envelope.
 */
export function removeDeletedCharacterEnvelopes(
  ids: Iterable<string>
): string[] {
  if (typeof window === 'undefined') return [];
  const withEnvelope = [...ids].filter(
    id => window.localStorage.getItem(characterEnvelopeKey(id)) !== null
  );
  if (withEnvelope.length === 0) return [];
  const persisted = readPersistedRoster();
  if (!persisted) return [];
  const deleted = deletedCharacterIds(persisted);
  const removed: string[] = [];
  for (const id of withEnvelope) {
    if (!deleted.has(id)) continue;
    try {
      window.localStorage.removeItem(characterEnvelopeKey(id));
      removed.push(id);
    } catch {
      // Leave it: a removal that fails costs storage, not data.
    }
  }
  return removed;
}
