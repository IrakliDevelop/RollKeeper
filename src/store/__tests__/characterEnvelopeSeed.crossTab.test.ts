/**
 * A seeded envelope next to a tab that has the character loaded, and a
 * character deleted while another tab still has it open.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  armCanonicalPersistence,
  characterEnvelopeKey,
  setRetiredCharacterIds,
} from '@/lib/characterCanonicalStorage';
import { serializeSeedEnvelope } from '@/lib/characterEnvelopeBackfill';
import { characterWriterLock } from '@/lib/characterWriterLock';
import { startCharacterEnvelopeLifecycle } from '@/store/characterEnvelopeLifecycle';
import { useCharacterStore } from '@/store/characterStore';
import { usePlayerStore } from '@/store/playerStore';
import {
  rosterEntryFor,
  storedCharacter,
} from '@/test/storedCharacterFixtures';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterState } from '@/types/character';

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
}

function otherTabWrites(key: string, value: string | null): void {
  if (value === null) window.localStorage.removeItem(key);
  else window.localStorage.setItem(key, value);
  window.dispatchEvent(
    new StorageEvent('storage', {
      key,
      newValue: value,
      storageArea: window.localStorage,
    })
  );
}

const STAMPS = { revision: 5, lastMutatedAt: 500, lastMutatedBy: 'tab-x' };

function loadLive(character: CharacterState) {
  useCharacterStore.getState().loadCharacterState(character);
  useCharacterStore.setState({
    intentWatermarks: { 'tab-y': { seq: 7, lastSeen: 70 } },
    appliedTransferIds: ['transfer-1'],
  });
  const state = useCharacterStore.getState();
  return {
    character: state.character,
    intentWatermarks: state.intentWatermarks,
    appliedTransferIds: state.appliedTransferIds,
    hasUnsavedChanges: state.hasUnsavedChanges,
  };
}

function liveNow() {
  const state = useCharacterStore.getState();
  return {
    character: state.character,
    intentWatermarks: state.intentWatermarks,
    appliedTransferIds: state.appliedTransferIds,
    hasUnsavedChanges: state.hasUnsavedChanges,
  };
}

describe('a seed written by another tab', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    armCanonicalPersistence('');
    window.localStorage.clear();
  });

  it.each([
    ['leader', true, 'equal', STAMPS],
    ['leader', true, 'older', { ...STAMPS, revision: 4 }],
    ['follower', false, 'equal', STAMPS],
    ['follower', false, 'older', { ...STAMPS, revision: 4 }],
  ])(
    'changes nothing in a %s tab when the seed is %s',
    (_role, leader, _age, seedStamps) => {
      vi.spyOn(characterWriterLock, 'isLeader').mockReturnValue(leader);
      const before = loadLive(storedCharacter('char-a', STAMPS));
      const key = characterEnvelopeKey('char-a');
      const envelopeBefore = window.localStorage.getItem(key);

      otherTabWrites(
        key,
        serializeSeedEnvelope(
          storedCharacter('char-a', seedStamps),
          new Date('2026-12-01T00:00:00.000Z')
        )
      );

      expect(liveNow()).toEqual(before);
      if (leader) expect(envelopeBefore).not.toBeNull();
    }
  );

  it('control: a strictly fresher envelope is adopted', () => {
    loadLive(storedCharacter('char-a', STAMPS));

    otherTabWrites(
      characterEnvelopeKey('char-a'),
      serializeSeedEnvelope(
        storedCharacter('char-a', { ...STAMPS, revision: 6 }),
        new Date('2026-12-01T00:00:00.000Z')
      )
    );

    expect(useCharacterStore.getState().character.revision).toBe(6);
    expect(useCharacterStore.getState().intentWatermarks).toEqual({});
  });
});

describe('a character deleted while this tab has it open', () => {
  let stop: () => void = () => {};

  beforeEach(() => {
    window.localStorage.clear();
    usePlayerStore.setState({ characters: [], characterTombstones: {} });
  });

  afterEach(() => {
    stop();
    setRetiredCharacterIds(new Set());
    armCanonicalPersistence('');
    usePlayerStore.setState({ characters: [], characterTombstones: {} });
    window.localStorage.clear();
  });

  it('does not write the envelope back once the deletion arrives', async () => {
    const a = rosterEntryFor(storedCharacter('char-a', STAMPS));
    const b = rosterEntryFor(storedCharacter('char-b'));
    usePlayerStore.setState({ characters: [a, b], characterTombstones: {} });
    stop = startCharacterEnvelopeLifecycle({
      runExclusive: async () => false,
    });
    // This tab is the writer for char-a and has written its envelope.
    useCharacterStore.getState().loadCharacterState(a.characterData);
    const key = characterEnvelopeKey('char-a');
    expect(window.localStorage.getItem(key)).not.toBeNull();

    // The other tab deletes it: envelope removed, then the roster.
    otherTabWrites(key, null);
    // This tab writes once more before the roster event arrives.
    useCharacterStore.getState().updateCharacter({ playerName: 'late' });
    expect(window.localStorage.getItem(key)).not.toBeNull();
    otherTabWrites(
      PLAYER_STORAGE_KEY,
      JSON.stringify({
        state: {
          characters: [b],
          characterTombstones: {
            'char-a': { id: 'char-a', deletedAt: Date.now(), beforeImage: a },
          },
        },
        version: 1,
      })
    );
    await flush();
    expect(window.localStorage.getItem(key)).toBeNull();

    // The sheet keeps what it shows; its writes no longer land.
    const loaded = useCharacterStore.getState().character;
    useCharacterStore.getState().updateCharacter({ playerName: 'later' });
    useCharacterStore.getState().saveCharacter();
    await flush();

    expect(useCharacterStore.getState().character.id).toBe('char-a');
    expect(useCharacterStore.getState().character.playerName).toBe('later');
    expect(loaded.playerName).toBe('late');
    expect(window.localStorage.getItem(key)).toBeNull();
    expect(usePlayerStore.getState().getCharacterById('char-a')).toBeNull();
  });
});
