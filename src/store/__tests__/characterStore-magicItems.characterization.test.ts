// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ChargePool,
  MagicItem,
  MagicItemCharge,
} from '@/types/character';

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
const item = (id: string) => char().magicItems.find(i => i.id === id)!;

const charge = (
  o: Partial<MagicItemCharge> & { id: string }
): MagicItemCharge => ({
  name: 'Teleport',
  maxCharges: 3,
  usedCharges: 0,
  restType: 'dawn',
  ...o,
});

const pool = (o: Partial<ChargePool> = {}): ChargePool => ({
  maxCharges: 10,
  usedCharges: 4,
  rechargeType: 'dawn',
  rechargeAmount: '1d6+4',
  abilities: [
    { id: 'cheap', name: 'Magic Missile', cost: 1 },
    { id: 'big', name: 'Cone of Cold', cost: 5 },
  ],
  ...o,
});

const makeItem = (o: Partial<MagicItem> & { id: string }): MagicItem => ({
  name: 'Staff of Frost',
  category: 'staff',
  rarity: 'very rare',
  description: '',
  properties: [],
  requiresAttunement: true,
  isAttuned: true,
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

describe('setMagicItemChargeUsed', () => {
  beforeEach(() =>
    resetStore({
      magicItems: [
        makeItem({
          id: 'm1',
          charges: [charge({ id: 'c1' }), charge({ id: 'c2', usedCharges: 2 })],
        }),
        makeItem({ id: 'm2', charges: [charge({ id: 'c1' })] }),
      ],
    })
  );

  it('sets the used count on one charge and stamps the item', () => {
    store().setMagicItemChargeUsed('m1', 'c1', 1);
    expect(item('m1').charges).toEqual([
      charge({ id: 'c1', usedCharges: 1 }),
      charge({ id: 'c2', usedCharges: 2 }),
    ]);
    expect(item('m1').updatedAt).toBe(NOW_ISO);
    expect(item('m2').updatedAt).toBe(STAMP);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('clamps to the range 0..max', () => {
    store().setMagicItemChargeUsed('m1', 'c1', 8);
    expect(item('m1').charges![0].usedCharges).toBe(3);
    store().setMagicItemChargeUsed('m1', 'c1', -1);
    expect(item('m1').charges![0].usedCharges).toBe(0);
  });

  it('clamps to a proficiency-scaled max taken from character.level', () => {
    // Level 9 -> proficiency +4, multiplier 1 -> max 4.
    resetStore({
      level: 9,
      magicItems: [
        makeItem({
          id: 'm1',
          charges: [charge({ id: 'c1', scaleWithProficiency: true })],
        }),
      ],
    });
    store().setMagicItemChargeUsed('m1', 'c1', 9);
    expect(item('m1').charges![0].usedCharges).toBe(4);
  });

  it('skips items without charges', () => {
    resetStore({ magicItems: [makeItem({ id: 'm1' })] });
    const m1 = item('m1');
    store().setMagicItemChargeUsed('m1', 'c1', 1);
    expect(item('m1')).toBe(m1);
  });
});

describe('expendChargePoolAbility', () => {
  beforeEach(() =>
    resetStore({
      magicItems: [
        makeItem({ id: 'm1', chargePool: pool() }),
        makeItem({ id: 'm2', chargePool: pool() }),
      ],
    })
  );

  it('adds the ability cost and stamps the item', () => {
    store().expendChargePoolAbility('m1', 'big');
    expect(item('m1').chargePool).toEqual(pool({ usedCharges: 9 }));
    expect(item('m1').updatedAt).toBe(NOW_ISO);
    expect(item('m2').chargePool!.usedCharges).toBe(4);
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('allows spending exactly the remaining charges', () => {
    resetStore({
      magicItems: [
        makeItem({ id: 'm1', chargePool: pool({ usedCharges: 5 }) }),
      ],
    });
    store().expendChargePoolAbility('m1', 'big');
    expect(item('m1').chargePool!.usedCharges).toBe(10);
  });

  it('refuses an ability that costs more than is left', () => {
    resetStore({
      magicItems: [
        makeItem({ id: 'm1', chargePool: pool({ usedCharges: 6 }) }),
      ],
    });
    store().expendChargePoolAbility('m1', 'big');
    expect(item('m1').chargePool!.usedCharges).toBe(6);
    expect(item('m1').updatedAt).toBe(STAMP);
    // Characterization: the refused spend still bumps the revision and
    // marks the sheet unsaved.
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('ignores an unknown ability id', () => {
    store().expendChargePoolAbility('m1', 'missing');
    expect(item('m1').chargePool!.usedCharges).toBe(4);
    expect(item('m1').updatedAt).toBe(STAMP);
  });
});

describe('restoreChargePool', () => {
  beforeEach(() =>
    resetStore({
      magicItems: [
        makeItem({ id: 'm1', chargePool: pool({ usedCharges: 8 }) }),
        makeItem({ id: 'm2' }),
      ],
    })
  );

  it('subtracts the amount from used charges and stamps the item', () => {
    store().restoreChargePool('m1', 3);
    expect(item('m1').chargePool!.usedCharges).toBe(5);
    expect(item('m1').updatedAt).toBe(NOW_ISO);
    expect(char().revision).toBe(4);
    expect(store().saveStatus).toBe('saving');
  });

  it('floors used charges at 0', () => {
    store().restoreChargePool('m1', 20);
    expect(item('m1').chargePool!.usedCharges).toBe(0);
  });

  it('adds charges back for a negative amount without capping at max', () => {
    // Characterization: a negative restore can push used past maxCharges
    // (8 - -5 = 13 with a max of 10).
    store().restoreChargePool('m1', -5);
    expect(item('m1').chargePool!.usedCharges).toBe(13);
  });

  it('skips items without a charge pool', () => {
    const m2 = item('m2');
    store().restoreChargePool('m2', 1);
    expect(item('m2')).toBe(m2);
  });
});

describe('setChargePoolUsed', () => {
  beforeEach(() =>
    resetStore({
      magicItems: [
        makeItem({ id: 'm1', chargePool: pool() }),
        makeItem({ id: 'm2', chargePool: pool() }),
      ],
    })
  );

  it('sets used charges directly and stamps the item', () => {
    store().setChargePoolUsed('m1', 7);
    expect(item('m1').chargePool).toEqual(pool({ usedCharges: 7 }));
    expect(item('m1').updatedAt).toBe(NOW_ISO);
    expect(item('m2').chargePool!.usedCharges).toBe(4);
    expect(char().revision).toBe(4);
  });

  it('clamps to the range 0..maxCharges', () => {
    store().setChargePoolUsed('m1', 11);
    expect(item('m1').chargePool!.usedCharges).toBe(10);
    store().setChargePoolUsed('m1', -2);
    expect(item('m1').chargePool!.usedCharges).toBe(0);
  });

  it('changes no item for an unknown id but still writes', () => {
    const items = char().magicItems;
    store().setChargePoolUsed('missing', 1);
    expect(char().magicItems).toEqual(items);
    expect(char().revision).toBe(4);
  });
});
