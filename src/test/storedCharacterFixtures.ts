/**
 * Shared fixtures for the tests that pin how a roster entry's stored
 * character is read: the roster blob (`PlayerCharacter.characterData`) and
 * the per-character envelope (`rollkeeper-character:<id>`), plus the legacy
 * single-slot key. Each scenario marks the copy it came from in
 * `playerName`, so a test can tell which one a consumer used.
 */
import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import { STORAGE_KEY } from '@/utils/constants';
import type { CharacterState } from '@/types/character';
import type { PlayerCharacter } from '@/types/player';

export const ROSTER_MARK = 'from-roster';
export const ENVELOPE_MARK = 'from-envelope';

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

export function storedCharacter(
  id: string,
  overrides: Partial<CharacterState> = {}
): CharacterState {
  return makeCharacter({ id, name: 'Brin', ...overrides });
}

export function rosterEntryFor(characterData: CharacterState): PlayerCharacter {
  return {
    id: characterData.id,
    name: characterData.name,
    race: 'Human',
    class: 'Fighter',
    level: 3,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    lastPlayed: FIXED_DATE,
    characterData,
    tags: [],
    isArchived: false,
  };
}

function envelopeJson(character: CharacterState): string {
  return JSON.stringify({
    state: { character, intentWatermarks: {}, appliedTransferIds: [] },
    version: 0,
  });
}

/** Writes `character` as its own per-character envelope. */
export function writeEnvelope(character: CharacterState): void {
  window.localStorage.setItem(
    characterEnvelopeKey(character.id),
    envelopeJson(character)
  );
}

/** Writes `character` to the legacy single-slot key. */
export function writeLegacySlot(character: CharacterState): void {
  window.localStorage.setItem(STORAGE_KEY, envelopeJson(character));
}

export type StoredScenario =
  | 'roster only'
  | 'envelope fresher'
  | 'envelope staler'
  | 'legacy slot holds another character';

export const STORED_SCENARIOS: StoredScenario[] = [
  'roster only',
  'envelope fresher',
  'envelope staler',
  'legacy slot holds another character',
];

/** Sets up one scenario for character `id` (roster at revision 3) and
 * returns its roster entry. The caller clears localStorage between runs. */
export function arrangeScenario(
  id: string,
  scenario: StoredScenario
): PlayerCharacter {
  const roster = storedCharacter(id, { revision: 3, playerName: ROSTER_MARK });
  if (scenario === 'envelope fresher' || scenario === 'envelope staler') {
    writeEnvelope(
      storedCharacter(id, {
        revision: scenario === 'envelope fresher' ? 4 : 2,
        playerName: ENVELOPE_MARK,
      })
    );
  }
  if (scenario === 'legacy slot holds another character') {
    writeLegacySlot(
      storedCharacter(`${id}-other`, {
        revision: 9,
        playerName: ENVELOPE_MARK,
      })
    );
  }
  return rosterEntryFor(roster);
}

/** Every localStorage key and value, for byte-identical comparisons. */
export function snapshotLocalStorage(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i)!;
    snapshot[key] = window.localStorage.getItem(key)!;
  }
  return snapshot;
}
