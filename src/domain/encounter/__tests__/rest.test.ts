import { describe, expect, it } from 'vitest';

import {
  applyEntityLongRest,
  applyEntityShortRest,
  isLiveNpcEntry,
  longRestMirror,
  shortRestMirror,
} from '@/domain/encounter/rest';
import type { EncounterEntity } from '@/types/encounter';
import {
  makeAbility,
  makeEntity,
  makeNpc,
  makeResource,
  makeStatBlock,
} from './fixtures';

const liveBlock = makeStatBlock([
  { id: 'a1', name: 'Smite', text: '', uses: 2 },
]);

describe('rest mirrors', () => {
  it('fall back to empty lists when the NPC or its fields are missing', () => {
    expect(shortRestMirror(undefined)).toEqual({
      resources: [],
      usage: {},
      block: undefined,
    });
    expect(longRestMirror(makeNpc())).toEqual({
      resources: [],
      block: undefined,
    });
  });

  it('carry the fresh NPC values', () => {
    const fresh = makeNpc({
      resources: [makeResource()],
      abilityUsage: { a1: 1 },
      monsterStatBlock: liveBlock,
    });
    expect(shortRestMirror(fresh)).toEqual({
      resources: fresh.resources,
      usage: fresh.abilityUsage,
      block: liveBlock,
    });
  });
});

describe('isLiveNpcEntry', () => {
  it.each([
    ['tracked', liveBlock, 'a1', true],
    ['unknown id', liveBlock, 'zz', false],
    ['no block', undefined, 'a1', false],
    [
      'untrackable',
      makeStatBlock([{ id: 'a1', name: 'Smite', text: '' }]),
      'a1',
      false,
    ],
  ])('%s', (_l, block, id, live) => {
    expect(isLiveNpcEntry(block, id)).toBe(live);
  });
});

describe('applyEntityShortRest', () => {
  it('adds no keys to a bare entity', () => {
    expect(applyEntityShortRest(makeEntity(), null)).toStrictEqual(
      makeEntity()
    );
    expect(
      applyEntityShortRest(makeEntity(), shortRestMirror(undefined))
    ).toStrictEqual(makeEntity());
  });

  it('unlinked: resets short-rest abilities and rests resources locally', () => {
    const entity = makeEntity({
      abilities: [
        makeAbility({ usedUses: 1, restType: 'short' }),
        makeAbility({ id: 'a2', usedUses: 1, restType: 'long' }),
        makeAbility({ id: 'a3', usedUses: 1 }),
      ],
      resources: [makeResource({ usesExpended: 3, shortRestReset: 1 })],
    });
    const next = applyEntityShortRest(entity, null);
    expect(next.abilities!.map(a => a.usedUses)).toEqual([0, 1, 1]);
    expect(next.abilities![1]).toBe(entity.abilities![1]);
    expect(next.resources![0].usesExpended).toBe(2);
  });

  it('linked: copies NPC usage and resources, drops deleted ones', () => {
    const entity = makeEntity({
      abilities: [
        makeAbility({ source: 'npc', usedUses: 2 }),
        makeAbility({ id: 'dead', source: 'npc' }),
        makeAbility({ id: 'own', usedUses: 1, restType: 'short' }),
      ],
      resources: [makeResource({ name: 'Mine' }), makeResource({ id: 'gone' })],
    });
    const next = applyEntityShortRest(entity, {
      resources: [makeResource({ usesExpended: 1, name: 'NPC' })],
      usage: { a1: 1 },
      block: liveBlock,
    });
    expect(next.abilities!.map(a => [a.id, a.usedUses])).toEqual([
      ['a1', 1],
      ['own', 0],
    ]);
    // Only usesExpended is copied; the entity keeps its own resource fields.
    expect(next.resources).toEqual([
      makeResource({ name: 'Mine', usesExpended: 1 }),
    ]);
  });

  it('linked NPC without a stat block drops every npc-sourced ability', () => {
    const entity = makeEntity({
      abilities: [makeAbility({ source: 'npc' }), makeAbility({ id: 'own' })],
    });
    const next = applyEntityShortRest(entity, shortRestMirror(makeNpc()));
    expect(next.abilities!.map(a => a.id)).toEqual(['own']);
  });

  it('linked npc ability without a usage entry reads 0', () => {
    const entity = makeEntity({
      abilities: [makeAbility({ source: 'npc', usedUses: 2 })],
    });
    const next = applyEntityShortRest(entity, {
      resources: [],
      usage: {},
      block: liveBlock,
    });
    expect(next.abilities![0].usedUses).toBe(0);
  });
});

describe('applyEntityLongRest', () => {
  const tired: EncounterEntity = makeEntity({
    currentHp: 2,
    maxHp: 10,
    tempHp: 3,
    deathSaves: { successes: 1, failures: 1, isStabilized: false },
    hasUsedReaction: true,
    concentrationSpell: 'Bless',
  });

  it('restores the fixed fields and adds no optional sections', () => {
    expect(applyEntityLongRest(tired, null)).toStrictEqual({
      ...tired,
      currentHp: 10,
      tempHp: 0,
      deathSaves: undefined,
      hasUsedReaction: false,
      concentrationSpell: undefined,
    });
  });

  it('resets slots, used spells, hit dice and legendary actions', () => {
    const next = applyEntityLongRest(
      {
        ...tired,
        spellcasting: {
          slots: { 1: { max: 2, used: 2 } },
          usedSpells: { Bless: 1 },
        } as unknown as EncounterEntity['spellcasting'],
        hitDice: {
          current: 1,
          max: 4,
        } as unknown as EncounterEntity['hitDice'],
        legendaryActions: { maxActions: 3, usedActions: 2, actions: [] },
      },
      null
    );
    expect(next.spellcasting).toEqual({
      slots: { 1: { max: 2, used: 0 } },
      usedSpells: {},
    });
    expect(next.hitDice).toEqual({ current: 4, max: 4 });
    expect(next.legendaryActions!.usedActions).toBe(0);
  });

  it('writes slots: undefined when the caster has none', () => {
    const next = applyEntityLongRest(
      {
        ...tired,
        spellcasting: {
          usedSpells: {},
        } as unknown as EncounterEntity['spellcasting'],
      },
      null
    );
    expect('slots' in next.spellcasting!).toBe(true);
  });

  it.each([
    ['unlinked keeps all', null, ['a1', 'dead', 'own']],
    [
      'linked without a block keeps all',
      { resources: [], block: undefined },
      ['a1', 'dead', 'own'],
    ],
    [
      'linked with a block drops deleted npc entries',
      { resources: [], block: liveBlock },
      ['a1', 'own'],
    ],
  ])('abilities: %s', (_l, mirror, ids) => {
    const next = applyEntityLongRest(
      makeEntity({
        abilities: [
          makeAbility({ source: 'npc', usedUses: 2 }),
          makeAbility({ id: 'dead', source: 'npc', usedUses: 1 }),
          makeAbility({ id: 'own', usedUses: 1 }),
        ],
      }),
      mirror
    );
    expect(next.abilities!.map(a => a.id)).toEqual(ids);
    expect(next.abilities!.every(a => a.usedUses === 0)).toBe(true);
  });

  it('resources: local long rest, or copy from the NPC', () => {
    const entity = makeEntity({
      resources: [
        makeResource({ usesExpended: 3 }),
        makeResource({ id: 'gone' }),
      ],
    });
    expect(
      applyEntityLongRest(entity, null).resources!.map(r => r.usesExpended)
    ).toEqual([0, 0]);
    expect(
      applyEntityLongRest(entity, {
        resources: [makeResource({ usesExpended: 1 })],
        block: undefined,
      }).resources
    ).toEqual([makeResource({ usesExpended: 1 })]);
  });
});
