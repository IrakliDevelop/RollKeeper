/**
 * "Reset character" must stick: the reset character keeps its roster entry,
 * its URL id and its canonical envelope key, so later edits are saved to the
 * same record and survive a reload.
 *
 * Uses the real characterStore, playerStore and useCharacterRosterSync (the
 * load + write-back path the sheet page runs). Only jsdom localStorage and
 * timers stand in for the browser.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useCharacterRosterSync } from '@/hooks/useCharacterRosterSync';
import { useCharacterStore } from '@/store/characterStore';
import { usePlayerStore } from '@/store/playerStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import {
  CHARACTER_ENVELOPE_KEY_PREFIX,
  DEFAULT_CHARACTER_STATE,
} from '@/utils/constants';
import type { CharacterState } from '@/types/character';

function useSheetHarness(characterId: string) {
  const playerCharacter = usePlayerStore(s =>
    s.characters.find(c => c.id === characterId)
  );
  const updateCharacterData = usePlayerStore(s => s.updateCharacterData);
  const character = useCharacterStore(s => s.character);
  const loadCharacterState = useCharacterStore(s => s.loadCharacterState);
  return useCharacterRosterSync({
    playerCharacter,
    hasHydrated: true,
    characterId,
    character,
    loadCharacterState,
    updateCharacterData,
  });
}

function mountSheet(characterId: string) {
  const view = renderHook(() => useSheetHarness(characterId));
  act(() => {
    vi.advanceTimersByTime(50);
  });
  expect(view.result.current.isInitialLoad).toBe(false);
  return view;
}

function envelopeKeys(): string[] {
  return Object.keys(window.localStorage).filter(key =>
    key.startsWith(CHARACTER_ENVELOPE_KEY_PREFIX)
  );
}

/** A page reload: memory is lost, localStorage survives. */
async function simulateReload() {
  const snapshot = { ...window.localStorage };
  usePlayerStore.setState({ characters: [], activeCharacterId: null });
  useCharacterStore.setState({
    character: {
      ...DEFAULT_CHARACTER_STATE,
      id: 'boot-default',
    } as CharacterState,
  });
  window.localStorage.clear();
  for (const [key, value] of Object.entries(snapshot)) {
    window.localStorage.setItem(key, value);
  }
  await usePlayerStore.persist.rehydrate();
}

describe('resetCharacter keeps the roster entry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    usePlayerStore.setState({
      characters: [],
      characterTombstones: {},
      activeCharacterId: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('saves edits made after a reset to the same character and keeps them after reload', async () => {
    const id = usePlayerStore
      .getState()
      .createCharacter(
        'Veteran',
        makeCharacter({ name: 'Veteran', level: 9, revision: 7 })
      );
    usePlayerStore.getState().updateCharacter(id, { campaignCode: 'ABC123' });
    usePlayerStore.getState().setActiveCharacter(id);

    const first = mountSheet(id);
    expect(useCharacterStore.getState().character.id).toBe(id);
    expect(useCharacterStore.getState().character.name).toBe('Veteran');

    act(() => useCharacterStore.getState().resetCharacter());
    act(() => useCharacterStore.getState().updateCharacter({ name: 'Fresh' }));
    act(() => useCharacterStore.getState().saveCharacter());
    first.unmount();

    await simulateReload();
    mountSheet(id);

    const { characters } = usePlayerStore.getState();
    expect(characters).toHaveLength(1);
    expect(characters[0].id).toBe(id);
    expect(characters[0].campaignCode).toBe('ABC123');
    expect(characters[0].characterData.id).toBe(id);
    expect(characters[0].characterData.name).toBe('Fresh');
    expect(characters[0].characterData.level).toBe(1);

    const loaded = useCharacterStore.getState().character;
    expect(loaded.id).toBe(id);
    expect(loaded.name).toBe('Fresh');
    expect(loaded.level).toBe(1);

    // No orphan canonical record under a different id.
    expect(envelopeKeys()).toEqual([`${CHARACTER_ENVELOPE_KEY_PREFIX}${id}`]);
  });
});
