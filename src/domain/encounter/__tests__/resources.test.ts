import { describe, expect, it } from 'vitest';

import {
  dropResource,
  lacksResourceUses,
  mirrorNpcResource,
  resetLegendaryActions,
  restoreEntityResource,
  restoreToNpcResource,
  spendEntityResource,
  spendFromNpcResource,
  spendLegendaryAction,
  withResourceExpended,
} from '@/domain/encounter/resources';
import type { LegendaryActionPool } from '@/types/encounter';
import { makeEntity, makeResource } from './fixtures';

describe('spendFromNpcResource', () => {
  it.each([
    { maxUses: 4, usesExpended: 0, amount: 2, ok: true, after: 2 },
    { maxUses: 4, usesExpended: 2, amount: 2, ok: true, after: 4 },
    { maxUses: 4, usesExpended: 3, amount: 2, ok: false, after: 3 },
    { maxUses: 4, usesExpended: 4, amount: 1, ok: false, after: 4 },
    { maxUses: 4, usesExpended: NaN, amount: 1, ok: false, after: NaN },
    { maxUses: NaN, usesExpended: 0, amount: 1, ok: false, after: 0 },
  ])(
    'max $maxUses, spent $usesExpended, amount $amount → ok $ok, spent $after',
    ({ maxUses, usesExpended, amount, ok, after }) => {
      const result = spendFromNpcResource(
        makeResource({ maxUses, usesExpended }),
        amount
      );
      expect(result.ok).toBe(ok);
      expect(result.usesExpended).toBe(after);
    }
  );
});

describe('lacksResourceUses (entity-local check)', () => {
  it.each([
    [4, 0, 4, false],
    [4, 1, 4, true],
    // NaN compares false, so a NaN snapshot is NOT refused locally, unlike
    // spendFromNpcResource above.
    [4, NaN, 1, false],
    [NaN, 0, 1, false],
  ])(
    'max %s, spent %s, amount %s → %s',
    (maxUses, usesExpended, amount, out) => {
      expect(
        lacksResourceUses(makeResource({ maxUses, usesExpended }), amount)
      ).toBe(out);
    }
  );
});

describe('restoreToNpcResource', () => {
  it.each([
    [3, 1, 2],
    [1, 3, 0],
    [0, 1, 0],
  ])('spent %s, restore %s → %s', (usesExpended, amount, expected) => {
    expect(restoreToNpcResource(makeResource({ usesExpended }), amount)).toBe(
      expected
    );
  });

  it('keeps NaN', () => {
    expect(
      restoreToNpcResource(makeResource({ usesExpended: NaN }), 1)
    ).toBeNaN();
  });
});

describe('withResourceExpended', () => {
  it('sets only the matching resource', () => {
    const list = [makeResource(), makeResource({ id: 'r2', usesExpended: 1 })];
    const next = withResourceExpended(list, 'r1', 3);
    expect(next.map(r => r.usesExpended)).toEqual([3, 1]);
    expect(next[1]).toBe(list[1]);
  });
});

describe('entity resource snapshots', () => {
  const entity = makeEntity({
    resources: [
      makeResource({ usesExpended: 1 }),
      makeResource({ id: 'r2', usesExpended: 2 }),
    ],
  });

  it('mirrorNpcResource replaces the matching snapshot with the NPC copy', () => {
    const npcRes = makeResource({ name: 'NPC', usesExpended: 0 });
    const next = mirrorNpcResource(entity, npcRes, 3);
    expect(next.resources![0]).toEqual({ ...npcRes, usesExpended: 3 });
    expect(next.resources![1]).toBe(entity.resources![1]);
  });

  it('spend and restore change only the matching snapshot', () => {
    expect(
      spendEntityResource(entity, 'r1', 2).resources!.map(r => r.usesExpended)
    ).toEqual([3, 2]);
    expect(
      restoreEntityResource(entity, 'r2', 5).resources!.map(r => r.usesExpended)
    ).toEqual([1, 0]);
  });

  it('dropResource filters by id', () => {
    expect(dropResource(entity, 'r1').resources!.map(r => r.id)).toEqual([
      'r2',
    ]);
  });

  it.each([
    ['spend', (e: typeof entity) => spendEntityResource(e, 'r1', 1)],
    ['restore', (e: typeof entity) => restoreEntityResource(e, 'r1', 1)],
    ['drop', (e: typeof entity) => dropResource(e, 'r1')],
  ])('%s keeps resources undefined on an entity without them', (_l, rule) => {
    const next = rule(makeEntity());
    expect('resources' in next).toBe(true);
    expect(next.resources).toBeUndefined();
  });
});

describe('legendary actions', () => {
  const pool = (usedActions: number): LegendaryActionPool => ({
    maxActions: 3,
    usedActions,
    actions: [
      { id: 'l1', name: 'Tail', cost: 2, description: '' },
      { id: 'l2', name: 'Wing', cost: NaN, description: '' },
      { id: 'l3', name: 'Free', cost: -1, description: '' },
    ],
  });

  it.each([
    ['no pool', makeEntity(), 'l1'],
    ['unknown action', makeEntity({ legendaryActions: pool(0) }), 'zz'],
    ['over max', makeEntity({ legendaryActions: pool(2) }), 'l1'],
  ])('returns the same entity: %s', (_l, entity, actionId) => {
    expect(spendLegendaryAction(entity, actionId)).toBe(entity);
  });

  it.each([
    ['exactly max', 1, 'l1', 3],
    ['NaN cost is accepted', 0, 'l2', NaN],
    ['negative cost lowers the count', 0, 'l3', -1],
  ])('spends: %s', (_l, used, actionId, expected) => {
    const next = spendLegendaryAction(
      makeEntity({ legendaryActions: pool(used) }),
      actionId
    );
    expect(next.legendaryActions!.usedActions).toBe(expected);
  });

  it('reset zeroes the pool, or writes undefined without one', () => {
    const next = resetLegendaryActions(
      makeEntity({ legendaryActions: pool(2) })
    );
    expect(next.legendaryActions!.usedActions).toBe(0);
    const bare = resetLegendaryActions(makeEntity());
    expect('legendaryActions' in bare).toBe(true);
    expect(bare.legendaryActions).toBeUndefined();
  });
});
