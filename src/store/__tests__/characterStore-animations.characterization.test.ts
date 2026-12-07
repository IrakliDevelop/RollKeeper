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

describe('triggerDeathAnimation', () => {
  it('shows the death animation and hides it after 8.5 seconds', () => {
    store().triggerDeathAnimation();
    expect(store().showDeathAnimation).toBe(true);
    vi.advanceTimersByTime(8499);
    expect(store().showDeathAnimation).toBe(true);
    vi.advanceTimersByTime(1);
    expect(store().showDeathAnimation).toBe(false);
  });

  it('does not touch the character or the save state', () => {
    const before = char();
    store().triggerDeathAnimation();
    vi.advanceTimersByTime(8500);
    expect(char()).toBe(before);
    expect(char().revision).toBe(3);
    expect(store().hasUnsavedChanges).toBe(false);
    expect(store().saveStatus).toBe('saved');
    expect(store().showLevelUpAnimation).toBe(false);
  });

  it('lets the first timer cut a re-triggered animation short', () => {
    // Characterization: timers are never cancelled, so a second trigger at
    // 5s is hidden by the first timer at 8.5s, not at 13.5s.
    store().triggerDeathAnimation();
    vi.advanceTimersByTime(5000);
    store().triggerDeathAnimation();
    vi.advanceTimersByTime(3500);
    expect(store().showDeathAnimation).toBe(false);
  });
});

describe('clearDeathAnimation', () => {
  it('hides a showing death animation', () => {
    useCharacterStore.setState({ showDeathAnimation: true });
    store().clearDeathAnimation();
    expect(store().showDeathAnimation).toBe(false);
  });

  it('is harmless when nothing is showing and leaves other state alone', () => {
    useCharacterStore.setState({ showLevelUpAnimation: true });
    const before = char();
    store().clearDeathAnimation();
    expect(store().showDeathAnimation).toBe(false);
    expect(store().showLevelUpAnimation).toBe(true);
    expect(char()).toBe(before);
    expect(store().hasUnsavedChanges).toBe(false);
  });
});

describe('triggerLevelUpAnimation', () => {
  it('shows the level-up animation for the given level and hides it after 6 seconds', () => {
    store().triggerLevelUpAnimation(6);
    expect(store().showLevelUpAnimation).toBe(true);
    expect(store().levelUpAnimationLevel).toBe(6);
    vi.advanceTimersByTime(5999);
    expect(store().showLevelUpAnimation).toBe(true);
    vi.advanceTimersByTime(1);
    expect(store().showLevelUpAnimation).toBe(false);
    // The level stays after the animation hides.
    expect(store().levelUpAnimationLevel).toBe(6);
  });

  it('does not touch the character, its level or the save state', () => {
    const before = char();
    store().triggerLevelUpAnimation(20);
    expect(char()).toBe(before);
    expect(char().level).toBe(5);
    expect(store().hasUnsavedChanges).toBe(false);
    expect(store().showDeathAnimation).toBe(false);
  });

  it('accepts any number, including 0, without validation', () => {
    store().triggerLevelUpAnimation(0);
    expect(store().levelUpAnimationLevel).toBe(0);
    expect(store().showLevelUpAnimation).toBe(true);
  });
});

describe('clearLevelUpAnimation', () => {
  it('hides the level-up animation and keeps the level', () => {
    useCharacterStore.setState({
      showLevelUpAnimation: true,
      levelUpAnimationLevel: 4,
    });
    store().clearLevelUpAnimation();
    expect(store().showLevelUpAnimation).toBe(false);
    expect(store().levelUpAnimationLevel).toBe(4);
  });

  it('leaves the death animation and the character alone', () => {
    useCharacterStore.setState({ showDeathAnimation: true });
    const before = char();
    store().clearLevelUpAnimation();
    expect(store().showDeathAnimation).toBe(true);
    expect(char()).toBe(before);
  });
});
