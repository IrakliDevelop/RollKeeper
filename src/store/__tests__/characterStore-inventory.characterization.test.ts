// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, InventoryItem } from '@/types/character';

const NOW = new Date('2026-03-04T05:06:07.000Z');
const NOW_ISO = NOW.toISOString();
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

const inv = (id: string): InventoryItem => ({
  id,
  name: `Item ${id}`,
  category: 'misc',
  quantity: 1,
  tags: [],
  createdAt: STAMP,
  updatedAt: STAMP,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('reorderInventoryItems', () => {
  beforeEach(() =>
    resetStore({ inventoryItems: [inv('a'), inv('b'), inv('c')] })
  );

  it('moves the item at sourceIndex to destinationIndex', () => {
    store().reorderInventoryItems(0, 2);
    expect(char().inventoryItems.map(i => i.id)).toEqual(['b', 'c', 'a']);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('re-stamps updatedAt on every item, moved or not', () => {
    store().reorderInventoryItems(2, 0);
    expect(char().inventoryItems.map(i => i.id)).toEqual(['c', 'a', 'b']);
    expect(char().inventoryItems.map(i => i.updatedAt)).toEqual([
      NOW_ISO,
      NOW_ISO,
      NOW_ISO,
    ]);
    expect(char().inventoryItems[0].createdAt).toBe(STAMP);
  });

  it('still re-stamps everything when source and destination are equal', () => {
    // Characterization: unlike the id-based reorders, a same-index move is
    // not treated as a no-op.
    store().reorderInventoryItems(1, 1);
    expect(char().inventoryItems.map(i => i.id)).toEqual(['a', 'b', 'c']);
    expect(char().inventoryItems[1].updatedAt).toBe(NOW_ISO);
    expect(char().revision).toBe(4);
  });

  it('inserts a phantom item when sourceIndex is out of range', () => {
    // Characterization: looks like a bug. splice() returns no element for an
    // out-of-range index, so `undefined` is inserted and then spread into an
    // object that has only `updatedAt`.
    store().reorderInventoryItems(10, 0);
    expect(char().inventoryItems).toHaveLength(4);
    expect(char().inventoryItems[0]).toEqual({ updatedAt: NOW_ISO });
    expect(
      char()
        .inventoryItems.slice(1)
        .map(i => i.id)
    ).toEqual(['a', 'b', 'c']);
  });

  it('leaves weapons, magic items and armour alone', () => {
    const { weapons, magicItems, armorItems } = char();
    store().reorderInventoryItems(0, 1);
    expect(char().weapons).toBe(weapons);
    expect(char().magicItems).toBe(magicItems);
    expect(char().armorItems).toBe(armorItems);
  });
});

describe('updateAttunementSlots', () => {
  it('sets the max and keeps the used count', () => {
    resetStore({ attunementSlots: { max: 3, used: 2 } });
    store().updateAttunementSlots(5);
    expect(char().attunementSlots).toEqual({ max: 5, used: 2 });
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('accepts a max below the used count without clamping either value', () => {
    // Characterization: lowering the max below the slots in use leaves the
    // character over-attuned; nothing is clamped.
    resetStore({ attunementSlots: { max: 3, used: 3 } });
    store().updateAttunementSlots(1);
    expect(char().attunementSlots).toEqual({ max: 1, used: 3 });
  });

  it('accepts 0 and negative values as-is', () => {
    store().updateAttunementSlots(0);
    expect(char().attunementSlots.max).toBe(0);
    store().updateAttunementSlots(-2);
    expect(char().attunementSlots.max).toBe(-2);
  });

  it('does not touch attunement on magic items', () => {
    const magicItems = char().magicItems;
    store().updateAttunementSlots(4);
    expect(char().magicItems).toBe(magicItems);
  });
});
