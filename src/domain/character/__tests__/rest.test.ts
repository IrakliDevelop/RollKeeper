import { describe, expect, it } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  BuffEffect,
  CharacterState,
  ExtendedFeature,
  MagicItem,
  TemporaryBuff,
  TrackableTrait,
  Weapon,
} from '@/types/character';
import type { Summon } from '@/types/summon';
import type { RuleEnv } from '@/domain/character/env';
import { toggleBuff } from '@/domain/character/buffs';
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

describe('takeLongRest buff effects', () => {
  const effect = (
    targetStat: BuffEffect['targetStat'],
    extra: Partial<BuffEffect> = {}
  ): BuffEffect => ({
    id: `${targetStat}-effect`,
    targetStat,
    mode: 'add',
    value: 0,
    ...extra,
  });

  const withEffects = (
    id: string,
    isActive: boolean,
    effects: BuffEffect[]
  ): TemporaryBuff => ({ ...buff(id, isActive), effects });

  const rage = (isActive = true) =>
    withEffects(
      'rage',
      isActive,
      ['bludgeoning', 'piercing', 'slashing'].map(type =>
        effect('damageResistance', { targetDamageType: type })
      )
    );
  const fireWard = (isActive = true) =>
    withEffects('fire-ward', isActive, [
      effect('damageImmunity', { targetDamageType: 'fire' }),
    ]);
  const fearless = (isActive = true) =>
    withEffects('fearless', isActive, [
      effect('conditionImmunity', { targetCondition: 'frightened' }),
    ]);
  const wildShape = (isActive = true) =>
    withEffects('wild-shape', isActive, [
      effect('tempHp', { mode: 'grant', value: 12 }),
    ]);
  const haste = (isActive = true) =>
    withEffects('haste', isActive, [effect('ac', { value: 2 })]);

  // A character whose active buffs were switched on through the toggle, so
  // the defense lists and temp HP carry their effects.
  const buffed = (buffs: TemporaryBuff[]): CharacterState => {
    const base = makeCharacter({
      hitPoints: {
        current: 20,
        max: 44,
        temporary: 3,
        calculationMode: 'auto',
      },
      damageResistances: ['cold'],
      damageImmunities: ['poison'],
      conditionImmunities: ['charmed'],
      temporaryBuffs: buffs.map(b => ({ ...b, isActive: false })),
    });
    const switchedOn = buffs
      .filter(b => b.isActive)
      .reduce((c, b) => toggleBuff(c, { id: b.id }, env), base);
    // Put the original buff objects back so inactive ones carry known refs.
    return { ...switchedOn, temporaryBuffs: buffs };
  };

  // What the player gets by switching every active buff off, then resting.
  const toggledOffThenRested = (character: CharacterState) =>
    takeLongRest(
      (character.temporaryBuffs || [])
        .filter(b => b.isActive)
        .reduce((c, b) => toggleBuff(c, { id: b.id }, env), character),
      undefined,
      env
    );

  it('removes an active damage resistance buff', () => {
    const before = buffed([rage()]);
    expect(before.damageResistances).toEqual([
      'cold',
      'bludgeoning',
      'piercing',
      'slashing',
    ]);
    const next = takeLongRest(before, undefined, env);
    expect(next.damageResistances).toEqual(['cold']);
    expect(next).toEqual(toggledOffThenRested(before));
  });

  it('removes an active damage immunity buff', () => {
    const before = buffed([fireWard()]);
    expect(before.damageImmunities).toEqual(['poison', 'fire']);
    const next = takeLongRest(before, undefined, env);
    expect(next.damageImmunities).toEqual(['poison']);
    expect(next).toEqual(toggledOffThenRested(before));
  });

  it('removes an active condition immunity buff', () => {
    const before = buffed([fearless()]);
    expect(before.conditionImmunities).toEqual(['charmed', 'frightened']);
    const next = takeLongRest(before, undefined, env);
    expect(next.conditionImmunities).toEqual(['charmed']);
    expect(next).toEqual(toggledOffThenRested(before));
  });

  it('still ends a temp HP buff at full HP and no temp HP', () => {
    const before = buffed([wildShape()]);
    expect(before.hitPoints.temporary).toBe(12);
    const next = takeLongRest(before, undefined, env);
    expect(next.hitPoints).toMatchObject({ current: 44, temporary: 0 });
    expect(next.temporaryBuffs?.[0]).toMatchObject({ isActive: false });
    expect(next).toEqual(toggledOffThenRested(before));
  });

  it('switches a plain stat bonus buff off and leaves the lists alone', () => {
    const before = buffed([haste()]);
    const next = takeLongRest(before, undefined, env);
    expect(next.temporaryBuffs?.[0]).toMatchObject({
      isActive: false,
      updatedAt: NOW,
    });
    expect(next.damageResistances).toEqual(['cold']);
    expect(next.damageImmunities).toEqual(['poison']);
    expect(next.conditionImmunities).toEqual(['charmed']);
    expect(next).toEqual(toggledOffThenRested(before));
  });

  it('leaves inactive buffs and their entries alone', () => {
    const before = buffed([fireWard(false), rage(), fearless(false)]);
    // An inactive buff whose entry is on the sheet for another reason.
    const withEntry = { ...before, damageImmunities: ['poison', 'fire'] };
    const next = takeLongRest(withEntry, undefined, env);
    expect(next.temporaryBuffs?.[0]).toBe(before.temporaryBuffs?.[0]);
    expect(next.temporaryBuffs?.[2]).toBe(before.temporaryBuffs?.[2]);
    expect(next.temporaryBuffs?.map(b => b.id)).toEqual([
      'fire-ward',
      'rage',
      'fearless',
    ]);
    expect(next.temporaryBuffs?.[1]).toMatchObject({
      isActive: false,
      updatedAt: NOW,
    });
    expect(next.damageResistances).toEqual(['cold']);
    expect(next.damageImmunities).toEqual(['poison', 'fire']);
    expect(next.conditionImmunities).toEqual(['charmed']);
    expect(next).toEqual(toggledOffThenRested(withEntry));
  });

  it('removes the effects of two active buffs', () => {
    const before = buffed([rage(), wildShape(false), fearless()]);
    const next = takeLongRest(before, undefined, env);
    expect(next.damageResistances).toEqual(['cold']);
    expect(next.conditionImmunities).toEqual(['charmed']);
    expect(next.temporaryBuffs?.every(b => !b.isActive)).toBe(true);
    expect(next.temporaryBuffs?.[1]).toBe(before.temporaryBuffs?.[1]);
    expect(next).toEqual(toggledOffThenRested(before));
  });

  // Known limit, same as the toggle: an entry is removed by value, even if
  // the character also has it for another reason.
  it('removes a buff entry the character also had on its own', () => {
    const before = {
      ...buffed([rage()]),
      damageResistances: ['bludgeoning', 'piercing', 'slashing'],
    };
    const next = takeLongRest(before, undefined, env);
    expect(next.damageResistances).toEqual([]);
  });

  it('does not mutate the input character', () => {
    const before = buffed([rage(), fireWard(), wildShape()]);
    const copy = snapshot(before);
    takeLongRest(before, undefined, env);
    expect(snapshot(before)).toEqual(copy);
  });
});
