import { describe, expect, it } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import { calculateMagicItemChargeMax } from '@/utils/calculations';
import type {
  CharacterState,
  ChargePool,
  MagicItem,
  Weapon,
} from '@/types/character';
import type { RuleEnv } from '@/domain/character/env';
import { setChargeUsed } from '@/domain/character/charges';
import * as weaponRules from '@/domain/character/weaponCharges';
import * as magicItemRules from '@/domain/character/magicItemCharges';

const OLD = '2026-01-01T00:00:00.000Z';
const NOW = '2026-06-01T12:00:00.000Z';
const env: RuleEnv = { now: NOW, newId: () => 'new-id' };

interface ChargeFixture {
  id: string;
  charges?: Array<{
    id: string;
    name: string;
    maxCharges: number;
    usedCharges: number;
    restType: 'short' | 'long' | 'dawn';
    scaleWithProficiency?: boolean;
    proficiencyMultiplier?: number;
  }>;
  chargePool?: ChargePool;
}

type Rule<A> = (c: CharacterState, args: A, env: RuleEnv) => CharacterState;

// One configuration per collection: how to build a character holding the
// items, how to read them back, and the rules under test with shared args.
interface Config {
  name: string;
  build: (items: ChargeFixture[], level?: number) => CharacterState;
  items: (c: CharacterState) => ChargeFixture[];
  expend: Rule<{ itemId: string; chargeId: string }>;
  restore: Rule<{ itemId: string; chargeId: string }>;
  set: Rule<{ itemId: string; chargeId: string; usedCount: number }>;
  expendPool: Rule<{ itemId: string; abilityId: string }>;
  restorePool: Rule<{ itemId: string; amount: number }>;
  setPool: Rule<{ itemId: string; usedCount: number }>;
}

function asItems<T>(items: ChargeFixture[]): T[] {
  return items.map(item => ({
    name: item.id,
    createdAt: OLD,
    updatedAt: OLD,
    ...item,
  })) as unknown as T[];
}

const weaponConfig: Config = {
  name: 'weapons',
  build: (items, level = 1) =>
    makeCharacter({ level, weapons: asItems<Weapon>(items) }),
  items: c => c.weapons as unknown as ChargeFixture[],
  expend: (c, { itemId, chargeId }, e) =>
    weaponRules.expendWeaponCharge(c, { weaponId: itemId, chargeId }, e),
  restore: (c, { itemId, chargeId }, e) =>
    weaponRules.restoreWeaponCharge(c, { weaponId: itemId, chargeId }, e),
  set: (c, { itemId, ...rest }, e) =>
    weaponRules.setWeaponChargeUsed(c, { weaponId: itemId, ...rest }, e),
  expendPool: (c, { itemId, abilityId }, e) =>
    weaponRules.expendWeaponChargePoolAbility(
      c,
      { weaponId: itemId, abilityId },
      e
    ),
  restorePool: (c, { itemId, amount }, e) =>
    weaponRules.restoreWeaponChargePool(c, { weaponId: itemId, amount }, e),
  setPool: (c, { itemId, usedCount }, e) =>
    weaponRules.setWeaponChargePoolUsed(c, { weaponId: itemId, usedCount }, e),
};

const magicItemConfig: Config = {
  name: 'magic items',
  build: (items, level = 1) =>
    makeCharacter({ level, magicItems: asItems<MagicItem>(items) }),
  items: c => c.magicItems as unknown as ChargeFixture[],
  expend: magicItemRules.expendMagicItemCharge,
  restore: magicItemRules.restoreMagicItemCharge,
  // Magic items have no store action for this; the generic rule is called
  // with the magic item calculator.
  set: (c, { itemId, chargeId, usedCount }, e) => ({
    ...c,
    magicItems: setChargeUsed(c.magicItems, {
      itemId,
      chargeId,
      usedCount,
      characterLevel: c.level,
      maxCharges: calculateMagicItemChargeMax,
      now: e.now,
    }),
  }),
  expendPool: magicItemRules.expendChargePoolAbility,
  restorePool: magicItemRules.restoreChargePool,
  setPool: magicItemRules.setChargePoolUsed,
};

const charged: ChargeFixture = {
  id: 'charged',
  charges: [
    {
      id: 'full',
      name: 'Full',
      maxCharges: 2,
      usedCharges: 2,
      restType: 'long',
    },
    {
      id: 'empty',
      name: 'Empty',
      maxCharges: 3,
      usedCharges: 0,
      restType: 'long',
    },
    {
      id: 'scaled',
      name: 'Scaled',
      maxCharges: 1,
      usedCharges: 0,
      restType: 'short',
      scaleWithProficiency: true,
      proficiencyMultiplier: 2,
    },
  ],
};

const pooled: ChargeFixture = {
  id: 'pooled',
  chargePool: {
    maxCharges: 10,
    usedCharges: 4,
    rechargeType: 'dawn',
    abilities: [
      { id: 'cheap', name: 'Cheap', cost: 1 },
      { id: 'pricey', name: 'Pricey', cost: 7 },
      { id: 'exact', name: 'Exact', cost: 6 },
    ],
  },
};

const plain: ChargeFixture = { id: 'plain' };

describe.each([weaponConfig, magicItemConfig])('$name charges', config => {
  const build = (level?: number) =>
    config.build([charged, pooled, plain], level);
  const find = (c: CharacterState, id: string) =>
    config.items(c).find(item => item.id === id)!;
  const charge = (c: CharacterState, chargeId: string) =>
    find(c, 'charged').charges!.find(ch => ch.id === chargeId)!;

  describe('per-charge counters', () => {
    it('expends one charge and stamps the item', () => {
      const next = config.expend(
        build(),
        { itemId: 'charged', chargeId: 'empty' },
        env
      );
      expect(charge(next, 'empty').usedCharges).toBe(1);
      expect(find(next, 'charged')).toMatchObject({ updatedAt: NOW });
    });

    it('does not expend past the maximum, but still rebuilds the item', () => {
      const before = build();
      const next = config.expend(
        before,
        { itemId: 'charged', chargeId: 'full' },
        env
      );
      expect(charge(next, 'full')).toBe(charge(before, 'full'));
      expect(find(next, 'charged')).not.toBe(find(before, 'charged'));
      expect(find(next, 'charged')).toMatchObject({ updatedAt: NOW });
    });

    it('restores one charge', () => {
      const next = config.restore(
        build(),
        { itemId: 'charged', chargeId: 'full' },
        env
      );
      expect(charge(next, 'full').usedCharges).toBe(1);
    });

    it('does not restore below zero', () => {
      const before = build();
      const next = config.restore(
        before,
        { itemId: 'charged', chargeId: 'empty' },
        env
      );
      expect(charge(next, 'empty')).toBe(charge(before, 'empty'));
      expect(find(next, 'charged')).toMatchObject({ updatedAt: NOW });
    });

    it('clamps a set count to the maximum and to zero', () => {
      const high = config.set(
        build(),
        { itemId: 'charged', chargeId: 'empty', usedCount: 99 },
        env
      );
      expect(charge(high, 'empty').usedCharges).toBe(3);
      const low = config.set(
        build(),
        { itemId: 'charged', chargeId: 'full', usedCount: -5 },
        env
      );
      expect(charge(low, 'full').usedCharges).toBe(0);
      const mid = config.set(
        build(),
        { itemId: 'charged', chargeId: 'empty', usedCount: 2 },
        env
      );
      expect(charge(mid, 'empty').usedCharges).toBe(2);
    });

    it('scales the maximum with the character level', () => {
      // Level 1: proficiency 2 x2 = 4. Level 17: proficiency 6 x2 = 12.
      const low = config.set(
        build(1),
        { itemId: 'charged', chargeId: 'scaled', usedCount: 99 },
        env
      );
      expect(charge(low, 'scaled').usedCharges).toBe(4);
      const high = config.set(
        build(17),
        { itemId: 'charged', chargeId: 'scaled', usedCount: 99 },
        env
      );
      expect(charge(high, 'scaled').usedCharges).toBe(12);

      let atMax = config.set(
        build(1),
        { itemId: 'charged', chargeId: 'scaled', usedCount: 4 },
        env
      );
      atMax = config.expend(
        atMax,
        { itemId: 'charged', chargeId: 'scaled' },
        env
      );
      expect(charge(atMax, 'scaled').usedCharges).toBe(4);
    });

    it('leaves the list unchanged for an unknown item id, in a new array', () => {
      const before = build();
      const next = config.expend(
        before,
        { itemId: 'nope', chargeId: 'empty' },
        env
      );
      expect(next).not.toBe(before);
      expect(config.items(next)).not.toBe(config.items(before));
      config
        .items(before)
        .forEach((item, i) => expect(config.items(next)[i]).toBe(item));
    });

    it('still stamps the item for an unknown charge id', () => {
      const before = build();
      const next = config.restore(
        before,
        { itemId: 'charged', chargeId: 'nope' },
        env
      );
      const item = find(next, 'charged');
      expect(item).toMatchObject({ updatedAt: NOW });
      item.charges!.forEach((ch, i) =>
        expect(ch).toBe(find(before, 'charged').charges![i])
      );
    });

    it('leaves an item without charges untouched', () => {
      const before = build();
      const next = config.expend(
        before,
        { itemId: 'plain', chargeId: 'x' },
        env
      );
      expect(find(next, 'plain')).toBe(find(before, 'plain'));
      const pool = config.set(
        before,
        { itemId: 'pooled', chargeId: 'x', usedCount: 1 },
        env
      );
      expect(find(pool, 'pooled')).toBe(find(before, 'pooled'));
    });

    it('keeps untouched items by reference', () => {
      const before = build();
      const next = config.expend(
        before,
        { itemId: 'charged', chargeId: 'empty' },
        env
      );
      expect(find(next, 'pooled')).toBe(find(before, 'pooled'));
      expect(find(next, 'plain')).toBe(find(before, 'plain'));
      expect(charge(next, 'full')).toBe(charge(before, 'full'));
    });
  });

  describe('charge pool', () => {
    const pool = (c: CharacterState) => find(c, 'pooled').chargePool!;

    it('spends an ability cost and stamps the item', () => {
      const next = config.expendPool(
        build(),
        { itemId: 'pooled', abilityId: 'cheap' },
        env
      );
      expect(pool(next).usedCharges).toBe(5);
      expect(find(next, 'pooled')).toMatchObject({ updatedAt: NOW });
    });

    it('spends a cost equal to the remaining charges', () => {
      const next = config.expendPool(
        build(),
        { itemId: 'pooled', abilityId: 'exact' },
        env
      );
      expect(pool(next).usedCharges).toBe(10);
    });

    it('leaves the item untouched when the cost exceeds what is left', () => {
      const before = build();
      const next = config.expendPool(
        before,
        { itemId: 'pooled', abilityId: 'pricey' },
        env
      );
      expect(find(next, 'pooled')).toBe(find(before, 'pooled'));
      expect(next).not.toBe(before);
    });

    it('leaves the item untouched for an unknown ability id', () => {
      const before = build();
      const next = config.expendPool(
        before,
        { itemId: 'pooled', abilityId: 'nope' },
        env
      );
      expect(find(next, 'pooled')).toBe(find(before, 'pooled'));
    });

    it('leaves items without a pool or an unknown id untouched', () => {
      const before = build();
      const a = config.expendPool(
        before,
        { itemId: 'plain', abilityId: 'cheap' },
        env
      );
      const b = config.restorePool(
        before,
        { itemId: 'charged', amount: 1 },
        env
      );
      const c = config.setPool(before, { itemId: 'nope', usedCount: 1 }, env);
      for (const next of [a, b, c]) {
        config
          .items(before)
          .forEach((item, i) => expect(config.items(next)[i]).toBe(item));
      }
    });

    it('restores the pool, never below zero', () => {
      const some = config.restorePool(
        build(),
        { itemId: 'pooled', amount: 3 },
        env
      );
      expect(pool(some).usedCharges).toBe(1);
      const tooMuch = config.restorePool(
        build(),
        { itemId: 'pooled', amount: 9 },
        env
      );
      expect(pool(tooMuch).usedCharges).toBe(0);
      expect(find(tooMuch, 'pooled')).toMatchObject({ updatedAt: NOW });
    });

    it('clamps a set pool count both ways', () => {
      const high = config.setPool(
        build(),
        { itemId: 'pooled', usedCount: 50 },
        env
      );
      expect(pool(high).usedCharges).toBe(10);
      const low = config.setPool(
        build(),
        { itemId: 'pooled', usedCount: -2 },
        env
      );
      expect(pool(low).usedCharges).toBe(0);
    });

    it('keeps untouched items by reference', () => {
      const before = build();
      const next = config.setPool(
        before,
        { itemId: 'pooled', usedCount: 2 },
        env
      );
      expect(find(next, 'charged')).toBe(find(before, 'charged'));
      expect(find(next, 'plain')).toBe(find(before, 'plain'));
      expect(pool(next).abilities).toBe(pool(before).abilities);
    });
  });

  it('never mutates its input', () => {
    const before = build(5);
    const snapshot = structuredClone(before);
    const target = { itemId: 'charged', chargeId: 'empty' };
    config.expend(before, target, env);
    config.restore(before, { itemId: 'charged', chargeId: 'full' }, env);
    config.set(before, { ...target, usedCount: 2 }, env);
    config.expendPool(before, { itemId: 'pooled', abilityId: 'cheap' }, env);
    config.restorePool(before, { itemId: 'pooled', amount: 2 }, env);
    config.setPool(before, { itemId: 'pooled', usedCount: 9 }, env);
    expect(before).toEqual(snapshot);
  });
});

describe('pool cost check', () => {
  // 0.2 + 0.5 > 0.7 is false, 0.5 > 0.7 - 0.2 is true: the two checks only
  // part ways on fractional values, and each collection keeps its own.
  const fractional: ChargeFixture = {
    id: 'frac',
    chargePool: {
      maxCharges: 0.7,
      usedCharges: 0.2,
      rechargeType: 'dawn',
      abilities: [{ id: 'half', name: 'Half', cost: 0.5 }],
    },
  };

  it('weapons compare used + cost against the maximum', () => {
    const next = weaponConfig.expendPool(
      weaponConfig.build([fractional]),
      { itemId: 'frac', abilityId: 'half' },
      env
    );
    expect(next.weapons[0].chargePool!.usedCharges).toBe(0.2 + 0.5);
  });

  it('magic items compare the cost against what is left', () => {
    const before = magicItemConfig.build([fractional]);
    const next = magicItemConfig.expendPool(
      before,
      { itemId: 'frac', abilityId: 'half' },
      env
    );
    expect(next.magicItems[0]).toBe(before.magicItems[0]);
  });
});
