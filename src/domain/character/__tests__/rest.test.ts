import { describe, expect, it } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ExtendedFeature,
  MagicItem,
  TemporaryBuff,
  TrackableTrait,
  Weapon,
} from '@/types/character';
import type { Summon } from '@/types/summon';
import type { RuleEnv } from '@/domain/character/env';
import { takeLongRest, takeShortRest } from '@/domain/character/rest';

const OLD = '2026-01-01T00:00:00.000Z';
const NOW = '2026-12-09T12:00:00.000Z';
const env: RuleEnv = { now: NOW, newId: () => 'fixed-id' };

const trait = (id: string, restType: 'short' | 'long'): TrackableTrait => ({
  id,
  name: id,
  maxUses: 2,
  usedUses: 2,
  restType,
  createdAt: OLD,
  updatedAt: OLD,
});

const feature = (
  id: string,
  restType: 'short' | 'long',
  isPassive = false
): ExtendedFeature => ({
  ...trait(id, restType),
  sourceType: 'class',
  displayOrder: 0,
  isPassive,
});

const charge = (id: string, restType: 'short' | 'long' | 'dawn') => ({
  id,
  name: id,
  maxCharges: 3,
  usedCharges: 2,
  restType,
});

const weapon = (id: string, charges?: ReturnType<typeof charge>[]) =>
  ({
    id,
    name: id,
    isEquipped: true,
    charges,
    createdAt: OLD,
    updatedAt: OLD,
  }) as unknown as Weapon;

const magicItem = (id: string, charges?: ReturnType<typeof charge>[]) =>
  ({ id, name: id, charges, createdAt: OLD, updatedAt: OLD }) as MagicItem;

const buff = (id: string, isActive: boolean): TemporaryBuff => ({
  id,
  name: id,
  isActive,
  effects: [],
  createdAt: OLD,
  updatedAt: OLD,
});

const summon = (id: string) =>
  ({
    id,
    entity: {
      currentHp: 3,
      maxHp: 15,
      tempHp: 4,
      conditions: [
        { name: 'Prone', source: 'player' },
        { name: 'Marked', source: 'dm' },
      ],
    },
  }) as unknown as Summon;

// A level 5 Fighter / level 1 Paladin: Second Wind (one use per short rest),
// Action Surge (all on a short rest), Lay on Hands (long rest only).
const tired = (): CharacterState =>
  makeCharacter({
    classes: [
      { className: 'Fighter', level: 5, isCustom: false, hitDie: 10 },
      { className: 'Paladin', level: 1, isCustom: false, hitDie: 10 },
    ] as CharacterState['classes'],
    hitPoints: {
      current: 10,
      max: 44,
      temporary: 6,
      calculationMode: 'auto',
      deathSaves: { successes: 1, failures: 2, isStabilized: false },
    },
    trackableTraits: [
      trait('short-trait', 'short'),
      trait('long-trait', 'long'),
    ],
    extendedFeatures: [
      feature('short-feature', 'short'),
      feature('long-feature', 'long'),
      feature('passive-feature', 'short', true),
    ],
    weapons: [
      weapon('mixed', [charge('burst', 'short'), charge('ignite', 'long')]),
      weapon('long-only', [charge('flare', 'long')]),
      weapon('empty', []),
      weapon('plain'),
    ],
    magicItems: [
      magicItem('ring', [charge('shield', 'short')]),
      magicItem('wand', [charge('spark', 'dawn')]),
      magicItem('cloak'),
    ],
    spells: [
      { id: 'misty', name: 'Misty Step', freeCastsUsed: 1 },
      { id: 'light', name: 'Light' },
    ] as unknown as CharacterState['spells'],
    spellSlots: {
      ...makeCharacter().spellSlots,
      1: { max: 4, used: 3 },
      3: { max: 2, used: 2 },
    },
    pactMagic: { slots: { max: 2, used: 2 }, level: 3 },
    hitDicePools: { d10: { max: 5, used: 3 }, d8: { max: 1, used: 1 } },
    reaction: { hasUsedReaction: true },
    isTempACActive: true,
    classResources: {
      'second-wind': { usesExpended: 2 },
      'action-surge': { usesExpended: 1 },
      'lay-on-hands': { usesExpended: 5 },
      'stale-resource': { usesExpended: 3 },
    },
    temporaryBuffs: [buff('bless', true), buff('haste', false)],
    summons: [summon('wolf')],
    daysSpent: 4,
  });

// Deep copy to compare against after a rule runs, to prove it did not mutate.
const snapshot = (c: CharacterState) => JSON.parse(JSON.stringify(c));

// An older save that predates a field: the type says required, the data lacks it.
const withoutField = (field: keyof CharacterState) =>
  ({ ...tired(), [field]: undefined }) as unknown as CharacterState;

describe('takeShortRest', () => {
  it('resets short-rest traits and active features only', () => {
    const next = takeShortRest(tired(), undefined, env);
    expect(next.trackableTraits.map(t => t.usedUses)).toEqual([0, 2]);
    expect(next.extendedFeatures.map(f => f.usedUses)).toEqual([0, 2, 2]);
  });

  it('keeps unchanged traits and features by reference', () => {
    const before = tired();
    const next = takeShortRest(before, undefined, env);
    expect(next.trackableTraits[1]).toBe(before.trackableTraits[1]);
    expect(next.extendedFeatures[1]).toBe(before.extendedFeatures[1]);
    expect(next.extendedFeatures[2]).toBe(before.extendedFeatures[2]);
  });

  it('resets short-rest weapon charges and stamps env.now', () => {
    const before = tired();
    const next = takeShortRest(before, undefined, env);
    expect(next.weapons[0].charges?.map(c => c.usedCharges)).toEqual([0, 2]);
    expect(next.weapons[0].updatedAt).toBe(NOW);
    expect(next.weapons[0].charges?.[1]).toBe(before.weapons[0].charges?.[1]);
  });

  it('leaves weapons without short-rest charges untouched', () => {
    const before = tired();
    const next = takeShortRest(before, undefined, env);
    expect(next.weapons[1]).toBe(before.weapons[1]);
    expect(next.weapons[2]).toBe(before.weapons[2]);
    expect(next.weapons[3]).toBe(before.weapons[3]);
  });

  it('resets short-rest magic item charges, not dawn ones', () => {
    const before = tired();
    const next = takeShortRest(before, undefined, env);
    expect(next.magicItems[0].charges?.[0].usedCharges).toBe(0);
    expect(next.magicItems[0].updatedAt).toBe(NOW);
    expect(next.magicItems[1]).toBe(before.magicItems[1]);
    expect(next.magicItems[2]).toBe(before.magicItems[2]);
  });

  it('restores pact magic and the reaction', () => {
    const next = takeShortRest(tired(), undefined, env);
    expect(next.pactMagic).toEqual({ slots: { max: 2, used: 0 }, level: 3 });
    expect(next.reaction).toEqual({ hasUsedReaction: false });
  });

  it('leaves a missing pact magic missing', () => {
    const before = makeCharacter({ pactMagic: undefined });
    expect(takeShortRest(before, undefined, env).pactMagic).toBeUndefined();
  });

  it('applies each class resource short-rest rule', () => {
    const next = takeShortRest(tired(), undefined, env);
    expect(next.classResources).toEqual({
      'second-wind': { usesExpended: 1 },
      'action-surge': { usesExpended: 0 },
      'lay-on-hands': { usesExpended: 5 },
      'stale-resource': { usesExpended: 3 },
    });
  });

  it('never takes a one-use reset below zero, and adds missing entries', () => {
    const next = takeShortRest(withoutField('classResources'), undefined, env);
    expect(next.classResources).toEqual({
      'second-wind': { usesExpended: 0 },
      'action-surge': { usesExpended: 0 },
    });
  });

  it('does not touch long-rest state', () => {
    const before = tired();
    const next = takeShortRest(before, undefined, env);
    expect(next.spellSlots).toBe(before.spellSlots);
    expect(next.hitDicePools).toBe(before.hitDicePools);
    expect(next.hitPoints).toBe(before.hitPoints);
    expect(next.spells).toBe(before.spells);
    expect(next.temporaryBuffs).toBe(before.temporaryBuffs);
    expect(next.summons).toBe(before.summons);
    expect(next.isTempACActive).toBe(true);
    expect(next.daysSpent).toBe(4);
  });

  it('does not mutate the input character', () => {
    const before = tired();
    const copy = snapshot(before);
    takeShortRest(before, undefined, env);
    expect(snapshot(before)).toEqual(copy);
  });
});

describe('takeLongRest', () => {
  it('resets every trait and every non-passive feature', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.trackableTraits.map(t => t.usedUses)).toEqual([0, 0]);
    expect(next.extendedFeatures.map(f => f.usedUses)).toEqual([0, 0, 2]);
  });

  it('resets every weapon and magic item charge and stamps env.now', () => {
    const before = tired();
    const next = takeLongRest(before, undefined, env);
    expect(next.weapons[0].charges?.map(c => c.usedCharges)).toEqual([0, 0]);
    expect(next.weapons[1].charges?.[0].usedCharges).toBe(0);
    expect(next.weapons[1].updatedAt).toBe(NOW);
    expect(next.weapons[2]).toBe(before.weapons[2]);
    expect(next.weapons[3]).toBe(before.weapons[3]);
    expect(next.magicItems[1].charges?.[0].usedCharges).toBe(0);
    expect(next.magicItems[1].updatedAt).toBe(NOW);
    expect(next.magicItems[2]).toBe(before.magicItems[2]);
  });

  it('resets free casts, keeping spells without any by reference', () => {
    const before = tired();
    const next = takeLongRest(before, undefined, env);
    expect(next.spells[0].freeCastsUsed).toBe(0);
    expect(next.spells[1]).toBe(before.spells[1]);
  });

  it('restores every spell slot level and pact magic', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.spellSlots[1]).toEqual({ max: 4, used: 0 });
    expect(next.spellSlots[3]).toEqual({ max: 2, used: 0 });
    expect(next.pactMagic?.slots.used).toBe(0);
  });

  it('restores every hit die pool', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.hitDicePools).toEqual({
      d10: { max: 5, used: 0 },
      d8: { max: 1, used: 0 },
    });
  });

  it('heals to full, drops temp HP and clears death saves', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.hitPoints.current).toBe(44);
    expect(next.hitPoints.temporary).toBe(0);
    expect(next.hitPoints.deathSaves).toBeUndefined();
    expect('deathSaves' in next.hitPoints).toBe(true);
  });

  it('restores the reaction and switches temp AC off', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.reaction).toEqual({ hasUsedReaction: false });
    expect(next.isTempACActive).toBe(false);
  });

  it('restores every stored class resource', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.classResources).toEqual({
      'second-wind': { usesExpended: 0 },
      'action-surge': { usesExpended: 0 },
      'lay-on-hands': { usesExpended: 0 },
      'stale-resource': { usesExpended: 0 },
    });
    const none = takeLongRest(withoutField('classResources'), undefined, env);
    expect(none.classResources).toEqual({});
  });

  it('switches active buffs off with env.now and keeps inactive ones', () => {
    const before = tired();
    const next = takeLongRest(before, undefined, env);
    expect(next.temporaryBuffs?.[0]).toMatchObject({
      id: 'bless',
      isActive: false,
      updatedAt: NOW,
    });
    expect(next.temporaryBuffs?.[1]).toBe(before.temporaryBuffs?.[1]);
    const none = takeLongRest(withoutField('temporaryBuffs'), undefined, env);
    expect(none.temporaryBuffs).toEqual([]);
  });

  it('heals summons and keeps only DM conditions', () => {
    const next = takeLongRest(tired(), undefined, env);
    expect(next.summons?.[0].entity).toMatchObject({
      currentHp: 15,
      tempHp: 0,
      conditions: [{ name: 'Marked', source: 'dm' }],
    });
    const none = takeLongRest(withoutField('summons'), undefined, env);
    expect(none.summons).toBeUndefined();
  });

  it('counts a day spent', () => {
    expect(takeLongRest(tired(), undefined, env).daysSpent).toBe(5);
    const fresh = withoutField('daysSpent');
    expect(takeLongRest(fresh, undefined, env).daysSpent).toBe(1);
  });

  it('does not mutate the input character', () => {
    const before = tired();
    const copy = snapshot(before);
    takeLongRest(before, undefined, env);
    expect(snapshot(before)).toEqual(copy);
  });
});
