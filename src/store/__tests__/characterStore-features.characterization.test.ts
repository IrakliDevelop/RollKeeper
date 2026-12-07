// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ExtendedFeature,
  TrackableTrait,
} from '@/types/character';

const NOW = new Date('2026-03-04T05:06:07.000Z');
const STAMP = '2026-01-01T00:00:00.000Z';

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

const trait = (
  o: Partial<TrackableTrait> & { id: string }
): TrackableTrait => ({
  name: 'Second Wind',
  maxUses: 1,
  usedUses: 0,
  restType: 'short',
  createdAt: STAMP,
  updatedAt: STAMP,
  ...o,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('migrateTraitsToExtendedFeatures', () => {
  it('copies every trackable trait into extended features in order', () => {
    resetStore({
      trackableTraits: [
        trait({
          id: 't1',
          name: 'Second Wind',
          source: 'Fighter',
          usedUses: 1,
        }),
        trait({ id: 't2', name: 'Darkvision', maxUses: 0, source: '' }),
      ],
    });
    store().migrateTraitsToExtendedFeatures();
    expect(char().extendedFeatures).toEqual([
      {
        ...trait({ id: 't1', name: 'Second Wind', source: 'Fighter' }),
        usedUses: 1,
        sourceType: 'other',
        sourceDetail: 'Fighter',
        displayOrder: 0,
        isPassive: false,
      },
      {
        ...trait({ id: 't2', name: 'Darkvision', maxUses: 0, source: '' }),
        sourceType: 'other',
        // An empty source becomes undefined.
        sourceDetail: undefined,
        displayOrder: 1,
        isPassive: true,
      },
    ]);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('keeps the original traits and does not re-stamp timestamps', () => {
    const traits = [trait({ id: 't1' })];
    resetStore({ trackableTraits: traits });
    store().migrateTraitsToExtendedFeatures();
    expect(char().trackableTraits).toBe(traits);
    expect(char().extendedFeatures[0].updatedAt).toBe(STAMP);
  });

  it('overrides an existing isPassive flag from maxUses', () => {
    // Characterization: a trait already marked passive but with uses is
    // migrated as active, because isPassive is recomputed from maxUses.
    resetStore({
      trackableTraits: [trait({ id: 't1', maxUses: 2, isPassive: true })],
    });
    store().migrateTraitsToExtendedFeatures();
    expect(char().extendedFeatures[0].isPassive).toBe(false);
  });

  it('does nothing when there are no trackable traits', () => {
    const before = char();
    store().migrateTraitsToExtendedFeatures();
    expect(char()).toBe(before);
    expect(char().revision).toBe(3);
    expect(store().hasUnsavedChanges).toBe(false);
  });

  it('does nothing once any extended feature exists', () => {
    const existing: ExtendedFeature = {
      ...trait({ id: 'e1', name: 'Action Surge' }),
      sourceType: 'class',
      displayOrder: 0,
    };
    resetStore({
      trackableTraits: [trait({ id: 't1' })],
      extendedFeatures: [existing],
    });
    const before = char();
    store().migrateTraitsToExtendedFeatures();
    expect(char()).toBe(before);
    expect(char().extendedFeatures).toEqual([existing]);
    expect(store().hasUnsavedChanges).toBe(false);
  });

  it('runs when trackableTraits is present and extendedFeatures is missing', () => {
    resetStore({
      trackableTraits: [trait({ id: 't1' })],
      extendedFeatures: undefined as unknown as ExtendedFeature[],
    });
    store().migrateTraitsToExtendedFeatures();
    expect(char().extendedFeatures.map(f => f.id)).toEqual(['t1']);
  });
});
