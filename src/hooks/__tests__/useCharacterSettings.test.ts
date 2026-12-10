import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useCharacterSettings } from '@/hooks/useCharacterSettings';
import { useCharacterStore } from '@/store/characterStore';
import { usePlayerStore } from '@/store/playerStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';

vi.mock('@/hooks/useHydration', () => ({ useHydration: () => true }));
vi.mock('@/hooks/usePlayerSync', () => ({
  usePlayerSync: () => ({
    autoSync: false,
    syncEnabled: false,
    syncNow: vi.fn(),
  }),
}));

function roster(id: string, name: string) {
  return {
    id,
    name,
    race: 'Human',
    class: 'Wizard',
    level: 3,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastPlayed: new Date(),
    tags: [],
    isArchived: false,
    characterData: makeCharacter({ id, name }),
  };
}

beforeEach(() => {
  localStorage.clear();
  const entry = roster('settings-a', 'Mira');
  usePlayerStore.setState({
    characters: [entry],
    activeCharacterId: entry.id,
  });
  useCharacterStore.setState({
    character: makeCharacter({ id: 'other', name: 'Orin' }),
    hasUnsavedChanges: false,
    saveStatus: 'saved',
    lastSaved: null,
    hasHydrated: true,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('useCharacterSettings', () => {
  it('loads the requested character and reflects store edits and saves', async () => {
    const { result } = renderHook(() => useCharacterSettings('settings-a'));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.missing).toBe(false);
    expect(result.current.character.id).toBe('settings-a');
    expect(result.current.character.name).toBe('Mira');

    act(() => result.current.updateCharacter({ name: 'Mira the Bold' }));

    expect(result.current.character.name).toBe('Mira the Bold');
    expect(result.current.hasUnsavedChanges).toBe(true);

    await waitFor(() => expect(result.current.hasUnsavedChanges).toBe(false));
    expect(result.current.saveStatus).toBe('saved');
    expect(result.current.lastSaved).not.toBeNull();
    expect(
      usePlayerStore.getState().getCharacterById('settings-a')?.characterData
        .name
    ).toBe('Mira the Bold');
  });

  it('reports a missing character without loading it', () => {
    const { result } = renderHook(() => useCharacterSettings('missing'));

    expect(result.current.missing).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.character.id).toBe('other');
  });
});
