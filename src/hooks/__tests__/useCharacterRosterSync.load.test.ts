/**
 * The roster write-back after a real load: a save that the load path does
 * not change must not be written back to the roster just because it was
 * loaded. Uses the real characterStore load path, not a mock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { useCharacterRosterSync } from '../useCharacterRosterSync';
import { useCharacterStore } from '@/store/characterStore';
import { currentShape } from '@/store/__tests__/characterStore-migrate.fixtures';
import { CHARACTER_SCHEMA_VERSION } from '@/utils/constants';
import type { CharacterState } from '@/types/character';

type Props = Parameters<typeof useCharacterRosterSync>[0];

function renderLoadedSheet(rosterData: CharacterState) {
  const updateCharacterData = vi.fn();
  const props: Props = {
    playerCharacter: { characterData: rosterData },
    hasHydrated: true,
    characterId: rosterData.id,
    character: useCharacterStore.getState().character,
    loadCharacterState: useCharacterStore.getState().loadCharacterState,
    updateCharacterData,
  };
  const { rerender } = renderHook(p => useCharacterRosterSync(p), {
    initialProps: props,
  });
  const rerenderWithStore = () =>
    rerender({ ...props, character: useCharacterStore.getState().character });
  rerenderWithStore();
  act(() => {
    vi.advanceTimersByTime(60);
  });
  rerenderWithStore();
  return { updateCharacterData, rerenderWithStore };
}

describe('useCharacterRosterSync with the real load path', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('does not write an unchanged save back to the roster after loading it', () => {
    const rosterData = currentShape() as unknown as CharacterState;
    const { updateCharacterData } = renderLoadedSheet(rosterData);

    expect(useCharacterStore.getState().character.id).toBe('current-1');
    expect(updateCharacterData).not.toHaveBeenCalled();
  });

  it('writes the next real edit back to the roster', () => {
    const rosterData = currentShape() as unknown as CharacterState;
    const { updateCharacterData, rerenderWithStore } =
      renderLoadedSheet(rosterData);

    act(() => {
      useCharacterStore.getState().updateCharacter({ name: 'Renamed' });
    });
    rerenderWithStore();

    expect(updateCharacterData).toHaveBeenCalledTimes(1);
    const written = updateCharacterData.mock.calls[0]![1] as CharacterState;
    expect(written.name).toBe('Renamed');
    expect(written.revision).toBe(13);
    // The load stamped the schema version; it reaches the roster with this
    // first real edit.
    expect('schemaVersion' in rosterData).toBe(false);
    expect(written.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  });
});
