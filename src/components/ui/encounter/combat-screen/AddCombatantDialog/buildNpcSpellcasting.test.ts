import { describe, expect, it } from 'vitest';
import { buildNpcSpellcasting } from './buildNpcSpellcasting';
import type { Spell } from '@/types/character';
import type { CampaignNPC } from '@/types/encounter';

function spell(name: string, level: number, extra: Partial<Spell> = {}): Spell {
  return {
    id: `spell-${name}`,
    name,
    level,
    school: 'Evocation',
    castingTime: '1 action',
    range: '60 feet',
    components: { verbal: true, somatic: true, material: false },
    duration: 'Instantaneous',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  };
}

function npc(spells: Spell[]): CampaignNPC {
  return {
    id: 'npc-1',
    campaignCode: 'TEST',
    name: 'Court Mage',
    armorClass: '12',
    maxHp: 40,
    speed: '30 ft.',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    spellcasting: {
      casterLevel: 5,
      ability: 'intelligence',
      slotsUsed: { 1: 1 },
      spells,
    },
  };
}

describe('buildNpcSpellcasting', () => {
  it('lists slotted spells by level next to at-will and per-day spells', () => {
    const sc = buildNpcSpellcasting(
      npc([
        spell('Fire Bolt', 0),
        spell('Magic Missile', 1),
        spell('Shield', 1),
        spell('Fireball', 3),
        spell('Misty Step', 2, { freeCastMax: 1, freeCastsUsed: 1 }),
        spell('Mage Hand', 0, { freeCastMax: 0 }),
      ])
    )!;

    expect(sc.spellsByLevel).toEqual({
      '1': ['Magic Missile', 'Shield'],
      '3': ['Fireball'],
    });
    expect(sc.atWill).toEqual(['Fire Bolt', 'Mage Hand']);
    expect(sc.perDay).toEqual({ '1': ['Misty Step'] });
    expect(sc.usedSpells).toEqual({ 'Misty Step': 1 });
    expect(sc.slots?.['1']).toEqual({ max: 4, used: 1 });
  });

  it('leaves spellsByLevel out when the NPC has no slotted spells', () => {
    const sc = buildNpcSpellcasting(npc([spell('Light', 0)]))!;
    expect(sc.spellsByLevel).toBeUndefined();
  });
});
