import { describe, expect, it } from 'vitest';

import {
  addTempHp,
  applyDamage,
  applyHealing,
} from '@/domain/encounter/hitPoints';
import type { EncounterEntity } from '@/types/encounter';
import { makeEntity } from './fixtures';

describe('applyDamage', () => {
  it('takes damage off hit points when there is no temp HP', () => {
    const next = applyDamage(makeEntity({ currentHp: 10 }), 4);
    expect(next).toMatchObject({ currentHp: 6, tempHp: 0 });
  });

  it('lets temp HP absorb all of a smaller hit', () => {
    const next = applyDamage(makeEntity({ currentHp: 10, tempHp: 5 }), 3);
    expect(next).toMatchObject({ currentHp: 10, tempHp: 2 });
  });

  it('spills damage past temp HP onto hit points', () => {
    const next = applyDamage(makeEntity({ currentHp: 10, tempHp: 5 }), 8);
    expect(next).toMatchObject({ currentHp: 7, tempHp: 0 });
  });

  it('clamps hit points at 0 on overkill', () => {
    const next = applyDamage(makeEntity({ currentHp: 10 }), 50);
    expect(next.currentHp).toBe(0);
  });

  it('leaves death saves alone on a plain monster', () => {
    const deathSaves = { successes: 1, failures: 1, isStabilized: false };
    const entity = makeEntity({ currentHp: 3, deathSaves });
    expect(applyDamage(entity, 5).deathSaves).toBe(deathSaves);
  });

  it('starts fresh death saves when an NPC drops to 0', () => {
    const next = applyDamage(makeEntity({ type: 'npc', currentHp: 3 }), 5);
    expect(next.deathSaves).toEqual({
      successes: 0,
      failures: 0,
      isStabilized: false,
    });
  });

  it('kills an NPC outright when the excess reaches max HP', () => {
    const next = applyDamage(
      makeEntity({ type: 'npc', currentHp: 3, maxHp: 10 }),
      13
    );
    expect(next.deathSaves).toEqual({
      successes: 0,
      failures: 3,
      isStabilized: false,
    });
  });

  it('adds a failure when a linked custom monster at 0 takes damage', () => {
    const next = applyDamage(
      makeEntity({
        npcSourceId: 'npc-1',
        currentHp: 0,
        deathSaves: { successes: 2, failures: 1, isStabilized: false },
      }),
      2
    );
    expect(next.deathSaves).toEqual({
      successes: 2,
      failures: 2,
      isStabilized: false,
    });
  });

  it('does not touch NPC death saves when temp HP soaks the hit', () => {
    const entity = makeEntity({ type: 'npc', currentHp: 0, tempHp: 5 });
    expect(applyDamage(entity, 3).deathSaves).toBeUndefined();
  });

  it('treats 0 damage as no change in value', () => {
    const entity = makeEntity({ currentHp: 7, tempHp: 2 });
    const next = applyDamage(entity, 0);
    expect(next).toEqual(entity);
    expect(next).not.toBe(entity);
  });

  it('adds negative damage to temp HP when there is some', () => {
    const next = applyDamage(makeEntity({ currentHp: 7, tempHp: 2 }), -3);
    expect(next).toMatchObject({ currentHp: 7, tempHp: 5 });
  });

  it('adds negative damage to hit points, past max, without temp HP', () => {
    const next = applyDamage(makeEntity({ currentHp: 9, maxHp: 10 }), -3);
    expect(next.currentHp).toBe(12);
  });

  describe('with temp HP missing or NaN', () => {
    const withoutTempHp = (overrides: Partial<EncounterEntity> = {}) => {
      const entity = makeEntity(overrides) as Partial<EncounterEntity>;
      delete entity.tempHp;
      return entity as EncounterEntity;
    };

    it('takes the full hit off a monster and leaves temp HP missing', () => {
      const next = applyDamage(withoutTempHp({ currentHp: 10 }), 4);
      expect(next.currentHp).toBe(6);
      expect(next.tempHp).toBeUndefined();
    });

    it('takes the full hit off a monster and leaves temp HP NaN', () => {
      const next = applyDamage(makeEntity({ currentHp: 10, tempHp: NaN }), 4);
      expect(next.currentHp).toBe(6);
      expect(next.tempHp).toBeNaN();
    });

    it('computes NPC death saves from the full hit when temp HP is missing', () => {
      const next = applyDamage(withoutTempHp({ type: 'npc', currentHp: 3 }), 5);
      expect(next.currentHp).toBe(0);
      expect(next.tempHp).toBeUndefined();
      expect(next.deathSaves).toEqual({
        successes: 0,
        failures: 0,
        isStabilized: false,
      });
    });

    it('computes NPC death saves from the full hit when temp HP is NaN', () => {
      const next = applyDamage(
        makeEntity({ type: 'npc', currentHp: 3, maxHp: 10, tempHp: NaN }),
        13
      );
      expect(next.currentHp).toBe(0);
      expect(next.tempHp).toBeNaN();
      expect(next.deathSaves).toEqual({
        successes: 0,
        failures: 3,
        isStabilized: false,
      });
    });

    it('leaves hit points as they are on 0 damage with temp HP missing', () => {
      const next = applyDamage(withoutTempHp({ currentHp: 7 }), 0);
      expect(next.currentHp).toBe(7);
      expect(next.tempHp).toBeUndefined();
    });
  });

  it('does not mutate its input', () => {
    const entity = makeEntity({ currentHp: 10, tempHp: 5 });
    const copy = structuredClone(entity);
    applyDamage(entity, 8);
    expect(entity).toEqual(copy);
  });
});

describe('applyHealing', () => {
  it('heals up to max HP and no further', () => {
    expect(applyHealing(makeEntity({ currentHp: 4 }), 3).currentHp).toBe(7);
    expect(applyHealing(makeEntity({ currentHp: 8 }), 30).currentHp).toBe(10);
  });

  it('clears death saves when an NPC is healed from 0', () => {
    const next = applyHealing(
      makeEntity({
        type: 'npc',
        currentHp: 0,
        deathSaves: { successes: 1, failures: 2, isStabilized: false },
      }),
      1
    );
    expect(next).toMatchObject({ currentHp: 1, deathSaves: undefined });
  });

  it('keeps death saves on a monster healed from 0', () => {
    const deathSaves = { successes: 1, failures: 2, isStabilized: false };
    const entity = makeEntity({ currentHp: 0, deathSaves });
    expect(applyHealing(entity, 1).deathSaves).toBe(deathSaves);
  });

  it('keeps NPC death saves when 0 healing leaves it at 0', () => {
    const deathSaves = { successes: 1, failures: 2, isStabilized: false };
    const entity = makeEntity({ type: 'npc', currentHp: 0, deathSaves });
    expect(applyHealing(entity, 0)).toMatchObject({ currentHp: 0, deathSaves });
  });

  it('lowers hit points on a negative amount, below 0 too', () => {
    expect(applyHealing(makeEntity({ currentHp: 2 }), -5).currentHp).toBe(-3);
  });

  it('does not mutate its input', () => {
    const entity = makeEntity({ currentHp: 4 });
    applyHealing(entity, 3);
    expect(entity.currentHp).toBe(4);
  });
});

describe('addTempHp', () => {
  it('keeps the higher of the old and new temp HP', () => {
    expect(addTempHp(makeEntity({ tempHp: 5 }), 3).tempHp).toBe(5);
    expect(addTempHp(makeEntity({ tempHp: 5 }), 8).tempHp).toBe(8);
  });

  it('ignores 0 and negative amounts when temp HP is already 0 or more', () => {
    expect(addTempHp(makeEntity({ tempHp: 0 }), -4).tempHp).toBe(0);
    expect(addTempHp(makeEntity({ tempHp: 2 }), 0).tempHp).toBe(2);
  });

  it('does not mutate its input', () => {
    const entity = makeEntity({ tempHp: 1 });
    addTempHp(entity, 6);
    expect(entity.tempHp).toBe(1);
  });
});
