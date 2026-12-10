import {
  characterEnvelopeKey,
  isCharacterRetired,
} from '@/lib/characterCanonicalStorage';
import {
  characterWriterLockName,
  locksSupported,
} from '@/lib/characterWriterLock';
import { readStoredCharacter } from '@/lib/storedCharacter';
import type { CharacterState } from '@/types/character';

/** The part of a roster entry the backfill needs. */
export interface BackfillRosterEntry {
  id: string;
  characterData?: CharacterState | null;
}

/**
 * Runs `task` only while no tab can be the writer for `characterId`, and
 * reports whether it ran. The default holds the character's writer lock
 * with `ifAvailable`: a tab that has the character loaded holds or waits
 * for that lock, so the seed is skipped there, and no tab can start writing
 * the envelope while the seed is written.
 */
export type ExclusiveCharacterRunner = (
  characterId: string,
  task: () => void
) => Promise<boolean>;

export interface EnsureCharacterEnvelopesOptions {
  runExclusive?: ExclusiveCharacterRunner;
  /** Asked again under the lock: false skips an entry deleted meanwhile. */
  isStillListed?: (characterId: string) => boolean;
  /** The seed's `lastSaved`; defaults to the time of the write. */
  now?: () => Date;
}

export interface EnsureCharacterEnvelopesResult {
  /** Ids an envelope was written for. */
  seeded: string[];
  /** Entries whose key already exists (valid or not); never touched. */
  present: number;
  /** Of `present`: keys that cannot hold this character (no `"id":"<id>"`
   * in the text). A lower bound of present-but-invalid keys. */
  presentUnmatched: number;
  /** Entries with no usable roster blob, or whose stored character has
   * another id. */
  skippedInvalid: string[];
  /** Entries a tab had loaded (writer lock taken), or no locks support. */
  skippedBusy: string[];
  /** Why the pass stopped early, if it did. Nothing after it was tried. */
  stopped: BackfillStopReason | null;
}

export type BackfillStopReason =
  | 'no-headroom'
  | 'write-failed'
  | 'verify-failed';

/** Free space, in characters, every seed must leave behind it: about a
 * fifth of the usual 5 MB origin budget, so the backfill never takes the
 * room the user's next ordinary save (roster or open character) needs. */
export const ENVELOPE_SEED_RESERVE_CHARS = 1_000_000;

/** Scratch key of the headroom probe. Outside every prefix device recovery
 * and migration capture read (`rollkeeper-`, `location-canvas-`,
 * `battlemap-canvas-`), and no app key starts with `rk-`. */
export const ENVELOPE_HEADROOM_PROBE_KEY = 'rk-envelope-headroom-probe';

/** Removes the probe key; true when it is gone. Never throws. */
export function clearEnvelopeHeadroomProbe(): boolean {
  if (typeof window === 'undefined') return true;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      window.localStorage.removeItem(ENVELOPE_HEADROOM_PROBE_KEY);
    } catch {
      // Tried again once below.
    }
    try {
      if (window.localStorage.getItem(ENVELOPE_HEADROOM_PROBE_KEY) === null) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

/** Proves there is room for `chars` more characters (key plus value, as
 * the probe itself counts) by writing them under the probe key and removing
 * it again. Leaves nothing behind when it can; false when the write was
 * refused or the key could not be removed. */
function hasHeadroom(chars: number): boolean {
  let written = false;
  try {
    window.localStorage.setItem(
      ENVELOPE_HEADROOM_PROBE_KEY,
      '0'.repeat(Math.max(0, chars - ENVELOPE_HEADROOM_PROBE_KEY.length))
    );
    written = true;
  } catch {
    // Not enough room: nothing was stored.
  } finally {
    if (!clearEnvelopeHeadroomProbe()) written = false;
  }
  return written;
}

const lockRunner: ExclusiveCharacterRunner = async (characterId, task) => {
  if (!locksSupported()) return false;
  return navigator.locks.request(
    characterWriterLockName(characterId),
    { mode: 'exclusive', ifAvailable: true },
    lock => {
      if (!lock) return false;
      task();
      return true;
    }
  );
};

/** The envelope zustand persist writes for this character right after a
 * load: `{state: {character, lastSaved, intentWatermarks,
 * appliedTransferIds}, version: 0}`, in that key order. */
export function serializeSeedEnvelope(
  character: CharacterState,
  savedAt: Date
): string {
  return JSON.stringify({
    state: {
      character,
      lastSaved: savedAt,
      intentWatermarks: {},
      appliedTransferIds: [],
    },
    version: 0,
  });
}

function hasUsableBlob(entry: BackfillRosterEntry): boolean {
  const blob = entry.characterData;
  return (
    typeof blob === 'object' &&
    blob !== null &&
    !Array.isArray(blob) &&
    blob.id === entry.id
  );
}

const nowDate = (): Date => new Date();

type SeedOutcome = 'seeded' | 'present' | 'invalid' | 'skipped' | 'stop';

function seedOne(
  entry: BackfillRosterEntry,
  options: EnsureCharacterEnvelopesOptions,
  stop: (reason: BackfillStopReason) => void
): SeedOutcome {
  const key = characterEnvelopeKey(entry.id);
  if (window.localStorage.getItem(key) !== null) return 'present';
  if (isCharacterRetired(entry.id)) return 'skipped';
  if (options.isStillListed && !options.isStillListed(entry.id)) {
    return 'skipped';
  }
  if (!hasUsableBlob(entry)) return 'invalid';
  const character = readStoredCharacter(entry);
  if (!character || character.id !== entry.id) return 'invalid';

  const raw = serializeSeedEnvelope(character, (options.now ?? nowDate)());
  // Room for this envelope (key and value) plus the reserve, or no seed.
  if (!hasHeadroom(key.length + raw.length + ENVELOPE_SEED_RESERVE_CHARS)) {
    stop('no-headroom');
    return 'stop';
  }
  try {
    window.localStorage.setItem(key, raw);
  } catch {
    // Quota or a refused write: nothing was stored, the roster blob is
    // still there. Raw storage on purpose: no user-facing quota warning.
    stop('write-failed');
    return 'stop';
  }
  if (window.localStorage.getItem(key) !== raw) {
    stop('verify-failed');
    return 'stop';
  }
  return 'seeded';
}

/** Entries whose key is absent; counts the present ones without parsing. */
function missingEnvelopes(
  entries: readonly BackfillRosterEntry[],
  result: EnsureCharacterEnvelopesResult
): BackfillRosterEntry[] {
  const missing: BackfillRosterEntry[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) continue;
    const raw = window.localStorage.getItem(characterEnvelopeKey(entry.id));
    if (raw === null) {
      missing.push(entry);
      continue;
    }
    result.present += 1;
    if (!raw.includes(`"id":${JSON.stringify(entry.id)}`)) {
      result.presentUnmatched += 1;
    }
  }
  return missing;
}

/**
 * Gives every roster character its own per-character envelope
 * (`rollkeeper-character:<id>`) when it has none, built from the stored
 * character the sheet would load (`readStoredCharacter`) as it is: not
 * migrated, not stamped. Never overwrites an existing key, never writes the
 * roster or the legacy single-slot key. Writes a seed only after proving
 * room for it plus `ENVELOPE_SEED_RESERVE_CHARS`; stops at the first failed
 * probe or write.
 * Costs one `getItem` per entry when nothing is missing. No-op on the
 * server.
 */
export async function ensureCharacterEnvelopes(
  entries: readonly BackfillRosterEntry[],
  options: EnsureCharacterEnvelopesOptions = {}
): Promise<EnsureCharacterEnvelopesResult> {
  const result: EnsureCharacterEnvelopesResult = {
    seeded: [],
    present: 0,
    presentUnmatched: 0,
    skippedInvalid: [],
    skippedBusy: [],
    stopped: null,
  };
  if (typeof window === 'undefined') return result;

  const runExclusive = options.runExclusive ?? lockRunner;
  for (const entry of missingEnvelopes(entries, result)) {
    let outcome = 'skipped' as SeedOutcome;
    const ran = await runExclusive(entry.id, () => {
      outcome = seedOne(entry, options, reason => {
        result.stopped = reason;
      });
    });
    if (!ran) result.skippedBusy.push(entry.id);
    else if (outcome === 'seeded') result.seeded.push(entry.id);
    else if (outcome === 'present') result.present += 1;
    else if (outcome === 'invalid') result.skippedInvalid.push(entry.id);
    if (result.stopped) break;
  }
  return result;
}
