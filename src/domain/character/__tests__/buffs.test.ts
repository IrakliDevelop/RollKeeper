import { describe, expect, it } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  BuffEffect,
  CharacterState,
  TemporaryBuff,
} from '@/types/character';
import type { RuleEnv } from '@/domain/character/env';
import {
  addBuff,
  clearAllBuffs,
  deleteBuff,
  toggleBuff,
  updateBuff,
} from '@/domain/character/buffs';

const OLD = '2026-01-01T00:00:00.000Z';
const NOW = '2026-12-09T12:00:00.000Z';
const env: RuleEnv = { now: NOW, newId: () => 'new-buff' };

const effect = (overrides: Partial<BuffEffect>): BuffEffect => ({
  id: 'effect',
  targetStat: 'ac',
  mode: 'add',
  value: 0,
  ...overrides,
});

const buff = (
  id: string,
  effects: BuffEffect[],
  isActive = false
): TemporaryBuff => ({
  id,
  name: id,
  isActive,
  effects,
  createdAt: OLD,
  updatedAt: OLD,
});

const stoneskin = buff('stoneskin', [
  effect({ targetStat: 'tempHp', mode: 'grant', value: 10 }),
  effect({ targetStat: 'damageResistance', targetDamageType: 'slashing' }),
  effect({ targetStat: 'damageImmunity', targetDamageType: 'poison' }),
  effect({ targetStat: 'conditionImmunity', targetCondition: 'frightened' }),
]);

const bless = buff('bless', [effect({ targetStat: 'attackBonus', value: 2 })]);

const hero = (overrides: Partial<CharacterState> = {}): CharacterState =>
  makeCharacter({
    hitPoints: { current: 30, max: 44, temporary: 4, calculationMode: 'auto' },
    damageResistances: ['fire'],
    damageImmunities: [],
    conditionImmunities: ['charmed'],
    temporaryBuffs: [stoneskin, bless],
    ...overrides,
  });

// An older save that predates a field: the type says required, the data lacks it.
const withoutField = (field: keyof CharacterState) =>
  ({ ...hero(), [field]: undefined }) as unknown as CharacterState;

const snapshot = (c: CharacterState) => JSON.parse(JSON.stringify(c));

describe('addBuff', () => {
  const haste = { name: 'Haste', isActive: true, effects: [], source: 'Wiz' };

  it('appends the buff with env id and timestamps', () => {
    const before = hero();
    const next = addBuff(before, { buff: haste }, env);
    expect(next.temporaryBuffs).toHaveLength(3);
    expect(next.temporaryBuffs?.[0]).toBe(before.temporaryBuffs?.[0]);
    expect(next.temporaryBuffs?.[2]).toEqual({
      ...haste,
      id: 'new-buff',
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it('starts a list when the character has none', () => {
    const next = addBuff(withoutField('temporaryBuffs'), { buff: haste }, env);
    expect(next.temporaryBuffs?.map(b => b.id)).toEqual(['new-buff']);
  });

  it('does not apply effects or mutate the input', () => {
    const before = hero();
    const copy = snapshot(before);
    const next = addBuff(before, { buff: haste }, env);
    expect(next.hitPoints).toBe(before.hitPoints);
    expect(snapshot(before)).toEqual(copy);
  });
});

describe('updateBuff', () => {
  it('merges updates into the matching buff and stamps env.now', () => {
    const before = hero();
    const next = updateBuff(
      before,
      { id: 'bless', updates: { name: 'Bless (upcast)' } },
      env
    );
    expect(next.temporaryBuffs?.[0]).toBe(before.temporaryBuffs?.[0]);
    expect(next.temporaryBuffs?.[1]).toMatchObject({
      name: 'Bless (upcast)',
      updatedAt: NOW,
      createdAt: OLD,
    });
  });

  it('copies the list even for an unknown id', () => {
    const before = hero();
    const next = updateBuff(before, { id: 'nope', updates: {} }, env);
    expect(next).not.toBe(before);
    expect(next.temporaryBuffs).toEqual(before.temporaryBuffs);
    expect(next.temporaryBuffs?.[0]).toBe(before.temporaryBuffs?.[0]);
  });

  it('does not mutate the input', () => {
    const before = hero();
    const copy = snapshot(before);
    updateBuff(before, { id: 'bless', updates: { name: 'X' } }, env);
    expect(snapshot(before)).toEqual(copy);
  });
});

describe('deleteBuff and clearAllBuffs', () => {
  it('removes the matching buff only', () => {
    const next = deleteBuff(hero(), { id: 'bless' });
    expect(next.temporaryBuffs?.map(b => b.id)).toEqual(['stoneskin']);
  });

  it('handles a character without a buff list', () => {
    const next = deleteBuff(withoutField('temporaryBuffs'), { id: 'bless' });
    expect(next.temporaryBuffs).toEqual([]);
  });

  it('clears every buff without touching effects', () => {
    const before = hero();
    const next = clearAllBuffs(before);
    expect(next.temporaryBuffs).toEqual([]);
    expect(next.hitPoints).toBe(before.hitPoints);
  });

  it('does not mutate the input', () => {
    const before = hero();
    const copy = snapshot(before);
    deleteBuff(before, { id: 'bless' });
    clearAllBuffs(before);
    expect(snapshot(before)).toEqual(copy);
  });
});

describe('toggleBuff', () => {
  it('returns the same character for an unknown id', () => {
    const before = hero();
    expect(toggleBuff(before, { id: 'nope' }, env)).toBe(before);
    const none = withoutField('temporaryBuffs');
    expect(toggleBuff(none, { id: 'nope' }, env)).toBe(none);
  });

  it('switches the buff on with env.now', () => {
    const before = hero();
    const next = toggleBuff(before, { id: 'stoneskin' }, env);
    expect(next.temporaryBuffs?.[0]).toMatchObject({
      isActive: true,
      updatedAt: NOW,
    });
    expect(next.temporaryBuffs?.[1]).toBe(before.temporaryBuffs?.[1]);
  });

  it('applies every effect when switched on', () => {
    const next = toggleBuff(hero(), { id: 'stoneskin' }, env);
    expect(next.hitPoints.temporary).toBe(10);
    expect(next.damageResistances).toEqual(['fire', 'slashing']);
    expect(next.damageImmunities).toEqual(['poison']);
    expect(next.conditionImmunities).toEqual(['charmed', 'frightened']);
  });

  it('keeps higher temp HP and does not duplicate list entries', () => {
    const before = hero({
      hitPoints: {
        current: 30,
        max: 44,
        temporary: 15,
        calculationMode: 'auto',
      },
      damageResistances: ['slashing'],
      damageImmunities: ['poison'],
      conditionImmunities: ['frightened'],
    });
    const next = toggleBuff(before, { id: 'stoneskin' }, env);
    expect(next.hitPoints.temporary).toBe(15);
    expect(next.damageResistances).toEqual(['slashing']);
    expect(next.damageImmunities).toEqual(['poison']);
    expect(next.conditionImmunities).toEqual(['frightened']);
  });

  it('removes every effect when switched off', () => {
    const before = hero({
      hitPoints: {
        current: 30,
        max: 44,
        temporary: 4,
        calculationMode: 'auto',
      },
      damageResistances: ['fire', 'slashing'],
      damageImmunities: ['poison'],
      conditionImmunities: ['charmed', 'frightened'],
      temporaryBuffs: [{ ...stoneskin, isActive: true }, bless],
    });
    const next = toggleBuff(before, { id: 'stoneskin' }, env);
    expect(next.temporaryBuffs?.[0].isActive).toBe(false);
    expect(next.hitPoints.temporary).toBe(0);
    expect(next.damageResistances).toEqual(['fire']);
    expect(next.damageImmunities).toEqual([]);
    expect(next.conditionImmunities).toEqual(['charmed']);
  });

  it('subtracts granted temp HP when switched off', () => {
    const before = hero({
      hitPoints: {
        current: 30,
        max: 44,
        temporary: 12,
        calculationMode: 'auto',
      },
      temporaryBuffs: [{ ...stoneskin, isActive: true }],
    });
    const next = toggleBuff(before, { id: 'stoneskin' }, env);
    expect(next.hitPoints.temporary).toBe(2);
  });

  it('ignores temp HP effects that are not grants', () => {
    const add = buff('aid', [
      effect({ targetStat: 'tempHp', mode: 'add', value: 5 }),
    ]);
    const next = toggleBuff(
      hero({ temporaryBuffs: [add] }),
      { id: 'aid' },
      env
    );
    expect(next.hitPoints.temporary).toBe(4);
  });

  it('ignores list effects without a target', () => {
    const blank = buff('blank', [
      effect({ targetStat: 'damageResistance' }),
      effect({ targetStat: 'damageImmunity' }),
      effect({ targetStat: 'conditionImmunity' }),
    ]);
    const before = hero({ temporaryBuffs: [blank] });
    const next = toggleBuff(before, { id: 'blank' }, env);
    expect(next.damageResistances).toEqual(['fire']);
    expect(next.damageImmunities).toEqual([]);
    expect(next.conditionImmunities).toEqual(['charmed']);
  });

  it('copies hit points and defense lists even without effects', () => {
    const before = hero();
    const next = toggleBuff(before, { id: 'bless' }, env);
    expect(next.hitPoints).not.toBe(before.hitPoints);
    expect(next.hitPoints).toEqual(before.hitPoints);
    expect(next.damageResistances).not.toBe(before.damageResistances);
    expect(next.damageImmunities).not.toBe(before.damageImmunities);
    expect(next.conditionImmunities).not.toBe(before.conditionImmunities);
    expect(next.damageResistances).toEqual(before.damageResistances);
  });

  it('fills missing defense lists with empty ones', () => {
    const before = withoutField('damageResistances');
    const next = toggleBuff(before, { id: 'bless' }, env);
    expect(next.damageResistances).toEqual([]);
  });

  it('does not mutate the input', () => {
    const before = hero();
    const copy = snapshot(before);
    toggleBuff(before, { id: 'stoneskin' }, env);
    expect(snapshot(before)).toEqual(copy);
  });
});
