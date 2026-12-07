// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, MulticlassInfo } from '@/types/character';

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

// resetHalfHitDice is wired into the store and the classification table but
// is missing from the CharacterStore interface, so it needs a cast to call.
const resetHalfHitDice = () =>
  (
    useCharacterStore.getState() as unknown as {
      resetHalfHitDice: () => void;
    }
  ).resetHalfHitDice();

const cls = (
  className: string,
  level: number,
  hitDie = 10
): MulticlassInfo => ({
  className,
  level,
  hitDie,
  isCustom: false,
  spellcaster: 'none',
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('isMulticlassed', () => {
  it('is true with two or more classes', () => {
    resetStore({ classes: [cls('Fighter', 3), cls('Rogue', 2)] });
    expect(store().isMulticlassed()).toBe(true);
  });

  it('is false with exactly one class', () => {
    resetStore({ classes: [cls('Fighter', 5)] });
    expect(store().isMulticlassed()).toBe(false);
  });

  it('is false when the classes array is missing or empty', () => {
    resetStore({ classes: undefined });
    expect(store().isMulticlassed()).toBe(false);
    resetStore({ classes: [] });
    expect(store().isMulticlassed()).toBe(false);
  });

  it('does not write to the store', () => {
    resetStore({ classes: [cls('Fighter', 3), cls('Rogue', 2)] });
    const before = char();
    store().isMulticlassed();
    expect(char()).toBe(before);
    expect(store().hasUnsavedChanges).toBe(false);
  });
});

describe('getClassDisplayString', () => {
  it('falls back to the legacy class name and level when classes is empty', () => {
    resetStore({ classes: [], level: 7 });
    expect(store().getClassDisplayString()).toBe('Fighter 7');
  });

  it('uses "Unknown" and level 1 when neither class nor level is set', () => {
    resetStore({
      classes: undefined,
      class: undefined as unknown as CharacterState['class'],
      level: 0,
    });
    expect(store().getClassDisplayString()).toBe('Unknown 1');
  });

  it('shows a single class as "<name> <level>" without a total', () => {
    resetStore({ classes: [cls('Paladin', 4)] });
    expect(store().getClassDisplayString()).toBe('Paladin 4');
  });

  it('sorts multiclass entries by level, highest first, and appends the total', () => {
    resetStore({
      classes: [cls('Rogue', 2), cls('Fighter', 3)],
      totalLevel: 5,
    });
    expect(store().getClassDisplayString()).toBe(
      'Fighter 3 / Rogue 2 (Level 5)'
    );
  });

  it('takes the total from totalLevel, not the sum of class levels', () => {
    // Characterization: a stale totalLevel wins over the class levels
    // (getCharacterTotalLevel prefers the stored field).
    resetStore({
      classes: [cls('Rogue', 2), cls('Fighter', 3)],
      totalLevel: 9,
    });
    expect(store().getClassDisplayString()).toBe(
      'Fighter 3 / Rogue 2 (Level 9)'
    );
  });

  it('does not reorder the stored classes', () => {
    resetStore({ classes: [cls('Rogue', 2), cls('Fighter', 3)] });
    store().getClassDisplayString();
    expect(char().classes?.map(c => c.className)).toEqual(['Rogue', 'Fighter']);
  });
});

describe('resetHalfHitDice', () => {
  it('restores half of the USED dice in each pool, rounded down', () => {
    // Characterization: this restores floor(used / 2). The 5e long-rest rule
    // restores up to half of the pool's MAX; a d10 pool with max 10 and 5
    // used would regain all 5 under the rule, but regains only 2 here.
    resetStore({
      hitDicePools: {
        d10: { max: 10, used: 5 },
        d8: { max: 4, used: 4 },
      },
    });
    resetHalfHitDice();
    expect(char().hitDicePools).toEqual({
      d10: { max: 10, used: 3 },
      d8: { max: 4, used: 2 },
    });
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('restores nothing from a pool with a single used die', () => {
    resetStore({ hitDicePools: { d6: { max: 3, used: 1 } } });
    resetHalfHitDice();
    expect(char().hitDicePools).toEqual({ d6: { max: 3, used: 1 } });
  });

  it('handles a character with no pools and still writes', () => {
    resetStore({ hitDicePools: {} });
    resetHalfHitDice();
    expect(char().hitDicePools).toEqual({});
    expect(char().revision).toBe(4);
  });

  it('leaves hit points and other state alone', () => {
    resetStore({
      hitDicePools: { d10: { max: 5, used: 4 } },
      hitPoints: {
        current: 10,
        max: 44,
        temporary: 3,
        calculationMode: 'auto',
      },
    });
    const hp = char().hitPoints;
    resetHalfHitDice();
    expect(char().hitPoints).toBe(hp);
  });
});
