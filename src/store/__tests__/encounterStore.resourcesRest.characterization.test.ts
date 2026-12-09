// Pins class resources, legendary actions, rests and conditions through the
// store, including refusals that must leave the encounters array untouched.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetNpcLibrarySync } from '@/store/npcLibrarySyncQueue';
import type {
  LegendaryActionPool,
  MonsterAbility,
  NpcResource,
} from '@/types/encounter';
import {
  ENC,
  ENT,
  createNpc,
  current,
  encounters,
  entity,
  linked,
  npc,
  resetNpcs,
  seed,
  statBlock,
  store,
} from './encounterStore.rules.harness';

afterEach(resetNpcLibrarySync);
beforeEach(resetNpcs);

function res(overrides: Partial<NpcResource> = {}): NpcResource {
  return {
    id: 'r1',
    name: 'Wild Shape',
    icon: 'paw-print',
    color: 'emerald',
    displayStyle: 'pips',
    maxUses: 4,
    usesExpended: 0,
    shortRestReset: 1,
    ...overrides,
  };
}

function ability(overrides: Partial<MonsterAbility> = {}): MonsterAbility {
  return {
    id: 'a1',
    name: 'Smite',
    description: '',
    usageType: 'per-day',
    maxUses: 2,
    usedUses: 1,
    ...overrides,
  };
}

const pool = (usedActions: number): LegendaryActionPool => ({
  maxActions: 3,
  usedActions,
  actions: [
    { id: 'l1', name: 'Tail', cost: 2, description: '' },
    { id: 'l2', name: 'Wing', cost: NaN, description: '' },
  ],
});

describe('spendEntityResource', () => {
  it.each([0, -1, 1.5, NaN])('refuses amount %s before reading state', amt => {
    seed(entity({ resources: [res()] }));
    const before = encounters();
    expect(store().spendEntityResource(ENC, ENT, 'r1', amt)).toBe(false);
    expect(encounters()).toBe(before);
  });

  it('local: exact remaining is allowed, one more is refused', () => {
    seed(entity({ resources: [res({ usesExpended: 2 })] }));
    expect(store().spendEntityResource(ENC, ENT, 'r1', 2)).toBe(true);
    expect(current().resources![0].usesExpended).toBe(4);
    const before = encounters();
    expect(store().spendEntityResource(ENC, ENT, 'r1', 1)).toBe(false);
    expect(encounters()).toBe(before);
  });

  it('linked rejection still resyncs the snapshot from the NPC copy', () => {
    const npcId = createNpc({
      resources: [res({ usesExpended: 4, name: 'NPC' })],
    });
    seed(entity({ ...linked(npcId), resources: [res()] }));
    expect(store().spendEntityResource(ENC, ENT, 'r1', 1)).toBe(false);
    expect(current().resources![0]).toEqual(
      res({ usesExpended: 4, name: 'NPC' })
    );
  });

  it('linked success replaces the snapshot with the NPC resource', () => {
    const npcId = createNpc({ resources: [res({ name: 'NPC' })] });
    seed(entity({ ...linked(npcId), resources: [res({ name: 'Old' })] }));
    expect(store().spendEntityResource(ENC, ENT, 'r1', 3)).toBe(true);
    expect(current().resources![0]).toEqual(
      res({ name: 'NPC', usesExpended: 3 })
    );
    expect(npc(npcId).resources![0].usesExpended).toBe(3);
  });
});

describe('restoreEntityResource', () => {
  it('local restore floors at 0', () => {
    seed(entity({ resources: [res({ usesExpended: 1 })] }));
    store().restoreEntityResource(ENC, ENT, 'r1', 3);
    expect(current().resources![0].usesExpended).toBe(0);
  });

  it('unknown resource or entity is a no-op without a set', () => {
    seed(entity({ resources: [res()] }));
    const before = encounters();
    store().restoreEntityResource(ENC, ENT, 'zz', 1);
    store().restoreEntityResource(ENC, 'zz', 'r1', 1);
    expect(encounters()).toBe(before);
  });

  it('linked: resource deleted on the NPC is dropped from the snapshot', () => {
    const npcId = createNpc({ resources: [] });
    seed(entity({ ...linked(npcId), resources: [res(), res({ id: 'r2' })] }));
    store().restoreEntityResource(ENC, ENT, 'r1', 1);
    expect(current().resources!.map(r => r.id)).toEqual(['r2']);
  });

  it('linked: restores against the NPC value and writes both', () => {
    const npcId = createNpc({
      resources: [res({ usesExpended: 3, name: 'NPC' })],
    });
    seed(entity({ ...linked(npcId), resources: [res()] }));
    store().restoreEntityResource(ENC, ENT, 'r1', 1);
    expect(current().resources![0]).toEqual(
      res({ usesExpended: 2, name: 'NPC' })
    );
    expect(npc(npcId).resources![0].usesExpended).toBe(2);
  });
});

describe('legendary actions', () => {
  it('spends cost, refuses over max or unknown with the same entity reference', () => {
    seed(entity({ legendaryActions: pool(0) }));
    store().useLegendaryAction(ENC, ENT, 'l1');
    expect(current().legendaryActions!.usedActions).toBe(2);
    const e = current();
    store().useLegendaryAction(ENC, ENT, 'l1');
    expect(current()).toBe(e);
    store().useLegendaryAction(ENC, ENT, 'zz');
    expect(current()).toBe(e);
  });

  it('NaN cost is accepted (NaN > max is false)', () => {
    seed(entity({ legendaryActions: pool(0) }));
    store().useLegendaryAction(ENC, ENT, 'l2');
    expect(current().legendaryActions!.usedActions).toBeNaN();
  });

  it('without a pool the entity reference is kept', () => {
    seed(entity());
    const e = current();
    store().useLegendaryAction(ENC, ENT, 'l1');
    expect(current()).toBe(e);
  });

  it('reset writes legendaryActions: undefined when there is no pool', () => {
    seed(entity());
    store().resetLegendaryActions(ENC, ENT);
    expect(
      Object.prototype.hasOwnProperty.call(current(), 'legendaryActions')
    ).toBe(true);
    seed(entity({ legendaryActions: pool(2) }));
    store().resetLegendaryActions(ENC, ENT);
    expect(current().legendaryActions!.usedActions).toBe(0);
  });
});

describe('shortRestEntity', () => {
  it('unlinked: short-rest abilities reset, resources rested, no keys added', () => {
    seed(entity());
    store().shortRestEntity(ENC, ENT);
    expect(current()).toStrictEqual(entity());
    seed(
      entity({
        abilities: [
          ability({ restType: 'short' }),
          ability({ id: 'a2', restType: 'long' }),
        ],
        resources: [res({ usesExpended: 3 })],
      })
    );
    store().shortRestEntity(ENC, ENT);
    expect(current().abilities!.map(a => a.usedUses)).toEqual([0, 1]);
    expect(current().resources![0].usesExpended).toBe(2);
  });

  it('linked: copies NPC results, drops deleted entries and npc abilities', () => {
    const npcId = createNpc({
      resources: [res({ usesExpended: 3 })],
      monsterStatBlock: statBlock([
        { id: 'a1', name: 'Smite', text: '', uses: 2 },
      ]),
      abilityUsage: { a1: 2 },
    });
    seed(
      entity({
        ...linked(npcId),
        resources: [res({ usesExpended: 0 }), res({ id: 'gone' })],
        abilities: [
          ability({ source: 'npc' }),
          ability({ id: 'dead', source: 'npc' }),
          ability({ id: 'own', restType: 'short' }),
          ability({ id: 'own2', source: 'entity' }),
        ],
      })
    );
    store().shortRestEntity(ENC, ENT);
    const e = current();
    expect(e.resources).toEqual([res({ usesExpended: 2 })]);
    expect(e.abilities!.map(a => [a.id, a.usedUses])).toEqual([
      ['a1', 2],
      ['own', 0],
      ['own2', 1],
    ]);
  });

  it('linked NPC with no usage map reads 0 for npc abilities', () => {
    const npcId = createNpc({
      monsterStatBlock: statBlock([
        { id: 'a1', name: 'Smite', text: '', uses: 2 },
      ]),
    });
    seed(entity({ ...linked(npcId), abilities: [ability({ source: 'npc' })] }));
    store().shortRestEntity(ENC, ENT);
    expect(current().abilities![0].usedUses).toBe(0);
  });

  it('unknown entity is a no-op without a set', () => {
    seed(entity());
    const before = encounters();
    store().shortRestEntity(ENC, 'zz');
    expect(encounters()).toBe(before);
  });
});

describe('longRestEntity', () => {
  it('bare entity: fixed fields written, optional sections not added', () => {
    seed(entity({ currentHp: 1, tempHp: 4 }));
    store().longRestEntity(ENC, ENT);
    expect(current()).toStrictEqual({
      ...entity(),
      currentHp: 7,
      tempHp: 0,
      deathSaves: undefined,
      hasUsedReaction: false,
      concentrationSpell: undefined,
    });
  });

  it('spellcasting without slots writes slots: undefined and clears usedSpells', () => {
    seed(
      entity({
        spellcasting: {
          ability: 'int',
          usedSpells: { 'Fire Bolt': 1 },
        } as never,
      })
    );
    store().longRestEntity(ENC, ENT);
    const sc = current().spellcasting as unknown as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(sc, 'slots')).toBe(true);
    expect(sc.slots).toBeUndefined();
    expect(sc.usedSpells).toEqual({});
  });

  it('linked: drops npc abilities whose entry is gone, resets the rest', () => {
    const npcId = createNpc({
      resources: [res({ usesExpended: 3 })],
      monsterStatBlock: statBlock([
        { id: 'a1', name: 'Smite', text: '', uses: 2 },
      ]),
    });
    seed(
      entity({
        ...linked(npcId),
        resources: [res({ usesExpended: 3 }), res({ id: 'gone' })],
        hitDice: { current: 1, max: 4 } as never,
        abilities: [
          ability({ source: 'npc' }),
          ability({ id: 'dead', source: 'npc' }),
          ability({ id: 'own' }),
        ],
      })
    );
    store().longRestEntity(ENC, ENT);
    const e = current();
    expect(e.abilities!.map(a => [a.id, a.usedUses])).toEqual([
      ['a1', 0],
      ['own', 0],
    ]);
    expect(e.resources).toEqual([res({ usesExpended: 0 })]);
    expect(e.hitDice).toEqual({ current: 4, max: 4 });
  });

  it('linked NPC without a stat block keeps every ability', () => {
    const npcId = createNpc({});
    seed(entity({ ...linked(npcId), abilities: [ability({ source: 'npc' })] }));
    store().longRestEntity(ENC, ENT);
    expect(current().abilities!.map(a => a.usedUses)).toEqual([0]);
  });
});

describe('conditions', () => {
  it('addCondition appends with a fresh id; unknown entity still bumps updatedAt', () => {
    seed(entity());
    store().addCondition(ENC, ENT, { name: 'Prone' });
    const [c] = current().conditions;
    expect(c.name).toBe('Prone');
    expect(typeof c.id).toBe('string');
    const before = encounters();
    store().addCondition(ENC, 'zz', { name: 'Prone' });
    expect(encounters()).not.toBe(before);
  });

  it('setConditionRounds: 0 removes, null clears, negative is stored', () => {
    seed(
      entity({
        conditions: [
          { id: 'c1', name: 'A', rounds: 2 },
          { id: 'c2', name: 'B', rounds: 2 },
          { id: 'c3', name: 'C', rounds: 2 },
        ],
      })
    );
    store().setConditionRounds(ENC, ENT, 'c1', 0);
    store().setConditionRounds(ENC, ENT, 'c2', null);
    store().setConditionRounds(ENC, ENT, 'c3', -1);
    expect(current().conditions).toEqual([
      { id: 'c2', name: 'B', rounds: null },
      { id: 'c3', name: 'C', rounds: -1 },
    ]);
  });

  it('setConditionRounds keeps other entity references, bumps updatedAt', () => {
    seed(entity(), entity({ id: 'other' }));
    const other = current('other');
    const target = current();
    store().setConditionRounds(ENC, ENT, 'c1', 3);
    expect(current('other')).toBe(other);
    expect(current()).not.toBe(target);
    expect(encounters()[0].updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
  });

  it('update and remove leave other conditions alone', () => {
    seed(
      entity({
        conditions: [
          { id: 'c1', name: 'A' },
          { id: 'c2', name: 'B' },
        ],
      })
    );
    store().updateCondition(ENC, ENT, 'c1', { name: 'Z' });
    store().removeCondition(ENC, ENT, 'c2');
    expect(current().conditions).toEqual([{ id: 'c1', name: 'Z' }]);
  });
});
