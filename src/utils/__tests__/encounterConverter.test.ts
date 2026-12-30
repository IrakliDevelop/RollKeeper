import { describe, it, expect } from 'vitest';
import {
  monsterToEncounterEntity,
  createLairEntity,
  proficiencyBonusForCr,
} from '@/utils/encounterConverter';
import { createMockProcessedMonster } from '@/test/helpers';

describe('monsterToEncounterEntity', () => {
  it('converts basic monster stats', () => {
    const monster = createMockProcessedMonster();
    const entity = monsterToEncounterEntity(monster);

    expect(entity.type).toBe('monster');
    expect(entity.name).toBe('Adult Red Dragon');
    expect(entity.currentHp).toBe(256);
    expect(entity.maxHp).toBe(256);
    expect(entity.tempHp).toBe(0);
    expect(entity.armorClass).toBe(19);
    expect(entity.initiative).toBeNull();
    expect(entity.conditions).toEqual([]);
    expect(entity.monsterSourceId).toBe('adult-red-dragon');
  });

  it('calculates initiative modifier from DEX', () => {
    // DEX 10 → mod 0
    const entity = monsterToEncounterEntity(
      createMockProcessedMonster({ dex: 10 })
    );
    expect(entity.initiativeModifier).toBe(0);

    // DEX 16 → mod 3
    const entity2 = monsterToEncounterEntity(
      createMockProcessedMonster({ dex: 16 })
    );
    expect(entity2.initiativeModifier).toBe(3);

    // DEX 8 → mod -1
    const entity3 = monsterToEncounterEntity(
      createMockProcessedMonster({ dex: 8 })
    );
    expect(entity3.initiativeModifier).toBe(-1);
  });

  it('applies hpOverride', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster(), {
      hpOverride: 100,
    });
    expect(entity.currentHp).toBe(100);
    expect(entity.maxHp).toBe(100);
  });

  it('floors a creature with no base HP to 1 and flags it', () => {
    const entity = monsterToEncounterEntity(
      createMockProcessedMonster({
        hpAverage: 0,
        hpSpecial: '40 + 10 for each spell level above 4th',
      })
    );
    expect(entity.currentHp).toBe(1);
    expect(entity.maxHp).toBe(1);
    expect(entity.hpNeedsSetting).toBe(true);
    expect(entity.monsterStatBlock?.hpSpecial).toBe(
      '40 + 10 for each spell level above 4th'
    );
  });

  it('does not flag a creature with real HP or a usable override', () => {
    expect(
      monsterToEncounterEntity(createMockProcessedMonster()).hpNeedsSetting
    ).toBeUndefined();
    const overridden = monsterToEncounterEntity(
      createMockProcessedMonster({ hpAverage: 0 }),
      { hpOverride: 30 }
    );
    expect(overridden.maxHp).toBe(30);
    expect(overridden.hpNeedsSetting).toBeUndefined();
  });

  it('applies acOverride', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster(), {
      acOverride: 25,
    });
    expect(entity.armorClass).toBe(25);
  });

  it('applies nameOverride and color', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster(), {
      nameOverride: 'Smaug',
      color: '#ff0000',
    });
    expect(entity.name).toBe('Smaug');
    expect(entity.color).toBe('#ff0000');
  });

  it('applies abilityScoreOverrides and recalculates initiative modifier', () => {
    const entity = monsterToEncounterEntity(
      createMockProcessedMonster({ dex: 10 }),
      { abilityScoreOverrides: { dex: 20 } }
    );
    // DEX 20 → mod 5
    expect(entity.initiativeModifier).toBe(5);
    expect(entity.monsterStatBlock!.dex).toBe(20);
  });

  // ── Stat block ──

  it('populates monsterStatBlock', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster());
    const sb = entity.monsterStatBlock!;

    expect(sb.str).toBe(27);
    expect(sb.dex).toBe(10);
    expect(sb.cr).toBe('17');
    expect(sb.type).toBe('Dragon');
    expect(sb.size).toBe('Large');
    expect(sb.traits).toHaveLength(1);
    expect(sb.actions).toHaveLength(2);
    expect(sb.reactions).toHaveLength(1);
    expect(sb.immunities).toBe('fire');
    expect(sb.hpFormula).toBe('19d12+133');
  });

  it('handles object type format', () => {
    const entity = monsterToEncounterEntity(
      createMockProcessedMonster({ type: { type: 'Humanoid', tags: ['elf'] } })
    );
    expect(entity.monsterStatBlock!.type).toBe('Humanoid');
  });

  // ── Abilities ──

  it('parses recharge abilities from actions', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster());
    const fireBreath = entity.abilities!.find(a => a.name === 'Fire Breath');

    expect(fireBreath).toBeDefined();
    expect(fireBreath!.usageType).toBe('recharge');
    expect(fireBreath!.rechargeOn).toBe(5);
    expect(fireBreath!.usedUses).toBe(0);
  });

  it('parses per-day abilities from traits', () => {
    const monster = createMockProcessedMonster({
      traits: [
        {
          name: 'Legendary Resistance (3/Day)',
          text: 'If the dragon fails a saving throw, it can choose to succeed instead.',
        },
      ],
    });
    const entity = monsterToEncounterEntity(monster);
    const legRes = entity.abilities!.find(a =>
      a.name.includes('Legendary Resistance')
    );

    expect(legRes).toBeDefined();
    expect(legRes!.usageType).toBe('per-day');
  });

  it('parses per-rest abilities', () => {
    const monster = createMockProcessedMonster({
      actions: [
        {
          name: 'Animate Chains (Recharges after a Short or Long Rest)',
          text: 'Chains animate.',
        },
      ],
      traits: [],
    });
    const entity = monsterToEncounterEntity(monster);
    const ability = entity.abilities!.find(a => a.name === 'Animate Chains');

    expect(ability).toBeDefined();
    expect(ability!.usageType).toBe('per-rest');
    expect(ability!.restType).toBe('short');
  });

  it('parses long rest abilities', () => {
    const monster = createMockProcessedMonster({
      actions: [
        {
          name: 'Divine Word (Recharges after a Long Rest)',
          text: 'Speaks a holy word.',
        },
      ],
      traits: [],
    });
    const entity = monsterToEncounterEntity(monster);
    const ability = entity.abilities!.find(a => a.name === 'Divine Word');

    expect(ability).toBeDefined();
    expect(ability!.usageType).toBe('per-rest');
    expect(ability!.restType).toBe('long');
  });

  // ── Legendary Actions ──

  it('builds legendary action pool', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster());
    const la = entity.legendaryActions!;

    expect(la.maxActions).toBe(3);
    expect(la.usedActions).toBe(0);
    expect(la.actions).toHaveLength(3);
  });

  it('parses cost from legendary action names', () => {
    const entity = monsterToEncounterEntity(createMockProcessedMonster());
    const la = entity.legendaryActions!;

    const detect = la.actions.find(a => a.name === 'Detect')!;
    const wingAttack = la.actions.find(a => a.name === 'Wing Attack')!;

    expect(detect.cost).toBe(1);
    expect(wingAttack.cost).toBe(2);
  });

  it('returns undefined legendaryActions when monster has none', () => {
    const entity = monsterToEncounterEntity(
      createMockProcessedMonster({
        legendaryActions: undefined,
        legendaryActionCount: 0,
      })
    );
    expect(entity.legendaryActions).toBeUndefined();
  });

  // ── Spellcasting ──

  it('extracts spellcasting data', () => {
    const monster = createMockProcessedMonster({
      spellcastingEntries: [
        {
          name: 'Spellcasting',
          headerText: 'The dragon is a 5th-level spellcaster.',
          ability: 'Charisma',
          dc: 19,
          toHit: 11,
          spells: {
            '0': { spells: ['fire bolt', 'mage hand'] },
            '1': { slots: 4, spells: ['shield', 'magic missile'] },
            '2': { slots: 3, spells: ['misty step', 'scorching ray'] },
          },
        },
      ],
    });
    const entity = monsterToEncounterEntity(monster);
    const sc = entity.spellcasting!;

    expect(sc.ability).toBe('Charisma');
    expect(sc.dc).toBe(19);
    expect(sc.toHit).toBe(11);
    expect(sc.atWill).toEqual(['fire bolt', 'mage hand']);
    expect(sc.slots!['1']).toEqual({ max: 4, used: 0 });
    expect(sc.slots!['2']).toEqual({ max: 3, used: 0 });
    expect(sc.spellsByLevel).toEqual({
      '1': ['shield', 'magic missile'],
      '2': ['misty step', 'scorching ray'],
    });
  });

  it('merges at-will and daily spells from every spellcasting entry', () => {
    const monster = createMockProcessedMonster({
      spellcastingEntries: [
        {
          name: 'Spellcasting',
          headerText: '',
          ability: 'Wisdom',
          dc: 13,
          toHit: 5,
          spells: { '1': { slots: 2, spells: ['bless'] } },
        },
        {
          name: 'Innate Spellcasting',
          headerText: '',
          ability: 'Charisma',
          dc: 11,
          spells: {},
          will: ['dancing lights'],
          daily: { '1e': ['darkness', 'faerie fire'], '3': ['misty step'] },
        },
      ],
    });
    const sc = monsterToEncounterEntity(monster).spellcasting!;

    expect(sc.ability).toBe('Wisdom');
    expect(sc.dc).toBe(13);
    expect(sc.atWill).toEqual(['dancing lights']);
    expect(sc.perDay).toEqual({
      '1': ['darkness', 'faerie fire'],
      '3': ['misty step'],
    });
    expect(sc.slots).toEqual({ '1': { max: 2, used: 0 } });
    expect(sc.spellsByLevel).toEqual({ '1': ['bless'] });
  });

  it('keeps a leveled spell list without slots out of per-day', () => {
    const monster = createMockProcessedMonster({
      spellcastingEntries: [
        {
          name: 'Spellcasting',
          headerText: '',
          spells: { '2': { spells: ['hold person'] } },
        },
      ],
    });
    const sc = monsterToEncounterEntity(monster).spellcasting!;

    expect(sc.perDay).toEqual({});
    expect(sc.slots).toBeUndefined();
    expect(sc.spellsByLevel).toEqual({ '2': ['hold person'] });
  });

  it('returns undefined spellcasting when monster has none', () => {
    const entity = monsterToEncounterEntity(
      createMockProcessedMonster({ spellcastingEntries: undefined })
    );
    expect(entity.spellcasting).toBeUndefined();
  });

  // ── Proficiency bonus ──

  it('populates proficiencyBonus derived from CR', () => {
    // Mock monster CR is '17' → PB +6
    const entity = monsterToEncounterEntity(createMockProcessedMonster());
    expect(entity.proficiencyBonus).toBe(6);
  });
});

describe('proficiencyBonusForCr', () => {
  it('derives the standard 5e proficiency bonus from CR (CR 0–4 → +2)', () => {
    expect(proficiencyBonusForCr('0')).toBe(2);
    expect(proficiencyBonusForCr('1/8')).toBe(2);
    expect(proficiencyBonusForCr('1/4')).toBe(2);
    expect(proficiencyBonusForCr('1/2')).toBe(2);
    expect(proficiencyBonusForCr('4')).toBe(2);
    expect(proficiencyBonusForCr('5')).toBe(3);
    expect(proficiencyBonusForCr('8')).toBe(3);
    expect(proficiencyBonusForCr('9')).toBe(4);
    expect(proficiencyBonusForCr('12')).toBe(4);
    expect(proficiencyBonusForCr('13')).toBe(5);
    expect(proficiencyBonusForCr('17')).toBe(6);
    expect(proficiencyBonusForCr('30')).toBe(9);
  });

  it('treats missing/empty CR as CR 0 (→ +2)', () => {
    expect(proficiencyBonusForCr('')).toBe(2);
  });
});

describe('createLairEntity', () => {
  it('creates a lair entity with initiative 20', () => {
    const entity = createLairEntity('Red Dragon', [
      { name: 'Magma Eruption', description: 'Lava bursts from the ground.' },
    ]);

    expect(entity.type).toBe('lair');
    expect(entity.name).toBe("Red Dragon's Lair");
    expect(entity.initiative).toBe(20);
    expect(entity.initiativeModifier).toBe(0);
    expect(entity.currentHp).toBe(0);
    expect(entity.maxHp).toBe(0);
    expect(entity.hpNeedsSetting).toBeUndefined();
    expect(entity.lairActions).toHaveLength(1);
    expect(entity.lairActions![0].name).toBe('Magma Eruption');
    expect(entity.lairActions![0].usedThisRound).toBe(false);
  });

  it('includes regional effects when provided', () => {
    const entity = createLairEntity(
      'Beholder',
      [{ name: 'Eye Ray', description: 'A beam fires.' }],
      ['Plants wither within 1 mile.']
    );

    expect(entity.regionalEffects).toEqual(['Plants wither within 1 mile.']);
  });
});
