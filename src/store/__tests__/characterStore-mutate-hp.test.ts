import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import { calculateMaxHP } from '@/utils/hpCalculations';
import type { CharacterState } from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

// Fighter 5 (d10), Con 14: auto max HP is 44.
const AUTO_MAX = calculateMaxHP(
  { name: 'Fighter', isCustom: false, spellcaster: 'none', hitDie: 10 },
  5,
  14
);

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-hp',
    hitPoints: {
      current: 20,
      max: 30,
      temporary: 0,
      calculationMode: 'manual',
    },
  });

const dyingCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-hp',
    hitPoints: {
      current: 0,
      max: 30,
      temporary: 0,
      calculationMode: 'manual',
      deathSaves: { successes: 1, failures: 2, isStabilized: false },
    },
  });

const autoCharacter = (max: number) => (): CharacterState =>
  makeCharacter({
    id: 'mutate-hp',
    hitPoints: { current: 20, max, temporary: 0, calculationMode: 'auto' },
  });

describeMutateActions(
  'HP and death save actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'applyHealingToCharacter',
      run: s => s.applyHealingToCharacter(5),
      touched: ['hitPoints'],
      check: c => expect(c.hitPoints.current).toBe(25),
    },
    {
      name: 'applyHealingToCharacter (at 0 HP clears death saves)',
      base: dyingCharacter,
      run: s => s.applyHealingToCharacter(3),
      touched: ['hitPoints'],
      check: c => {
        expect(c.hitPoints.current).toBe(3);
        expect(c.hitPoints.deathSaves).toBeUndefined();
      },
    },
    {
      name: 'applyHealingToCharacter (0 healing still writes)',
      run: s => s.applyHealingToCharacter(0),
      touched: [],
      check: (c, before) => expect(c.hitPoints).toBe(before.hitPoints),
    },
    {
      name: 'addTemporaryHPToCharacter',
      run: s => s.addTemporaryHPToCharacter(7),
      touched: ['hitPoints'],
      check: c => expect(c.hitPoints.temporary).toBe(7),
    },
    {
      name: 'addTemporaryHPToCharacter (0 still writes)',
      run: s => s.addTemporaryHPToCharacter(0),
      touched: [],
      check: (c, before) => expect(c.hitPoints).toBe(before.hitPoints),
    },
    {
      name: 'resetDeathSavingThrows',
      base: dyingCharacter,
      run: s => s.resetDeathSavingThrows(),
      touched: ['hitPoints'],
      check: c => {
        expect(c.hitPoints.deathSaves).toBeUndefined();
        expect(c.hitPoints.current).toBe(0);
      },
    },
    {
      name: 'toggleHPCalculationMode (manual to auto)',
      run: s => s.toggleHPCalculationMode(),
      touched: ['hitPoints'],
      check: c =>
        expect(c.hitPoints).toEqual({
          current: 20,
          max: AUTO_MAX,
          temporary: 0,
          calculationMode: 'auto',
          manualMaxOverride: undefined,
        }),
    },
    {
      name: 'toggleHPCalculationMode (auto to manual)',
      base: autoCharacter(40),
      run: s => s.toggleHPCalculationMode(),
      touched: ['hitPoints'],
      check: c =>
        expect(c.hitPoints).toEqual({
          current: 20,
          max: 40,
          temporary: 0,
          calculationMode: 'manual',
          manualMaxOverride: 40,
        }),
    },
    {
      name: 'recalculateMaxHP',
      base: autoCharacter(1),
      run: s => s.recalculateMaxHP(),
      touched: ['hitPoints'],
      check: c => {
        expect(c.hitPoints.max).toBe(AUTO_MAX);
        expect(c.hitPoints.calculationMode).toBe('auto');
      },
    },
  ],
  [
    { name: 'recalculateMaxHP (manual mode)', run: s => s.recalculateMaxHP() },
    {
      name: 'recalculateMaxHP (max already current)',
      base: autoCharacter(AUTO_MAX),
      run: s => s.recalculateMaxHP(),
    },
  ]
);
