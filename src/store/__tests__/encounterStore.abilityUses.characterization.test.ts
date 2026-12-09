// Pins useAbility, useInventoryEntry and restoreAbility through the store,
// including refusals that must leave the encounters array untouched.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetNpcLibrarySync } from '@/store/npcLibrarySyncQueue';
import type { MonsterAbility, StatBlockEntry } from '@/types/encounter';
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

function ability(overrides: Partial<MonsterAbility> = {}): MonsterAbility {
  return {
    id: 'a1',
    name: 'Smite',
    description: '',
    usageType: 'per-day',
    maxUses: 2,
    usedUses: 0,
    ...overrides,
  };
}

const res = (usesExpended = 0, maxUses = 4) => ({
  id: 'r1',
  name: 'Wild Shape',
  icon: 'paw-print' as const,
  color: 'emerald' as const,
  displayStyle: 'pips' as const,
  maxUses,
  usesExpended,
  shortRestReset: 1 as const,
});

const item = (quantity: number) => ({ id: 'i1', name: 'Arrow', quantity });

function costEntry(extra: Partial<StatBlockEntry>): StatBlockEntry {
  return { id: 'a1', name: 'Smite', text: '', uses: 2, ...extra };
}

describe('useAbility — entity-local path', () => {
  it('refuses unknown encounter, entity or ability without a set', () => {
    seed(entity({ abilities: [ability()] }));
    const before = encounters();
    store().useAbility('nope', ENT, 'a1');
    store().useAbility(ENC, 'nope', 'a1');
    store().useAbility(ENC, ENT, 'nope');
    expect(encounters()).toBe(before);
  });

  it('refuses an entity without abilities', () => {
    seed(entity());
    const before = encounters();
    store().useAbility(ENC, ENT, 'a1');
    expect(encounters()).toBe(before);
  });

  it('refuses at max uses without a set', () => {
    seed(entity({ abilities: [ability({ usedUses: 2 })] }));
    const before = encounters();
    store().useAbility(ENC, ENT, 'a1');
    expect(encounters()).toBe(before);
  });

  it('missing maxUses means unlimited; writes resources/inventory keys even when absent', () => {
    seed(entity({ abilities: [ability({ maxUses: undefined, usedUses: 9 })] }));
    store().useAbility(ENC, ENT, 'a1');
    const e = current();
    expect(e.abilities![0].usedUses).toBe(10);
    expect(Object.prototype.hasOwnProperty.call(e, 'resources')).toBe(true);
    expect(e.resources).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(e, 'inventory')).toBe(true);
    expect(e.inventory).toBeUndefined();
  });

  it('NaN usedUses is not refused (NaN >= max is false) and stays NaN', () => {
    seed(entity({ abilities: [ability({ usedUses: NaN })] }));
    store().useAbility(ENC, ENT, 'a1');
    expect(current().abilities![0].usedUses).toBeNaN();
  });

  it('spends a resource cost and an inventory cost together', () => {
    seed(
      entity({
        abilities: [ability()],
        resources: [res(1)],
        inventory: [item(3)],
        monsterStatBlock: statBlock([
          costEntry({
            resourceCost: { resourceId: 'r1', amount: 2 },
            inventoryCost: { inventoryItemId: 'i1', quantity: 2 },
          }),
        ]),
      })
    );
    store().useAbility(ENC, ENT, 'a1');
    const e = current();
    expect(e.abilities![0].usedUses).toBe(1);
    expect(e.resources![0].usesExpended).toBe(3);
    expect(e.inventory![0].quantity).toBe(1);
  });

  it.each([
    ['insufficient resource', { resourceId: 'r1', amount: 4 }, 2],
    ['missing resource', { resourceId: 'zz', amount: 1 }, 2],
    ['zero amount', { resourceId: 'r1', amount: 0 }, 2],
    ['NaN amount', { resourceId: 'r1', amount: NaN }, 2],
    ['fractional amount', { resourceId: 'r1', amount: 1.5 }, 2],
    ['inventory short', { resourceId: 'r1', amount: 1 }, 9],
  ])('refuses on %s without a set', (_label, resourceCost, qty) => {
    seed(
      entity({
        abilities: [ability()],
        resources: [res(1)],
        inventory: [item(3)],
        monsterStatBlock: statBlock([
          costEntry({
            resourceCost,
            inventoryCost: { inventoryItemId: 'i1', quantity: qty },
          }),
        ]),
      })
    );
    const before = encounters();
    store().useAbility(ENC, ENT, 'a1');
    expect(encounters()).toBe(before);
  });

  it('refuses a cost when the entity has no resources or inventory', () => {
    seed(
      entity({
        abilities: [ability()],
        monsterStatBlock: statBlock([
          costEntry({ inventoryCost: { inventoryItemId: 'i1', quantity: 1 } }),
        ]),
      })
    );
    const before = encounters();
    store().useAbility(ENC, ENT, 'a1');
    expect(encounters()).toBe(before);
  });

  it('an entity-sourced ability on a linked entity stays local', () => {
    const npcId = createNpc({
      monsterStatBlock: statBlock([costEntry({})]),
    });
    seed(
      entity({ ...linked(npcId), abilities: [ability({ source: 'entity' })] })
    );
    store().useAbility(ENC, ENT, 'a1');
    expect(current().abilities![0].usedUses).toBe(1);
    expect(npc(npcId).abilityUsage?.a1).toBeUndefined();
  });
});

describe('useAbility / restoreAbility — linked NPC path', () => {
  it('mirrors usage, resources and an inventory copy from the NPC', () => {
    const npcId = createNpc({
      resources: [res(0)],
      inventory: [item(3)],
      monsterStatBlock: statBlock([
        costEntry({
          resourceCost: { resourceId: 'r1', amount: 1 },
          inventoryCost: { inventoryItemId: 'i1', quantity: 1 },
        }),
      ]),
    });
    seed(
      entity({
        ...linked(npcId),
        abilities: [ability({ source: 'npc' })],
        resources: [res(0)],
        inventory: [item(3)],
      })
    );
    store().useAbility(ENC, ENT, 'a1');
    const e = current();
    expect(e.abilities![0].usedUses).toBe(1);
    expect(e.resources![0].usesExpended).toBe(1);
    expect(e.inventory).toEqual([item(2)]);
    expect(e.inventory).not.toBe(npc(npcId).inventory);
    expect(e.inventory![0]).not.toBe(npc(npcId).inventory![0]);
  });

  it('does not add resources to an entity snapshot without them', () => {
    const npcId = createNpc({
      resources: [res(0)],
      monsterStatBlock: statBlock([
        costEntry({ resourceCost: { resourceId: 'r1', amount: 1 } }),
      ]),
    });
    seed(entity({ ...linked(npcId), abilities: [ability({ source: 'npc' })] }));
    store().useAbility(ENC, ENT, 'a1');
    expect(Object.prototype.hasOwnProperty.call(current(), 'resources')).toBe(
      false
    );
    expect(npc(npcId).resources![0].usesExpended).toBe(1);
  });

  it('drops the ability when its NPC entry is gone (use and restore)', () => {
    const npcId = createNpc({ monsterStatBlock: statBlock([]) });
    seed(
      entity({
        ...linked(npcId),
        abilities: [ability({ source: 'npc' }), ability({ id: 'a2' })],
      })
    );
    store().useAbility(ENC, ENT, 'a1');
    expect(current().abilities!.map(a => a.id)).toEqual(['a2']);
    seed(entity({ ...linked(npcId), abilities: [ability({ source: 'npc' })] }));
    store().restoreAbility(ENC, ENT, 'a1');
    expect(current().abilities).toEqual([]);
  });

  it('restore resyncs from the NPC (missing usage reads 0)', () => {
    const npcId = createNpc({ monsterStatBlock: statBlock([costEntry({})]) });
    seed(
      entity({
        ...linked(npcId),
        abilities: [ability({ source: 'npc', usedUses: 2 })],
      })
    );
    store().restoreAbility(ENC, ENT, 'a1');
    expect(current().abilities![0].usedUses).toBe(0);
  });
});

describe('restoreAbility — entity-local path', () => {
  it('floors at 0 and keeps NaN', () => {
    seed(
      entity({
        abilities: [
          ability({ usedUses: 0 }),
          ability({ id: 'a2', usedUses: 2 }),
          ability({ id: 'a3', usedUses: NaN }),
        ],
      })
    );
    store().restoreAbility(ENC, ENT, 'a1');
    store().restoreAbility(ENC, ENT, 'a2');
    store().restoreAbility(ENC, ENT, 'a3');
    const [a1, a2, a3] = current().abilities!;
    expect(a1.usedUses).toBe(0);
    expect(a2.usedUses).toBe(1);
    expect(a3.usedUses).toBeNaN();
  });

  it('refuses an unknown ability without a set', () => {
    seed(entity({ abilities: [ability()] }));
    const before = encounters();
    store().restoreAbility(ENC, ENT, 'zz');
    expect(encounters()).toBe(before);
  });
});

describe('useInventoryEntry', () => {
  const withCost = (quantity: number) =>
    statBlock([
      {
        id: 'x1',
        name: 'Shoot',
        text: '',
        inventoryCost: { inventoryItemId: 'i1', quantity },
      },
    ]);

  it.each([
    ['unknown entity', 'nope', 'x1', withCost(1)],
    ['unknown entry', ENT, 'zz', withCost(1)],
    ['no stat block', ENT, 'x1', undefined],
    ['zero quantity', ENT, 'x1', withCost(0)],
    ['NaN quantity', ENT, 'x1', withCost(NaN)],
    ['short stack', ENT, 'x1', withCost(4)],
  ])('refuses on %s without a set', (_label, entityId, entryId, block) => {
    seed(entity({ inventory: [item(3)], monsterStatBlock: block }));
    const before = encounters();
    expect(store().useInventoryEntry(ENC, entityId, entryId)).toBe(false);
    expect(encounters()).toBe(before);
  });

  it('refuses an entry without an inventory cost', () => {
    seed(
      entity({
        inventory: [item(3)],
        monsterStatBlock: statBlock([{ id: 'x1', name: 'Bite', text: '' }]),
      })
    );
    const before = encounters();
    expect(store().useInventoryEntry(ENC, ENT, 'x1')).toBe(false);
    expect(encounters()).toBe(before);
  });

  it('spends locally and returns true', () => {
    seed(entity({ inventory: [item(3)], monsterStatBlock: withCost(2) }));
    expect(store().useInventoryEntry(ENC, ENT, 'x1')).toBe(true);
    expect(current().inventory).toEqual([item(1)]);
  });

  it('linked: spends on the NPC and copies its inventory', () => {
    const npcId = createNpc({
      inventory: [item(3)],
      monsterStatBlock: withCost(1),
    });
    seed(
      entity({
        ...linked(npcId),
        inventory: [item(9)],
        monsterStatBlock: withCost(1),
      })
    );
    expect(store().useInventoryEntry(ENC, ENT, 'x1')).toBe(true);
    expect(npc(npcId).inventory).toEqual([item(2)]);
    expect(current().inventory).toEqual([item(2)]);
  });

  it('linked: a refused NPC spend returns false without a set', () => {
    const npcId = createNpc({
      inventory: [item(0)],
      monsterStatBlock: withCost(1),
    });
    seed(
      entity({
        ...linked(npcId),
        inventory: [item(9)],
        monsterStatBlock: withCost(1),
      })
    );
    const before = encounters();
    expect(store().useInventoryEntry(ENC, ENT, 'x1')).toBe(false);
    expect(encounters()).toBe(before);
  });

  it('linked but NPC deleted: falls back to the entity stack', () => {
    seed(
      entity({
        ...linked('gone'),
        inventory: [item(3)],
        monsterStatBlock: withCost(1),
      })
    );
    expect(store().useInventoryEntry(ENC, ENT, 'x1')).toBe(true);
    expect(current().inventory).toEqual([item(2)]);
  });
});
