import { describe, expect, it } from 'vitest';

import {
  applyAbilityUse,
  dropAbility,
  inventoryEntryCost,
  mirrorNpcAbilityRestore,
  mirrorNpcAbilityUse,
  mirrorNpcInventory,
  planAbilityUse,
  restoreAbilityUse,
  spendInventoryCost,
  stackForCost,
  trackableNpcEntry,
} from '@/domain/encounter/abilities';
import type { StatBlockEntry } from '@/types/encounter';
import {
  makeAbility,
  makeEntity,
  makeNpc,
  makeResource,
  makeStatBlock,
} from './fixtures';

const item = (quantity: number) => ({ id: 'i1', name: 'Arrow', quantity });

const entry = (extra: Partial<StatBlockEntry> = {}): StatBlockEntry => ({
  id: 'a1',
  name: 'Smite',
  text: '',
  uses: 2,
  ...extra,
});

describe('trackableNpcEntry', () => {
  it.each([
    ['tracked entry', [entry()], true],
    ['missing entry', [], false],
    ['untrackable entry (no uses)', [entry({ uses: undefined })], false],
    ['zero uses', [entry({ uses: 0 })], false],
  ])('%s', (_label, actions, found) => {
    const npc = makeNpc({ monsterStatBlock: makeStatBlock(actions) });
    expect(trackableNpcEntry(npc, 'a1') !== null).toBe(found);
  });

  it('is null when the NPC has no stat block', () => {
    expect(trackableNpcEntry(makeNpc(), 'a1')).toBeNull();
  });
});

describe('planAbilityUse', () => {
  it.each([
    ['unknown ability', makeEntity({ abilities: [makeAbility()] }), 'zz'],
    ['no abilities', makeEntity(), 'a1'],
    ['at max', makeEntity({ abilities: [makeAbility({ usedUses: 2 })] }), 'a1'],
    [
      'past max',
      makeEntity({ abilities: [makeAbility({ usedUses: 5 })] }),
      'a1',
    ],
  ])('refuses: %s', (_label, entity, abilityId) => {
    expect(planAbilityUse(entity, abilityId)).toBeNull();
  });

  it.each([
    [
      'missing maxUses (unlimited)',
      makeAbility({ maxUses: undefined, usedUses: 99 }),
    ],
    ['NaN usedUses (NaN >= max is false)', makeAbility({ usedUses: NaN })],
  ])('allows: %s', (_label, ability) => {
    const plan = planAbilityUse(makeEntity({ abilities: [ability] }), 'a1');
    expect(plan).toEqual({ resources: undefined, inventory: undefined });
  });

  it('refuses maxUses 0 (not treated as unlimited)', () => {
    const entity = makeEntity({ abilities: [makeAbility({ maxUses: 0 })] });
    expect(planAbilityUse(entity, 'a1')).toBeNull();
  });

  it('keeps the same snapshots when the entry has no cost', () => {
    const resources = [makeResource()];
    const inventory = [item(3)];
    const plan = planAbilityUse(
      makeEntity({
        abilities: [makeAbility()],
        resources,
        inventory,
        monsterStatBlock: makeStatBlock([entry()]),
      }),
      'a1'
    );
    expect(plan!.resources).toBe(resources);
    expect(plan!.inventory).toBe(inventory);
  });

  const costed = (
    resourceCost: StatBlockEntry['resourceCost'],
    quantity: number,
    usesExpended = 1
  ) =>
    makeEntity({
      abilities: [makeAbility()],
      resources: [makeResource({ usesExpended }), makeResource({ id: 'r2' })],
      inventory: [item(3)],
      monsterStatBlock: makeStatBlock([
        entry({
          resourceCost,
          inventoryCost: { inventoryItemId: 'i1', quantity },
        }),
      ]),
    });

  it.each([
    ['resource short', { resourceId: 'r1', amount: 4 }, 1],
    ['resource missing', { resourceId: 'zz', amount: 1 }, 1],
    ['zero amount', { resourceId: 'r1', amount: 0 }, 1],
    ['negative amount', { resourceId: 'r1', amount: -1 }, 1],
    ['NaN amount', { resourceId: 'r1', amount: NaN }, 1],
    ['fractional amount', { resourceId: 'r1', amount: 0.5 }, 1],
    ['inventory short', { resourceId: 'r1', amount: 1 }, 4],
    ['inventory zero quantity', { resourceId: 'r1', amount: 1 }, 0],
    ['inventory NaN quantity', { resourceId: 'r1', amount: 1 }, NaN],
  ])('refuses the combined cost atomically: %s', (_l, cost, qty) => {
    expect(planAbilityUse(costed(cost, qty), 'a1')).toBeNull();
  });

  it('pays the combined cost', () => {
    const plan = planAbilityUse(
      costed({ resourceId: 'r1', amount: 3 }, 3),
      'a1'
    );
    expect(plan!.resources!.map(r => r.usesExpended)).toEqual([4, 0]);
    expect(plan!.inventory).toEqual([item(0)]);
  });

  it('NaN usesExpended on the resource is not refused (NaN < x is false)', () => {
    const plan = planAbilityUse(
      costed({ resourceId: 'r1', amount: 1 }, 1, NaN),
      'a1'
    );
    expect(plan!.resources![0].usesExpended).toBeNaN();
  });

  it('refuses a cost when the entity has no snapshots', () => {
    const entity = makeEntity({
      abilities: [makeAbility()],
      monsterStatBlock: makeStatBlock([
        entry({ resourceCost: { resourceId: 'r1', amount: 1 } }),
      ]),
    });
    expect(planAbilityUse(entity, 'a1')).toBeNull();
  });
});

describe('applyAbilityUse', () => {
  it('bumps the counter and always writes both snapshot keys', () => {
    const next = applyAbilityUse(
      makeEntity({ abilities: [makeAbility(), makeAbility({ id: 'a2' })] }),
      'a1',
      { resources: undefined, inventory: undefined }
    );
    expect(next.abilities!.map(a => a.usedUses)).toEqual([1, 0]);
    expect(Object.keys(next)).toEqual(
      expect.arrayContaining(['resources', 'inventory'])
    );
  });

  it('leaves abilities undefined when there are none', () => {
    const next = applyAbilityUse(makeEntity(), 'a1', {
      resources: undefined,
      inventory: undefined,
    });
    expect(next.abilities).toBeUndefined();
  });
});

describe('restoreAbilityUse', () => {
  it.each([
    [2, 1],
    [1, 0],
    [0, 0],
    [-3, 0],
  ])('%s used → %s', (used, expected) => {
    const next = restoreAbilityUse(
      makeEntity({ abilities: [makeAbility({ usedUses: used })] }),
      'a1'
    );
    expect(next.abilities![0].usedUses).toBe(expected);
  });

  it('keeps NaN', () => {
    const next = restoreAbilityUse(
      makeEntity({ abilities: [makeAbility({ usedUses: NaN })] }),
      'a1'
    );
    expect(next.abilities![0].usedUses).toBeNaN();
  });

  it('returns a new entity even for an unknown id', () => {
    const entity = makeEntity({ abilities: [makeAbility()] });
    expect(restoreAbilityUse(entity, 'zz')).not.toBe(entity);
  });
});

describe('dropAbility', () => {
  it('removes only that ability; no abilities stays undefined', () => {
    const next = dropAbility(
      makeEntity({ abilities: [makeAbility(), makeAbility({ id: 'a2' })] }),
      'a1'
    );
    expect(next.abilities!.map(a => a.id)).toEqual(['a2']);
    expect(dropAbility(makeEntity(), 'a1').abilities).toBeUndefined();
  });
});

describe('mirrorNpcAbilityUse', () => {
  const entity = makeEntity({
    abilities: [makeAbility({ usedUses: 0 })],
    resources: [makeResource(), makeResource({ id: 'r2', usesExpended: 1 })],
    inventory: [item(9)],
  });

  it('copies the counter; missing NPC or usage reads 0', () => {
    const fresh = makeNpc({ abilityUsage: { a1: 2 } });
    expect(
      mirrorNpcAbilityUse(entity, 'a1', entry(), fresh).abilities![0].usedUses
    ).toBe(2);
    expect(
      mirrorNpcAbilityUse(entity, 'a1', entry(), undefined).abilities![0]
        .usedUses
    ).toBe(0);
    expect(
      mirrorNpcAbilityUse(entity, 'a1', entry(), makeNpc()).abilities![0]
        .usedUses
    ).toBe(0);
  });

  it('copies resource usage only when the entry costs a resource', () => {
    const fresh = makeNpc({ resources: [makeResource({ usesExpended: 3 })] });
    const free = mirrorNpcAbilityUse(entity, 'a1', entry(), fresh);
    expect(free.resources).toBe(entity.resources);
    const paid = mirrorNpcAbilityUse(
      entity,
      'a1',
      entry({ resourceCost: { resourceId: 'r1', amount: 1 } }),
      fresh
    );
    // Matched by id; resources the NPC lacks keep their own usage.
    expect(paid.resources!.map(r => r.usesExpended)).toEqual([3, 1]);
  });

  it('does not add resources the entity snapshot lacks', () => {
    const next = mirrorNpcAbilityUse(
      makeEntity({ abilities: [makeAbility()] }),
      'a1',
      entry({ resourceCost: { resourceId: 'r1', amount: 1 } }),
      makeNpc({ resources: [makeResource()] })
    );
    expect('resources' in next).toBe(false);
  });

  it('copies the NPC inventory (as new objects) when the entry costs items', () => {
    const npcInventory = [item(2)];
    const next = mirrorNpcAbilityUse(
      entity,
      'a1',
      entry({ inventoryCost: { inventoryItemId: 'i1', quantity: 1 } }),
      makeNpc({ inventory: npcInventory })
    );
    expect(next.inventory).toEqual([item(2)]);
    expect(next.inventory![0]).not.toBe(npcInventory[0]);
    const noInventory = mirrorNpcAbilityUse(
      entity,
      'a1',
      entry({ inventoryCost: { inventoryItemId: 'i1', quantity: 1 } }),
      makeNpc()
    );
    expect(noInventory.inventory).toBe(entity.inventory);
  });
});

describe('mirrorNpcAbilityRestore', () => {
  it('copies the counter, 0 when missing', () => {
    const entity = makeEntity({ abilities: [makeAbility({ usedUses: 2 })] });
    const fresh = makeNpc({ abilityUsage: { a1: 1 } });
    expect(
      mirrorNpcAbilityRestore(entity, 'a1', fresh).abilities![0].usedUses
    ).toBe(1);
    expect(
      mirrorNpcAbilityRestore(entity, 'a1', undefined).abilities![0].usedUses
    ).toBe(0);
  });
});

describe('inventory entries', () => {
  const withCost = (quantity: number, extra: Partial<StatBlockEntry> = {}) =>
    makeEntity({
      inventory: [item(3)],
      monsterStatBlock: makeStatBlock([
        {
          id: 'x1',
          name: 'Shoot',
          text: '',
          inventoryCost: { inventoryItemId: 'i1', quantity },
          ...extra,
        },
      ]),
    });

  it.each([
    ['unknown entry', withCost(1), 'zz'],
    ['no stat block', makeEntity({ inventory: [item(3)] }), 'x1'],
    ['no cost', withCost(1, { inventoryCost: undefined }), 'x1'],
    ['zero quantity', withCost(0), 'x1'],
    ['negative quantity', withCost(-1), 'x1'],
    ['NaN quantity', withCost(NaN), 'x1'],
  ])('inventoryEntryCost refuses: %s', (_l, entity, entryId) => {
    expect(inventoryEntryCost(entity, entryId)).toBeNull();
  });

  it('inventoryEntryCost returns the cost', () => {
    expect(inventoryEntryCost(withCost(2), 'x1')).toEqual({
      inventoryItemId: 'i1',
      quantity: 2,
    });
  });

  it.each([
    ['enough', 3, true],
    ['short', 4, false],
  ])('stackForCost: %s', (_l, quantity, found) => {
    const cost = { inventoryItemId: 'i1', quantity };
    expect(stackForCost(withCost(1), cost) !== null).toBe(found);
  });

  it('stackForCost is null for a missing stack or inventory', () => {
    const cost = { inventoryItemId: 'zz', quantity: 1 };
    expect(stackForCost(withCost(1), cost)).toBeNull();
    expect(stackForCost(makeEntity(), cost)).toBeNull();
  });

  it('spendInventoryCost takes from the matching stack only', () => {
    const entity = makeEntity({
      inventory: [item(3), { ...item(5), id: 'i2' }],
    });
    const next = spendInventoryCost(entity, {
      inventoryItemId: 'i1',
      quantity: 2,
    });
    expect(next.inventory!.map(i => i.quantity)).toEqual([1, 5]);
  });

  it('mirrorNpcInventory copies the NPC stack, or writes undefined', () => {
    const entity = makeEntity({ inventory: [item(9)] });
    expect(
      mirrorNpcInventory(entity, makeNpc({ inventory: [item(1)] })).inventory
    ).toEqual([item(1)]);
    const gone = mirrorNpcInventory(entity, undefined);
    expect('inventory' in gone).toBe(true);
    expect(gone.inventory).toBeUndefined();
  });
});
