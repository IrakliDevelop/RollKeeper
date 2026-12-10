import {
  pickFresherCharacter,
  readCharacterEnvelope,
} from '@/lib/characterCanonicalStorage';
import type { CharacterState } from '@/types/character';

/** The part of a roster entry (`PlayerCharacter`) the reader needs. */
export interface StoredCharacterSource {
  id: string;
  characterData?: CharacterState | null;
}

/**
 * The full stored character for a roster entry: the one reader every
 * consumer outside the roster store uses, instead of `entry.characterData`.
 *
 * The rule is the sheet load's. The per-character envelope (with the
 * legacy single-slot fallback, see `readCharacterEnvelope`) and the roster
 * blob are compared by `isStrictlyFresher`; the strictly fresher one wins
 * and the envelope wins ties. With no envelope the roster blob is returned;
 * with no roster blob, the envelope. The envelope is looked up by the
 * blob's id, falling back to the entry id when the entry has no blob.
 *
 * Reads only: never writes storage. During server rendering there is no
 * envelope, so the roster blob is returned.
 */
export function readStoredCharacter(entry: {
  id: string;
  characterData: CharacterState;
}): CharacterState;
export function readStoredCharacter(
  entry: StoredCharacterSource
): CharacterState | null;
export function readStoredCharacter(
  entry: StoredCharacterSource
): CharacterState | null {
  const rosterCharacter = entry.characterData ?? null;
  const characterId = rosterCharacter ? rosterCharacter.id : entry.id;
  return pickFresherCharacter(
    readCharacterEnvelope(characterId),
    rosterCharacter
  );
}
