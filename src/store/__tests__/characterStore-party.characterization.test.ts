// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState } from '@/types/character';

const NOW = new Date('2026-03-04T05:06:07.000Z');

function resetStore(overrides: Partial<CharacterState> = {}) {
  useCharacterStore.setState({
    character: makeCharacter({ revision: 3, ...overrides }),
    hasUnsavedChanges: false,
    saveStatus: 'saved',
    lastSaved: null,
    showDeathAnimation: false,
    showLevelUpAnimation: false,
    levelUpAnimationLevel: 1,
  });
}

const store = () => useCharacterStore.getState();
const char = () => useCharacterStore.getState().character;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('toggleShareHpWithParty', () => {
  it('turns HP sharing off when it is on', () => {
    resetStore({ shareHpWithParty: true });
    store().toggleShareHpWithParty();
    expect(char().shareHpWithParty).toBe(false);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
    expect(char().lastMutatedAt).toBe(NOW.getTime());
  });

  it('turns HP sharing back on when it is off', () => {
    resetStore({ shareHpWithParty: false });
    store().toggleShareHpWithParty();
    expect(char().shareHpWithParty).toBe(true);
  });

  it('treats a missing flag as on, so the first toggle turns sharing off', () => {
    resetStore({ shareHpWithParty: undefined });
    store().toggleShareHpWithParty();
    expect(char().shareHpWithParty).toBe(false);
  });

  it('does not change the party view setting or hit points', () => {
    resetStore({ shareHpWithParty: true, sharePartyView: true });
    const hp = char().hitPoints;
    store().toggleShareHpWithParty();
    expect(char().sharePartyView).toBe(true);
    expect(char().hitPoints).toBe(hp);
  });
});
