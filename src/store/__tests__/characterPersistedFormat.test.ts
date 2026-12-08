import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as F from './characterPersistedFormat.fixtures';

/**
 * Pins the localStorage format of the character stores, byte for byte.
 *
 * `playerStore` persists the roster under `rollkeeper-player-data` and
 * hydrates at creation. `characterStore` never hydrates through persist: a
 * sheet is loaded by id from its per-character envelope
 * (`rollkeeper-character:<id>`, falling back to the legacy single-slot
 * `rollkeeper-character` key), and every later write goes to that envelope.
 *
 * Each case seeds localStorage, imports the stores fresh (as on a page
 * load), checks the hydrated state, applies ordinary edits, and checks the
 * exact strings and the exact set of keys left in localStorage.
 *
 * The second pass seeds the character IndexedDB selection marker a browser
 * could only hold from a build with the cutover flag on. With default flags
 * it must change nothing.
 */

const PLAYER_KEY = 'rollkeeper-player-data';
const LEGACY_KEY = 'rollkeeper-character';
const ENVELOPE_KEY = 'rollkeeper-character:char-seed-01';
const LEGACY_ENVELOPE_KEY = 'rollkeeper-character:char-seed-02';
const SELECTION_KEY = 'rollkeeper:indexeddb-selection:guest:character';

function pin(name: keyof typeof F, actual: string | null): void {
  expect(actual).toBe(F[name]);
}

function storedKeys(): string[] {
  return Object.keys(localStorage)
    .filter(key => key !== SELECTION_KEY)
    .sort();
}

describe.each([
  ['no selection marker', false],
  ['stale selection marker present', true],
])(
  'character store persisted format with default flags (%s)',
  (_label, marker) => {
    beforeEach(() => {
      vi.resetModules();
      localStorage.clear();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2001-02-03T04:05:06.000Z'));
      vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
      // TAB_ID, stamped as lastMutatedBy, is drawn once per module load.
      vi.spyOn(crypto, 'randomUUID').mockReturnValue(
        '00000000-0000-4000-8000-000000000001'
      );
      if (marker) localStorage.setItem(SELECTION_KEY, F.SELECTION_MARKER);
    });

    afterEach(() => {
      if (marker)
        expect(localStorage.getItem(SELECTION_KEY)).toBe(F.SELECTION_MARKER);
      vi.useRealTimers();
      vi.restoreAllMocks();
      localStorage.clear();
    });

    it('playerStore rehydrates the roster and writes it back byte for byte', async () => {
      localStorage.setItem(PLAYER_KEY, F.PLAYER_DATA_LEGACY);

      const { usePlayerStore } = await import('@/store/playerStore');

      const state = usePlayerStore.getState();
      expect(state.characters.map(c => [c.id, c.isArchived])).toEqual([
        ['char-seed-01', false],
        ['char-seed-02', true],
      ]);
      expect(state.activeCharacterId).toBe('char-seed-01');
      expect(state.settings).toEqual({
        enableDeathAnimation: true,
        enableLevelUpAnimation: false,
        enableCombatStartBanner: true,
      });
      // Hydration wrote nothing.
      expect(localStorage.getItem(PLAYER_KEY)).toBe(F.PLAYER_DATA_LEGACY);

      state.updateSettings({ enableLevelUpAnimation: true });
      const entry = usePlayerStore.getState().getCharacterById('char-seed-01')!;
      usePlayerStore.getState().updateCharacterData('char-seed-01', {
        ...entry.characterData,
        name: 'Renamed Fighter',
        revision: 2,
      });
      usePlayerStore.getState().archiveCharacter('char-seed-01');

      pin('PLAYER_DATA_AFTER', localStorage.getItem(PLAYER_KEY));
      expect(storedKeys()).toEqual([PLAYER_KEY]);
    });

    it('playerStore imports the legacy single-slot character into an empty roster', async () => {
      localStorage.setItem(LEGACY_KEY, F.LEGACY_SLOT);

      const { usePlayerStore } = await import('@/store/playerStore');

      // The import gets a fresh id; the sheet keeps its own.
      const imported = usePlayerStore.getState().characters;
      expect(imported).toHaveLength(1);
      expect(imported[0]!.name).toBe('Synthetic Wizard');
      pin('PLAYER_DATA_FROM_LEGACY_SLOT', localStorage.getItem(PLAYER_KEY));
      expect(localStorage.getItem(LEGACY_KEY)).toBe(F.LEGACY_SLOT);
      expect(storedKeys()).toEqual([LEGACY_KEY, PLAYER_KEY]);
    });

    it('characterStore loads an envelope by id and writes it back byte for byte', async () => {
      localStorage.setItem(PLAYER_KEY, F.PLAYER_DATA_LEGACY);
      localStorage.setItem(ENVELOPE_KEY, F.ENVELOPE_LEGACY);

      const { useCharacterStore } = await import('@/store/characterStore');
      const { readCharacterEnvelope } = await import(
        '@/lib/characterCanonicalStorage'
      );

      // Persist never hydrates the sheet, and importing wrote nothing.
      expect(useCharacterStore.getState().character.id).not.toBe(
        'char-seed-01'
      );
      expect(localStorage.getItem(ENVELOPE_KEY)).toBe(F.ENVELOPE_LEGACY);
      expect(localStorage.getItem(PLAYER_KEY)).toBe(F.PLAYER_DATA_LEGACY);

      const envelope = readCharacterEnvelope('char-seed-01')!;
      expect(envelope.character.name).toBe('Synthetic Fighter');
      expect(envelope.intentWatermarks).toEqual({
        'tab-seed': { seq: 4, lastSeen: 946944000000 },
      });
      expect(envelope.appliedTransferIds).toEqual(['transfer-seed-01']);

      useCharacterStore.getState().loadCharacterState(envelope.character);
      expect(useCharacterStore.getState().character.id).toBe('char-seed-01');
      expect(useCharacterStore.getState().character.name).toBe(
        'Synthetic Fighter'
      );
      pin('ENVELOPE_AFTER_LOAD', localStorage.getItem(ENVELOPE_KEY));

      useCharacterStore.getState().updateCharacter({ name: 'Renamed Fighter' });
      useCharacterStore.getState().saveCharacter();

      pin('ENVELOPE_AFTER_EDIT', localStorage.getItem(ENVELOPE_KEY));
      expect(localStorage.getItem(PLAYER_KEY)).toBe(F.PLAYER_DATA_LEGACY);
      expect(storedKeys()).toEqual([ENVELOPE_KEY, PLAYER_KEY]);
    });

    it('characterStore reads the legacy single slot and writes only the envelope', async () => {
      localStorage.setItem(LEGACY_KEY, F.LEGACY_SLOT);

      const { useCharacterStore } = await import('@/store/characterStore');
      const { readCharacterEnvelope } = await import(
        '@/lib/characterCanonicalStorage'
      );

      const envelope = readCharacterEnvelope('char-seed-02')!;
      expect(envelope.character.name).toBe('Synthetic Wizard');
      useCharacterStore.getState().loadCharacterState(envelope.character);
      useCharacterStore.getState().saveCharacter();

      pin(
        'LEGACY_ENVELOPE_AFTER_SAVE',
        localStorage.getItem(LEGACY_ENVELOPE_KEY)
      );
      expect(localStorage.getItem(LEGACY_KEY)).toBe(F.LEGACY_SLOT);
      expect(storedKeys()).toEqual([LEGACY_KEY, LEGACY_ENVELOPE_KEY]);
    });
  }
);
