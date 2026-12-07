// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter, makeWizard } from '@/utils/__tests__/test-utils';
import type { CharacterState } from '@/types/character';
import type { ProcessedSpell, SpellbookState } from '@/types/spells';

const NOW = new Date('2026-03-04T05:06:07.000Z');

function resetStore(overrides: Partial<CharacterState> = {}) {
  useCharacterStore.setState({
    character: makeCharacter({ ...makeWizard(), revision: 3, ...overrides }),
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

function makeTestSpell(
  overrides: Partial<ProcessedSpell> = {}
): ProcessedSpell {
  return {
    id: 'custom-fireball',
    name: 'Fireball',
    level: 3,
    school: 'E',
    schoolName: 'Evocation',
    source: 'PHB',
    isRitual: false,
    concentration: false,
    castingTime: '1 action',
    range: '150 feet',
    components: { verbal: true, somatic: true, material: false },
    duration: 'Instantaneous',
    description: 'A bright streak flashes from your finger.',
    classes: ['wizard'],
    tags: ['damage'],
    isCantrip: false,
    isSrd: true,
    ...overrides,
  };
}

const SETTINGS: SpellbookState['spellbookSettings'] = {
  showOnlyClassSpells: true,
  showOnlyKnownSpells: false,
  preferredSources: ['PHB'],
  spellbookName: 'Grimoire',
  theme: 'arcane',
};

const spellbookWith = (customSpells: ProcessedSpell[]): SpellbookState => ({
  knownSpells: ['custom-a'],
  preparedSpells: ['custom-a'],
  favoriteSpells: ['custom-a'],
  customSpells,
  spellbookSettings: SETTINGS,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('isConcentratingOn', () => {
  it('is true for the spell currently being concentrated on', () => {
    resetStore({
      concentration: { isConcentrating: true, spellName: 'Bless' },
    });
    expect(store().isConcentratingOn('Bless')).toBe(true);
  });

  it('is false for a different spell name, including a case mismatch', () => {
    resetStore({
      concentration: { isConcentrating: true, spellName: 'Bless' },
    });
    expect(store().isConcentratingOn('Haste')).toBe(false);
    expect(store().isConcentratingOn('bless')).toBe(false);
  });

  it('is false when not concentrating, even if a stale name is left behind', () => {
    resetStore({
      concentration: { isConcentrating: false, spellName: 'Bless' },
    });
    expect(store().isConcentratingOn('Bless')).toBe(false);
  });

  it('does not write to the store', () => {
    resetStore({
      concentration: { isConcentrating: true, spellName: 'Bless' },
    });
    const before = char();
    store().isConcentratingOn('Bless');
    expect(char()).toBe(before);
    expect(store().hasUnsavedChanges).toBe(false);
  });
});

describe('removeCustomSpell', () => {
  it('removes the custom spell with the given id', () => {
    const a = makeTestSpell({ id: 'custom-a', name: 'A' });
    const b = makeTestSpell({ id: 'custom-b', name: 'B' });
    resetStore({ spellbook: spellbookWith([a, b]) });
    store().removeCustomSpell('custom-a');
    expect(char().spellbook.customSpells).toEqual([b]);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('leaves known, prepared and favourite ids pointing at the removed spell', () => {
    // Characterization: removing a custom spell does not clean up the id
    // lists, so a dangling 'custom-a' stays known/prepared/favourited.
    resetStore({
      spellbook: spellbookWith([makeTestSpell({ id: 'custom-a' })]),
    });
    store().removeCustomSpell('custom-a');
    expect(char().spellbook.knownSpells).toEqual(['custom-a']);
    expect(char().spellbook.preparedSpells).toEqual(['custom-a']);
    expect(char().spellbook.favoriteSpells).toEqual(['custom-a']);
    expect(char().spellbook.spellbookSettings).toEqual(SETTINGS);
  });

  it('keeps the list unchanged for an unknown id but still writes', () => {
    const a = makeTestSpell({ id: 'custom-a' });
    resetStore({ spellbook: spellbookWith([a]) });
    store().removeCustomSpell('missing');
    expect(char().spellbook.customSpells).toEqual([a]);
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('turns a missing customSpells list into an empty array', () => {
    resetStore({
      spellbook: {
        ...spellbookWith([]),
        customSpells: undefined as unknown as ProcessedSpell[],
      },
    });
    store().removeCustomSpell('custom-a');
    expect(char().spellbook.customSpells).toEqual([]);
  });

  it('does not touch the legacy spells list', () => {
    resetStore({
      spellbook: spellbookWith([makeTestSpell({ id: 'custom-a' })]),
    });
    const spellsBefore = char().spells;
    store().removeCustomSpell('custom-a');
    expect(char().spells).toBe(spellsBefore);
  });
});
