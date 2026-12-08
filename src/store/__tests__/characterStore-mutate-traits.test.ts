import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterSense,
  CharacterState,
  Language,
  TemporaryBuff,
  ToolProficiency,
} from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const common: Language = {
  id: 'common',
  name: 'Common',
  createdAt: OLD,
  updatedAt: OLD,
};

const thievesTools: ToolProficiency = {
  id: 'thieves-tools',
  name: "Thieves' Tools",
  proficiencyLevel: 'proficient',
  createdAt: OLD,
  updatedAt: OLD,
};

const darkvision: CharacterSense = {
  id: 'darkvision',
  name: 'Darkvision',
  range: 60,
  createdAt: OLD,
  updatedAt: OLD,
};

const stoneskin: TemporaryBuff = {
  id: 'stoneskin',
  name: 'Stoneskin',
  isActive: false,
  effects: [
    { id: 'e1', targetStat: 'tempHp', mode: 'grant', value: 10 },
    {
      id: 'e2',
      targetStat: 'damageResistance',
      mode: 'add',
      value: 0,
      targetDamageType: 'slashing',
    },
    {
      id: 'e3',
      targetStat: 'damageImmunity',
      mode: 'add',
      value: 0,
      targetDamageType: 'poison',
    },
    {
      id: 'e4',
      targetStat: 'conditionImmunity',
      mode: 'add',
      value: 0,
      targetCondition: 'frightened',
    },
  ],
  createdAt: OLD,
  updatedAt: OLD,
};

const bless: TemporaryBuff = {
  id: 'bless',
  name: 'Bless',
  isActive: true,
  effects: [],
  createdAt: OLD,
  updatedAt: OLD,
};

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-traits',
    languages: [common],
    toolProficiencies: [thievesTools],
    damageImmunities: ['poison'],
    damageResistances: ['fire'],
    conditionImmunities: ['charmed'],
    senses: [darkvision],
    temporaryBuffs: [stoneskin, bless],
  });

const activeStoneskin = (): CharacterState => ({
  ...baseCharacter(),
  hitPoints: { ...baseCharacter().hitPoints, temporary: 12 },
  damageResistances: ['fire', 'slashing'],
  damageImmunities: ['poison'],
  conditionImmunities: ['charmed', 'frightened'],
  temporaryBuffs: [{ ...stoneskin, isActive: true }, bless],
});

describeMutateActions(
  'language, tool, defense, sense and buff actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addLanguage',
      run: s => s.addLanguage({ name: 'Elvish', script: 'Elvish' }),
      touched: ['languages'],
      check: (c, before) => {
        expect(c.languages).toHaveLength(2);
        expect(c.languages?.[0]).toBe(before.languages?.[0]);
        expect(c.languages?.[1]).toMatchObject({
          name: 'Elvish',
          script: 'Elvish',
          id: expect.any(String),
          createdAt: expect.any(String),
        });
      },
    },
    {
      name: 'addLanguage (no list yet)',
      base: () =>
        ({
          ...baseCharacter(),
          languages: undefined,
        }) as unknown as CharacterState,
      run: s => s.addLanguage({ name: 'Dwarvish' }),
      touched: ['languages'],
      check: c => expect(c.languages?.map(l => l.name)).toEqual(['Dwarvish']),
    },
    {
      name: 'deleteLanguage',
      run: s => s.deleteLanguage('common'),
      touched: ['languages'],
      check: c => expect(c.languages).toEqual([]),
    },
    {
      name: 'deleteLanguage (unknown id still writes)',
      run: s => s.deleteLanguage('missing'),
      touched: ['languages'],
      check: c => expect(c.languages).toEqual([common]),
    },
    {
      name: 'addToolProficiency',
      run: s =>
        s.addToolProficiency({ name: 'Lute', proficiencyLevel: 'expertise' }),
      touched: ['toolProficiencies'],
      check: (c, before) => {
        expect(c.toolProficiencies?.[0]).toBe(before.toolProficiencies?.[0]);
        expect(c.toolProficiencies?.[1]).toMatchObject({
          name: 'Lute',
          proficiencyLevel: 'expertise',
          id: expect.any(String),
        });
      },
    },
    {
      name: 'updateToolProficiency',
      run: s =>
        s.updateToolProficiency('thieves-tools', {
          proficiencyLevel: 'expertise',
        }),
      touched: ['toolProficiencies'],
      check: c => {
        expect(c.toolProficiencies?.[0].proficiencyLevel).toBe('expertise');
        expect(c.toolProficiencies?.[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteToolProficiency',
      run: s => s.deleteToolProficiency('thieves-tools'),
      touched: ['toolProficiencies'],
      check: c => expect(c.toolProficiencies).toEqual([]),
    },
    {
      name: 'addDamageImmunity',
      run: s => s.addDamageImmunity('necrotic'),
      touched: ['damageImmunities'],
      check: c => expect(c.damageImmunities).toEqual(['poison', 'necrotic']),
    },
    {
      name: 'removeDamageImmunity',
      run: s => s.removeDamageImmunity('poison'),
      touched: ['damageImmunities'],
      check: c => expect(c.damageImmunities).toEqual([]),
    },
    {
      name: 'removeDamageImmunity (absent type still writes)',
      run: s => s.removeDamageImmunity('cold'),
      touched: ['damageImmunities'],
      check: c => expect(c.damageImmunities).toEqual(['poison']),
    },
    {
      name: 'addDamageResistance',
      run: s => s.addDamageResistance('cold'),
      touched: ['damageResistances'],
      check: c => expect(c.damageResistances).toEqual(['fire', 'cold']),
    },
    {
      name: 'addDamageResistance (no list yet)',
      base: () =>
        ({
          ...baseCharacter(),
          damageResistances: undefined,
        }) as unknown as CharacterState,
      run: s => s.addDamageResistance('cold'),
      touched: ['damageResistances'],
      check: c => expect(c.damageResistances).toEqual(['cold']),
    },
    {
      name: 'removeDamageResistance',
      run: s => s.removeDamageResistance('fire'),
      touched: ['damageResistances'],
      check: c => expect(c.damageResistances).toEqual([]),
    },
    {
      name: 'addConditionImmunity',
      run: s => s.addConditionImmunity('poisoned'),
      touched: ['conditionImmunities'],
      check: c =>
        expect(c.conditionImmunities).toEqual(['charmed', 'poisoned']),
    },
    {
      name: 'removeConditionImmunity',
      run: s => s.removeConditionImmunity('charmed'),
      touched: ['conditionImmunities'],
      check: c => expect(c.conditionImmunities).toEqual([]),
    },
    {
      name: 'addSense',
      run: s => s.addSense({ name: 'Blindsight', range: 10 }),
      touched: ['senses'],
      check: (c, before) => {
        expect(c.senses?.[0]).toBe(before.senses?.[0]);
        expect(c.senses?.[1]).toMatchObject({
          name: 'Blindsight',
          range: 10,
          id: expect.any(String),
        });
      },
    },
    {
      name: 'removeSense',
      run: s => s.removeSense('darkvision'),
      touched: ['senses'],
      check: c => expect(c.senses).toEqual([]),
    },
    {
      name: 'addBuff',
      run: s =>
        s.addBuff({ name: 'Haste', isActive: true, effects: [], source: 'X' }),
      touched: ['temporaryBuffs'],
      check: (c, before) => {
        expect(c.temporaryBuffs).toHaveLength(3);
        expect(c.temporaryBuffs?.[0]).toBe(before.temporaryBuffs?.[0]);
        expect(c.temporaryBuffs?.[2]).toMatchObject({
          name: 'Haste',
          isActive: true,
          id: expect.stringMatching(/^buff-/),
        });
        expect(c.temporaryBuffs?.[2].createdAt).toBe(
          c.temporaryBuffs?.[2].updatedAt
        );
      },
    },
    {
      name: 'updateBuff',
      run: s => s.updateBuff('bless', { name: 'Bless (upcast)' }),
      touched: ['temporaryBuffs'],
      check: (c, before) => {
        expect(c.temporaryBuffs?.[0]).toBe(before.temporaryBuffs?.[0]);
        expect(c.temporaryBuffs?.[1].name).toBe('Bless (upcast)');
        expect(c.temporaryBuffs?.[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteBuff',
      run: s => s.deleteBuff('bless'),
      touched: ['temporaryBuffs'],
      check: c =>
        expect(c.temporaryBuffs?.map(b => b.id)).toEqual(['stoneskin']),
    },
    {
      name: 'toggleBuff (activate with effects)',
      run: s => s.toggleBuff('stoneskin'),
      touched: [
        'temporaryBuffs',
        'hitPoints',
        'damageResistances',
        'damageImmunities',
        'conditionImmunities',
      ],
      check: (c, before) => {
        expect(c.temporaryBuffs?.[0].isActive).toBe(true);
        expect(c.temporaryBuffs?.[0].updatedAt).not.toBe(OLD);
        expect(c.temporaryBuffs?.[1]).toBe(before.temporaryBuffs?.[1]);
        expect(c.hitPoints.temporary).toBe(10);
        expect(c.damageResistances).toEqual(['fire', 'slashing']);
        expect(c.damageImmunities).toEqual(['poison']);
        expect(c.conditionImmunities).toEqual(['charmed', 'frightened']);
      },
    },
    {
      name: 'toggleBuff (deactivate with effects)',
      base: activeStoneskin,
      run: s => s.toggleBuff('stoneskin'),
      touched: [
        'temporaryBuffs',
        'hitPoints',
        'damageResistances',
        'damageImmunities',
        'conditionImmunities',
      ],
      check: c => {
        expect(c.temporaryBuffs?.[0].isActive).toBe(false);
        expect(c.hitPoints.temporary).toBe(2);
        expect(c.damageResistances).toEqual(['fire']);
        expect(c.damageImmunities).toEqual([]);
        expect(c.conditionImmunities).toEqual(['charmed']);
      },
    },
    {
      name: 'toggleBuff (no effects still copies the defense lists)',
      run: s => s.toggleBuff('bless'),
      touched: [
        'temporaryBuffs',
        'hitPoints',
        'damageResistances',
        'damageImmunities',
        'conditionImmunities',
      ],
      check: (c, before) => {
        expect(c.temporaryBuffs?.[1].isActive).toBe(false);
        expect(c.hitPoints).toEqual(before.hitPoints);
        expect(c.damageResistances).toEqual(before.damageResistances);
      },
    },
    {
      name: 'clearAllBuffs',
      run: s => s.clearAllBuffs(),
      touched: ['temporaryBuffs'],
      check: c => expect(c.temporaryBuffs).toEqual([]),
    },
  ],
  [
    {
      name: 'addDamageImmunity (already present)',
      run: s => s.addDamageImmunity('poison'),
    },
    {
      name: 'addDamageResistance (already present)',
      run: s => s.addDamageResistance('fire'),
    },
    {
      name: 'addConditionImmunity (already present)',
      run: s => s.addConditionImmunity('charmed'),
    },
    {
      name: 'toggleBuff (unknown id)',
      run: s => s.toggleBuff('missing'),
    },
  ]
);
