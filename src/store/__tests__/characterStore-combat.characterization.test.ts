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

describe('resetReaction', () => {
  it('clears a used reaction and marks the sheet unsaved', () => {
    resetStore({ reaction: { hasUsedReaction: true } });
    store().resetReaction();
    expect(char().reaction).toEqual({ hasUsedReaction: false });
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
    expect(char().lastMutatedAt).toBe(NOW.getTime());
  });

  it('still writes (and bumps the revision) when the reaction was unused', () => {
    // Characterization: a no-op reset still replaces `character`, bumps the
    // revision and flags unsaved changes.
    store().resetReaction();
    expect(char().reaction).toEqual({ hasUsedReaction: false });
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('leaves unrelated state alone', () => {
    const before = char();
    resetStore({ reaction: { hasUsedReaction: true } });
    store().resetReaction();
    expect(char().hitPoints).toEqual(before.hitPoints);
    expect(char().heroicInspiration).toEqual(before.heroicInspiration);
  });
});

describe('resetTempArmorClass', () => {
  it('zeroes the temporary AC and turns it off', () => {
    resetStore({ tempArmorClass: 3, isTempACActive: true });
    store().resetTempArmorClass();
    expect(char().tempArmorClass).toBe(0);
    expect(char().isTempACActive).toBe(false);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('does not touch the shield or base AC', () => {
    resetStore({
      tempArmorClass: 3,
      isTempACActive: true,
      isWearingShield: true,
      shieldBonus: 2,
      armorClass: 18,
    });
    store().resetTempArmorClass();
    expect(char().isWearingShield).toBe(true);
    expect(char().shieldBonus).toBe(2);
    expect(char().armorClass).toBe(18);
  });

  it('accepts a negative temporary AC and resets it to 0', () => {
    resetStore({ tempArmorClass: -2, isTempACActive: false });
    store().resetTempArmorClass();
    expect(char().tempArmorClass).toBe(0);
    expect(char().isTempACActive).toBe(false);
  });
});

describe('useHeroicInspiration', () => {
  it('spends one point of inspiration', () => {
    resetStore({
      stackableInspiration: true,
      heroicInspiration: { count: 3, maxCount: 5 },
    });
    store().useHeroicInspiration();
    expect(char().heroicInspiration).toEqual({ count: 2, maxCount: 5 });
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('floors at 0 when there is no inspiration to spend', () => {
    resetStore({ heroicInspiration: { count: 0, maxCount: 1 } });
    store().useHeroicInspiration();
    expect(char().heroicInspiration.count).toBe(0);
    // Characterization: spending with nothing left still writes and bumps
    // the revision.
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('keeps the stackable flag and leaves other state alone', () => {
    resetStore({
      stackableInspiration: true,
      heroicInspiration: { count: 2, maxCount: 4 },
      reaction: { hasUsedReaction: true },
    });
    store().useHeroicInspiration();
    expect(char().stackableInspiration).toBe(true);
    expect(char().reaction).toEqual({ hasUsedReaction: true });
  });
});

describe('resetHeroicInspiration', () => {
  it('sets the count to 0 and keeps the max', () => {
    resetStore({
      stackableInspiration: true,
      heroicInspiration: { count: 4, maxCount: 6 },
    });
    store().resetHeroicInspiration();
    expect(char().heroicInspiration).toEqual({ count: 0, maxCount: 6 });
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('is a write even when the count is already 0', () => {
    store().resetHeroicInspiration();
    expect(char().heroicInspiration).toEqual({ count: 0, maxCount: 1 });
    expect(char().revision).toBe(4);
  });

  it('leaves the stackable setting untouched', () => {
    resetStore({
      stackableInspiration: true,
      heroicInspiration: { count: 2 },
    });
    store().resetHeroicInspiration();
    expect(char().stackableInspiration).toBe(true);
    expect(char().heroicInspiration).toEqual({ count: 0 });
  });
});
