import { describe, expect, test } from 'vitest';

import { processMonster } from './bestiaryDataLoader';

import type { RawMonsterData } from '@/types/bestiary';

function makeRaw(overrides: Partial<RawMonsterData> = {}): RawMonsterData {
  return { name: 'Test Caster', source: 'MM', ...overrides };
}

describe('processMonster spellcasting', () => {
  test('keeps slotted spell names per level without 5etools tags', () => {
    const m = processMonster(
      makeRaw({
        spellcasting: [
          {
            name: 'Spellcasting',
            headerEntries: [
              'Its spellcasting ability is Intelligence (spell save {@dc 14}, {@hit 6} to hit).',
            ],
            spells: {
              '0': { spells: ['{@spell fire bolt}'] },
              '3': {
                slots: 3,
                spells: ['{@spell fireball}', '{@spell fly|PHB}'],
              },
            },
          },
        ],
      })
    );
    const [entry] = m.spellcastingEntries ?? [];
    expect(entry.spells['3']).toEqual({
      slots: 3,
      spells: ['fireball', 'fly'],
    });
    expect(entry.will).toBeUndefined();
    expect(entry.daily).toBeUndefined();
  });

  test('keeps at-will and daily spells', () => {
    const m = processMonster(
      makeRaw({
        spellcasting: [
          {
            name: 'Innate Spellcasting',
            headerEntries: ['Its spellcasting ability is Charisma.'],
            will: ['{@spell dancing lights}'],
            daily: {
              '1e': ['{@spell darkness}', '{@spell levitate} (self only)'],
            },
          },
        ],
      })
    );
    const [entry] = m.spellcastingEntries ?? [];
    expect(entry.will).toEqual(['dancing lights']);
    expect(entry.daily).toEqual({
      '1e': ['darkness', 'levitate (self only)'],
    });
  });

  test('reads hidden spell entries stored as objects', () => {
    // 5etools data holds these objects despite the string[] typing.
    const hidden = (entry: string) =>
      ({ entry, hidden: true }) as unknown as string;
    const m = processMonster(
      makeRaw({
        spellcasting: [
          {
            name: 'Spellcasting',
            headerEntries: ['Its spellcasting ability is Intelligence.'],
            will: [hidden('{@spell Shocking Grasp}')],
            daily: { '1': [hidden('{@spell fire storm}')] },
            spells: {
              '1': {
                slots: 2,
                spells: ['{@spell shield}', hidden('{@spell Shield}')],
              },
            },
          },
        ],
      })
    );
    const [entry] = m.spellcastingEntries ?? [];
    expect(entry.will).toEqual(['Shocking Grasp']);
    expect(entry.daily).toEqual({ '1': ['fire storm'] });
    expect(entry.spells['1'].spells).toEqual(['shield', 'Shield']);
  });
});
