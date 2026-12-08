import { expect } from 'vitest';

import { makeWarlock, makeWizard } from '@/utils/__tests__/test-utils';
import type { CharacterState, SpellSlots } from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const slots = (
  used: Partial<Record<keyof SpellSlots, [max: number, used: number]>>
): SpellSlots => {
  const result = {} as SpellSlots;
  for (let level = 1; level <= 9; level += 1) {
    const [max, u] = used[level as keyof SpellSlots] ?? [0, 0];
    result[level as keyof SpellSlots] = { max, used: u };
  }
  return result;
};

// Wizard 5: slots 4/3/2, some spent.
const wizard = (level = 5): CharacterState =>
  makeWizard({
    id: 'mutate-class',
    classes: [
      {
        className: 'Wizard',
        level,
        isCustom: false,
        spellcaster: 'full',
        hitDie: 6,
      },
    ],
    level,
    totalLevel: level,
    hitDicePools: { d6: { max: level, used: 2 } },
    spellSlots: slots({ 1: [4, 1], 2: [3, 0], 3: [2, 2] }),
  });

// Warlock 3: two 2nd-level pact slots, one spent.
const warlock = (pactUsed = 1): CharacterState =>
  makeWarlock({
    id: 'mutate-class',
    classes: [
      {
        className: 'Warlock',
        level: 3,
        isCustom: false,
        spellcaster: 'warlock',
        hitDie: 8,
      },
    ],
    level: 3,
    totalLevel: 3,
    experience: 900,
    hitDicePools: { d8: { max: 3, used: 0 } },
    pactMagic: { slots: { max: 2, used: pactUsed }, level: 2 },
  });

describeMutateActions(
  'class, level and spell slot actions: flags and revision',
  wizard,
  [
    {
      name: 'updateClass',
      run: s =>
        s.updateClass({
          name: 'Sorcerer',
          isCustom: false,
          spellcaster: 'full',
          hitDie: 6,
        }),
      touched: ['class', 'classes', 'spellSlots'],
      check: c => {
        expect(c.class.name).toBe('Sorcerer');
        expect(c.classes?.[0].className).toBe('Sorcerer');
        expect(c.classes?.[0].level).toBe(5);
        expect(c.spellSlots[1]).toEqual({ max: 4, used: 1 });
        expect(c.spellSlots[3]).toEqual({ max: 2, used: 2 });
        expect(c.pactMagic).toBeUndefined();
      },
    },
    {
      name: 'updateClass (keeps spent pact slots)',
      base: warlock,
      run: s =>
        s.updateClass({
          name: 'Warlock',
          isCustom: true,
          spellcaster: 'warlock',
          hitDie: 8,
        }),
      touched: ['class', 'classes', 'spellSlots', 'pactMagic'],
      check: c => {
        expect(c.classes?.[0].isCustom).toBe(true);
        expect(c.pactMagic).toEqual({ slots: { max: 2, used: 1 }, level: 2 });
      },
    },
    {
      name: 'updateLevel',
      run: s => s.updateLevel(7),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'experience',
        'spellSlots',
      ],
      check: c => {
        expect(c.level).toBe(7);
        expect(c.totalLevel).toBe(7);
        expect(c.classes?.[0].level).toBe(7);
        expect(c.hitDicePools?.d6).toEqual({ max: 7, used: 2 });
        expect(c.experience).toBe(23000);
        expect(c.spellSlots[1]).toEqual({ max: 4, used: 1 });
        expect(c.spellSlots[4]).toEqual({ max: 1, used: 0 });
      },
    },
    {
      name: 'updateLevel (keeps spent pact slots)',
      base: warlock,
      run: s => s.updateLevel(5),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'experience',
        'spellSlots',
        'pactMagic',
      ],
      check: c => {
        expect(c.pactMagic?.slots).toEqual({ max: 2, used: 1 });
        expect(c.pactMagic?.level).toBe(3);
      },
    },
    {
      name: 'spendSpellSlot',
      run: s => s.spendSpellSlot(1),
      touched: ['spellSlots'],
      check: c => expect(c.spellSlots[1]).toEqual({ max: 4, used: 2 }),
    },
    {
      name: 'spendSpellSlot (clamped to max)',
      run: s => s.spendSpellSlot(2, 9),
      touched: ['spellSlots'],
      check: c => expect(c.spellSlots[2]).toEqual({ max: 3, used: 3 }),
    },
    {
      name: 'restoreSpellSlot',
      run: s => s.restoreSpellSlot(3),
      touched: ['spellSlots'],
      check: c => expect(c.spellSlots[3]).toEqual({ max: 2, used: 1 }),
    },
    {
      name: 'spendPactMagicSlot',
      base: warlock,
      run: s => s.spendPactMagicSlot(),
      touched: ['pactMagic'],
      check: c => expect(c.pactMagic?.slots).toEqual({ max: 2, used: 2 }),
    },
    {
      name: 'restorePactMagicSlot',
      base: warlock,
      run: s => s.restorePactMagicSlot(),
      touched: ['pactMagic'],
      check: c => expect(c.pactMagic?.slots).toEqual({ max: 2, used: 0 }),
    },
    {
      name: 'resetSpellSlots',
      run: s => s.resetSpellSlots(),
      touched: ['spellSlots'],
      check: c => {
        expect(c.spellSlots[1]).toEqual({ max: 4, used: 0 });
        expect(c.spellSlots[3]).toEqual({ max: 2, used: 0 });
      },
    },
    {
      name: 'resetSpellSlots (none spent still writes)',
      base: () => ({ ...wizard(), spellSlots: slots({ 1: [4, 0] }) }),
      run: s => s.resetSpellSlots(),
      touched: ['spellSlots'],
      check: c => expect(c.spellSlots[1]).toEqual({ max: 4, used: 0 }),
    },
    {
      name: 'resetPactMagicSlots',
      base: warlock,
      run: s => s.resetPactMagicSlots(),
      touched: ['pactMagic'],
      check: c =>
        expect(c.pactMagic).toEqual({ slots: { max: 2, used: 0 }, level: 2 }),
    },
    {
      name: 'resetPactMagicSlots (none spent still writes)',
      base: () => warlock(0),
      run: s => s.resetPactMagicSlots(),
      touched: ['pactMagic'],
      check: c => expect(c.pactMagic?.slots.used).toBe(0),
    },
    {
      name: 'addClassLevel (new class)',
      run: s => s.addClassLevel('Fighter', false, 'none', 10),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'class',
        'spellSlots',
      ],
      check: c => {
        expect(c.classes?.map(cls => [cls.className, cls.level])).toEqual([
          ['Wizard', 5],
          ['Fighter', 1],
        ]);
        expect(c.totalLevel).toBe(6);
        expect(c.hitDicePools?.d10).toEqual({ max: 1, used: 0 });
        expect(c.class.name).toBe('Wizard');
      },
    },
    {
      name: 'addClassLevel (existing class)',
      run: s => s.addClassLevel('Wizard', false, 'full', 6, 'Evoker'),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'class',
        'spellSlots',
      ],
      check: c => {
        expect(c.classes?.[0]).toMatchObject({ level: 6, subclass: 'Evoker' });
        expect(c.spellSlots[3]).toEqual({ max: 3, used: 2 });
      },
    },
    {
      name: 'removeClassLevel',
      run: s => s.removeClassLevel('Wizard'),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'class',
        'spellSlots',
      ],
      check: c => {
        expect(c.classes?.[0].level).toBe(4);
        expect(c.spellSlots[3]).toEqual({ max: 0, used: 0 });
      },
    },
    {
      name: 'removeClassLevel (drops a level-1 class, recalculates pact)',
      base: () => ({
        ...warlock(2),
        classes: [
          {
            className: 'Warlock',
            level: 3,
            isCustom: false,
            spellcaster: 'warlock',
            hitDie: 8,
          },
          {
            className: 'Fighter',
            level: 1,
            isCustom: false,
            spellcaster: 'none',
            hitDie: 10,
          },
        ],
        level: 4,
        totalLevel: 4,
      }),
      run: s => s.removeClassLevel('Fighter'),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'class',
        'spellSlots',
        'pactMagic',
      ],
      check: c => {
        expect(c.classes?.map(cls => cls.className)).toEqual(['Warlock']);
        expect(c.totalLevel).toBe(3);
        expect(c.pactMagic?.slots).toEqual({ max: 2, used: 0 });
      },
    },
    {
      name: 'updateClassLevel',
      run: s => s.updateClassLevel('Wizard', 3),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'class',
        'spellSlots',
      ],
      check: c => {
        expect(c.classes?.[0].level).toBe(3);
        expect(c.totalLevel).toBe(3);
        expect(c.spellSlots[2]).toEqual({ max: 2, used: 0 });
      },
    },
    {
      name: 'updateClassLevel (keeps spent pact slots)',
      base: warlock,
      run: s => s.updateClassLevel('Warlock', 5),
      touched: [
        'classes',
        'level',
        'totalLevel',
        'hitDicePools',
        'class',
        'spellSlots',
        'pactMagic',
      ],
      check: c =>
        expect(c.pactMagic).toEqual({ slots: { max: 2, used: 1 }, level: 3 }),
    },
  ],
  [
    { name: 'spendSpellSlot (already at max)', run: s => s.spendSpellSlot(3) },
    {
      name: 'spendSpellSlot (no slots at level)',
      run: s => s.spendSpellSlot(5),
    },
    { name: 'restoreSpellSlot (none spent)', run: s => s.restoreSpellSlot(2) },
    {
      name: 'spendPactMagicSlot (no pact magic)',
      run: s => s.spendPactMagicSlot(),
    },
    {
      name: 'spendPactMagicSlot (already at max)',
      base: () => warlock(2),
      run: s => s.spendPactMagicSlot(),
    },
    {
      name: 'restorePactMagicSlot (no pact magic)',
      run: s => s.restorePactMagicSlot(),
    },
    {
      name: 'restorePactMagicSlot (none spent)',
      base: () => warlock(0),
      run: s => s.restorePactMagicSlot(),
    },
    {
      name: 'resetPactMagicSlots (no pact magic)',
      run: s => s.resetPactMagicSlots(),
    },
    {
      name: 'removeClassLevel (class not found)',
      run: s => s.removeClassLevel('Bard'),
    },
    {
      name: 'removeClassLevel (last level of the only class)',
      base: () => wizard(1),
      run: s => s.removeClassLevel('Wizard'),
    },
    {
      name: 'updateClassLevel (class not found)',
      run: s => s.updateClassLevel('Bard', 3),
    },
  ]
);
