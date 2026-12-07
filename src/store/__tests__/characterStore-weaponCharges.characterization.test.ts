// Characterization tests: they record what these store actions do today so
// the characterStore slice split cannot change behaviour unnoticed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ChargePool,
  Weapon,
  WeaponCharge,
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
const weapon = (id: string) => char().weapons.find(w => w.id === id)!;

const charge = (o: Partial<WeaponCharge> & { id: string }): WeaponCharge => ({
  name: 'Smite',
  maxCharges: 3,
  usedCharges: 0,
  restType: 'long',
  ...o,
});

const pool = (o: Partial<ChargePool> = {}): ChargePool => ({
  maxCharges: 7,
  usedCharges: 2,
  rechargeType: 'dawn',
  abilities: [
    { id: 'cheap', name: 'Spark', cost: 1 },
    { id: 'big', name: 'Fireball', cost: 3, isSpell: true, spellLevel: 3 },
  ],
  ...o,
});

const makeWeapon = (o: Partial<Weapon> & { id: string }): Weapon => ({
  name: 'Staff',
  category: 'magic',
  weaponType: ['melee'],
  damage: [{ dice: '1d6', type: 'bludgeoning', label: 'Bludgeoning' }],
  enhancementBonus: 0,
  properties: [],
  isEquipped: true,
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

describe('setWeaponChargeUsed', () => {
  beforeEach(() =>
    resetStore({
      weapons: [
        makeWeapon({
          id: 'w1',
          charges: [charge({ id: 'c1' }), charge({ id: 'c2', usedCharges: 1 })],
        }),
        makeWeapon({ id: 'w2', charges: [charge({ id: 'c1' })] }),
      ],
    })
  );

  it('sets the used count on one charge and stamps the weapon', () => {
    store().setWeaponChargeUsed('w1', 'c1', 2);
    expect(weapon('w1').charges).toEqual([
      charge({ id: 'c1', usedCharges: 2 }),
      charge({ id: 'c2', usedCharges: 1 }),
    ]);
    expect(weapon('w1').updatedAt).toBe(NOW_ISO);
    expect(store().hasUnsavedChanges).toBe(true);
    expect(store().saveStatus).toBe('saving');
    expect(char().revision).toBe(4);
  });

  it('clamps to the range 0..max', () => {
    store().setWeaponChargeUsed('w1', 'c1', 99);
    expect(weapon('w1').charges![0].usedCharges).toBe(3);
    store().setWeaponChargeUsed('w1', 'c1', -4);
    expect(weapon('w1').charges![0].usedCharges).toBe(0);
  });

  it('clamps to a proficiency-scaled max taken from character.level', () => {
    // Level 5 -> proficiency +3, multiplier 2 -> max 6.
    resetStore({
      level: 5,
      weapons: [
        makeWeapon({
          id: 'w1',
          charges: [
            charge({
              id: 'c1',
              maxCharges: 1,
              scaleWithProficiency: true,
              proficiencyMultiplier: 2,
            }),
          ],
        }),
      ],
    });
    store().setWeaponChargeUsed('w1', 'c1', 10);
    expect(weapon('w1').charges![0].usedCharges).toBe(6);
  });

  it('leaves other weapons untouched', () => {
    const w2 = weapon('w2');
    store().setWeaponChargeUsed('w1', 'c1', 1);
    expect(weapon('w2')).toBe(w2);
  });

  it('re-stamps the weapon even when the charge id does not exist', () => {
    // Characterization: an unknown charge id leaves every charge as-is but
    // still bumps the weapon's updatedAt and the revision.
    store().setWeaponChargeUsed('w1', 'missing', 2);
    expect(weapon('w1').charges!.map(c => c.usedCharges)).toEqual([0, 1]);
    expect(weapon('w1').updatedAt).toBe(NOW_ISO);
    expect(char().revision).toBe(4);
  });
});

describe('expendWeaponChargePoolAbility', () => {
  beforeEach(() =>
    resetStore({
      weapons: [
        makeWeapon({ id: 'w1', chargePool: pool() }),
        makeWeapon({ id: 'w2', chargePool: pool() }),
      ],
    })
  );

  it('adds the ability cost to the pool and stamps the weapon', () => {
    store().expendWeaponChargePoolAbility('w1', 'big');
    expect(weapon('w1').chargePool).toEqual(pool({ usedCharges: 5 }));
    expect(weapon('w1').updatedAt).toBe(NOW_ISO);
    expect(weapon('w2').chargePool!.usedCharges).toBe(2);
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('allows spending down to exactly 0 remaining', () => {
    resetStore({
      weapons: [makeWeapon({ id: 'w1', chargePool: pool({ usedCharges: 4 }) })],
    });
    store().expendWeaponChargePoolAbility('w1', 'big');
    expect(weapon('w1').chargePool!.usedCharges).toBe(7);
  });

  it('refuses an ability that costs more than is left', () => {
    resetStore({
      weapons: [makeWeapon({ id: 'w1', chargePool: pool({ usedCharges: 5 }) })],
    });
    store().expendWeaponChargePoolAbility('w1', 'big');
    expect(weapon('w1').chargePool!.usedCharges).toBe(5);
    expect(weapon('w1').updatedAt).toBe(STAMP);
    // Characterization: the refused spend still writes the character, bumps
    // the revision and marks the sheet unsaved.
    expect(char().revision).toBe(4);
    expect(store().hasUnsavedChanges).toBe(true);
  });

  it('ignores an unknown ability id', () => {
    store().expendWeaponChargePoolAbility('w1', 'missing');
    expect(weapon('w1').chargePool!.usedCharges).toBe(2);
    expect(weapon('w1').updatedAt).toBe(STAMP);
  });
});

describe('restoreWeaponChargePool', () => {
  beforeEach(() =>
    resetStore({
      weapons: [
        makeWeapon({ id: 'w1', chargePool: pool({ usedCharges: 5 }) }),
        makeWeapon({ id: 'w2', charges: [charge({ id: 'c1' })] }),
      ],
    })
  );

  it('subtracts the amount from used charges and stamps the weapon', () => {
    store().restoreWeaponChargePool('w1', 2);
    expect(weapon('w1').chargePool!.usedCharges).toBe(3);
    expect(weapon('w1').updatedAt).toBe(NOW_ISO);
    expect(char().revision).toBe(4);
    expect(store().saveStatus).toBe('saving');
  });

  it('floors used charges at 0', () => {
    store().restoreWeaponChargePool('w1', 50);
    expect(weapon('w1').chargePool!.usedCharges).toBe(0);
  });

  it('adds charges back for a negative amount without capping at max', () => {
    // Characterization: a negative restore spends charges and can push used
    // past maxCharges (5 - -10 = 15 with a max of 7).
    store().restoreWeaponChargePool('w1', -10);
    expect(weapon('w1').chargePool!.usedCharges).toBe(15);
  });

  it('skips weapons without a charge pool', () => {
    const w2 = weapon('w2');
    store().restoreWeaponChargePool('w2', 1);
    expect(weapon('w2')).toBe(w2);
  });
});

describe('setWeaponChargePoolUsed', () => {
  beforeEach(() =>
    resetStore({
      weapons: [
        makeWeapon({ id: 'w1', chargePool: pool() }),
        makeWeapon({ id: 'w2', chargePool: pool() }),
      ],
    })
  );

  it('sets used charges directly and stamps the weapon', () => {
    store().setWeaponChargePoolUsed('w1', 6);
    expect(weapon('w1').chargePool).toEqual(pool({ usedCharges: 6 }));
    expect(weapon('w1').updatedAt).toBe(NOW_ISO);
    expect(weapon('w2').chargePool!.usedCharges).toBe(2);
    expect(char().revision).toBe(4);
  });

  it('clamps to the range 0..maxCharges', () => {
    store().setWeaponChargePoolUsed('w1', 100);
    expect(weapon('w1').chargePool!.usedCharges).toBe(7);
    store().setWeaponChargePoolUsed('w1', -3);
    expect(weapon('w1').chargePool!.usedCharges).toBe(0);
  });

  it('changes no weapon for an unknown weapon id but still writes', () => {
    const weapons = char().weapons;
    store().setWeaponChargePoolUsed('missing', 1);
    expect(char().weapons).toEqual(weapons);
    expect(char().revision).toBe(4);
  });
});
