import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import { CONDITION_ICON_NAMES } from '@/utils/conditionIconRegistry';
import type { CharacterState } from '@/types/character';
import type { Summon } from '@/types/summon';
import { describeMutateActions } from './characterStore-mutate.harness';

const summon = (id: string, requiresConcentration: boolean): Summon =>
  ({
    id,
    type: 'summon',
    entity: {},
    sourceSpellName: 'Summon Beast',
    requiresConcentration,
    createdAt: '2026-01-01T00:00:00.000Z',
  }) as unknown as Summon;

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-conditions',
    // With classes set, loading keeps the stored hit dice pools as is.
    classes: [
      {
        className: 'Fighter',
        level: 5,
        isCustom: false,
        spellcaster: 'none',
        hitDie: 10,
      },
      {
        className: 'Rogue',
        level: 2,
        isCustom: false,
        spellcaster: 'none',
        hitDie: 8,
      },
    ],
    level: 7,
    totalLevel: 7,
    hitDicePools: { d10: { max: 5, used: 3 }, d8: { max: 2, used: 1 } },
    concentration: {
      isConcentrating: true,
      spellName: 'Bless',
      spellId: 'bless',
      castAt: 1,
      startedAt: '2026-01-01T00:00:00.000Z',
    },
    summons: [summon('kept', false), summon('dropped', true)],
    conditionsAndDiseases: {
      activeConditions: [
        {
          id: 'poisoned-1',
          name: 'Poisoned',
          source: 'PHB',
          description: 'Disadvantage on attacks.',
          stackable: false,
          count: 1,
          appliedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      activeDiseases: [
        {
          id: 'sewer-plague-1',
          name: 'Sewer Plague',
          source: 'DMG',
          description: 'Fatigue.',
          appliedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      exhaustionVariant: '2014',
    },
  });

describeMutateActions(
  'hit dice, concentration, condition and disease actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'useHitDie',
      run: s => s.useHitDie('d10'),
      touched: ['hitDicePools'],
      check: c => {
        expect(c.hitDicePools?.d10).toEqual({ max: 5, used: 4 });
        expect(c.hitDicePools?.d8).toEqual({ max: 2, used: 1 });
      },
    },
    {
      name: 'useHitDie (clamped to remaining)',
      run: s => s.useHitDie('d10', 9),
      touched: ['hitDicePools'],
      check: c => expect(c.hitDicePools?.d10).toEqual({ max: 5, used: 5 }),
    },
    {
      name: 'useHitDie (unknown die still writes)',
      run: s => s.useHitDie('d12'),
      touched: ['hitDicePools'],
      check: (c, before) => expect(c.hitDicePools).toEqual(before.hitDicePools),
    },
    {
      name: 'restoreHitDice',
      run: s => s.restoreHitDice('d10', 2),
      touched: ['hitDicePools'],
      check: c => expect(c.hitDicePools?.d10).toEqual({ max: 5, used: 1 }),
    },
    {
      name: 'restoreHitDice (none spent still writes)',
      base: () => ({
        ...baseCharacter(),
        hitDicePools: { d10: { max: 5, used: 0 } },
      }),
      run: s => s.restoreHitDice('d10'),
      touched: ['hitDicePools'],
      check: c => expect(c.hitDicePools?.d10).toEqual({ max: 5, used: 0 }),
    },
    {
      name: 'resetAllHitDice',
      run: s => s.resetAllHitDice(),
      touched: ['hitDicePools'],
      check: c =>
        expect(c.hitDicePools).toEqual({
          d10: { max: 5, used: 0 },
          d8: { max: 2, used: 0 },
        }),
    },
    {
      // Implemented on the store but not declared on CharacterStore.
      name: 'resetHalfHitDice',
      run: s =>
        (s as unknown as { resetHalfHitDice: () => void }).resetHalfHitDice(),
      touched: ['hitDicePools'],
      check: c =>
        expect(c.hitDicePools).toEqual({
          d10: { max: 5, used: 2 },
          d8: { max: 2, used: 1 },
        }),
    },
    {
      name: 'startConcentration',
      run: s => s.startConcentration('Hold Person', 'hold-person', 2),
      touched: ['concentration'],
      check: c =>
        expect(c.concentration).toMatchObject({
          isConcentrating: true,
          spellName: 'Hold Person',
          spellId: 'hold-person',
          castAt: 2,
          startedAt: expect.any(String),
        }),
    },
    {
      name: 'stopConcentration',
      run: s => s.stopConcentration(),
      touched: ['concentration', 'summons'],
      check: c => {
        expect(c.concentration).toEqual({
          isConcentrating: false,
          spellName: undefined,
          spellId: undefined,
          castAt: undefined,
          startedAt: undefined,
        });
        expect(c.summons?.map(s => s.id)).toEqual(['kept']);
      },
    },
    {
      name: 'stopConcentration (no summons)',
      base: () => ({ ...baseCharacter(), summons: undefined }),
      run: s => s.stopConcentration(),
      touched: ['concentration', 'summons'],
      check: c => expect(c.summons).toEqual([]),
    },
    {
      name: 'addCondition',
      run: s => s.addCondition('Blinded', 'PHB', 'Cannot see.'),
      touched: ['conditionsAndDiseases'],
      check: (c, before) => {
        const conditions = c.conditionsAndDiseases.activeConditions;
        expect(conditions).toHaveLength(2);
        expect(conditions[0]).toBe(
          before.conditionsAndDiseases.activeConditions[0]
        );
        expect(conditions[1]).toMatchObject({
          name: 'Blinded',
          source: 'PHB',
          description: 'Cannot see.',
          stackable: false,
          count: 1,
        });
        expect(conditions[1].id).toMatch(/^blinded-\d+$/);
        expect(c.conditionsAndDiseases.activeDiseases).toBe(
          before.conditionsAndDiseases.activeDiseases
        );
      },
    },
    {
      name: 'addCondition (stackable, icon and kind)',
      run: s =>
        s.addCondition(
          'Exhaustion',
          'PHB',
          'Tired.',
          2,
          'From the march',
          CONDITION_ICON_NAMES[0],
          'debuff'
        ),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.activeConditions[1]).toMatchObject({
          stackable: true,
          count: 2,
          notes: 'From the march',
          icon: CONDITION_ICON_NAMES[0],
          kind: 'debuff',
        }),
    },
    {
      name: 'addCondition (unknown icon dropped)',
      run: s =>
        s.addCondition('Blessed', 'DM', 'Bless.', 1, undefined, 'nope', 'buff'),
      touched: ['conditionsAndDiseases'],
      check: c => {
        const added = c.conditionsAndDiseases.activeConditions[1];
        expect('icon' in added).toBe(false);
        expect(added.kind).toBe('buff');
      },
    },
    {
      name: 'updateCondition',
      run: s => s.updateCondition('poisoned-1', { notes: 'Fading' }),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.activeConditions[0].notes).toBe(
          'Fading'
        ),
    },
    {
      name: 'updateCondition (unknown id still writes)',
      run: s => s.updateCondition('missing', { notes: 'x' }),
      touched: ['conditionsAndDiseases'],
      check: (c, before) =>
        expect(c.conditionsAndDiseases.activeConditions).toEqual(
          before.conditionsAndDiseases.activeConditions
        ),
    },
    {
      name: 'removeCondition',
      run: s => s.removeCondition('poisoned-1'),
      touched: ['conditionsAndDiseases'],
      check: c => expect(c.conditionsAndDiseases.activeConditions).toEqual([]),
    },
    {
      name: 'removeCondition (unknown id still writes)',
      run: s => s.removeCondition('missing'),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.activeConditions).toHaveLength(1),
    },
    {
      name: 'addDisease',
      run: s =>
        s.addDisease('Cackle Fever', 'DMG', 'Laughter.', '1 day', 'Ugh'),
      touched: ['conditionsAndDiseases'],
      check: (c, before) => {
        const diseases = c.conditionsAndDiseases.activeDiseases;
        expect(diseases).toHaveLength(2);
        expect(diseases[1]).toMatchObject({
          name: 'Cackle Fever',
          source: 'DMG',
          description: 'Laughter.',
          onsetTime: '1 day',
          notes: 'Ugh',
        });
        expect(diseases[1].id).toMatch(/^cackle-fever-\d+$/);
        expect(c.conditionsAndDiseases.activeConditions).toBe(
          before.conditionsAndDiseases.activeConditions
        );
      },
    },
    {
      name: 'updateDisease',
      run: s => s.updateDisease('sewer-plague-1', { onsetTime: '2 days' }),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.activeDiseases[0].onsetTime).toBe(
          '2 days'
        ),
    },
    {
      name: 'removeDisease',
      run: s => s.removeDisease('sewer-plague-1'),
      touched: ['conditionsAndDiseases'],
      check: c => expect(c.conditionsAndDiseases.activeDiseases).toEqual([]),
    },
    {
      name: 'removeDisease (unknown id still writes)',
      run: s => s.removeDisease('missing'),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.activeDiseases).toHaveLength(1),
    },
    {
      name: 'setExhaustionVariant',
      run: s => s.setExhaustionVariant('2024'),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.exhaustionVariant).toBe('2024'),
    },
    {
      name: 'setExhaustionVariant (same value still writes)',
      run: s => s.setExhaustionVariant('2014'),
      touched: ['conditionsAndDiseases'],
      check: c =>
        expect(c.conditionsAndDiseases.exhaustionVariant).toBe('2014'),
    },
  ],
  []
);
