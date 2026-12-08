import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, Spell } from '@/types/character';
import type { EncounterCondition } from '@/types/encounter';
import type { SpellbookState } from '@/types/spells';
import type { SavedCreature, Summon } from '@/types/summon';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const spellbook = (): SpellbookState => ({
  knownSpells: ['fireball', 'shield', 'light'],
  preparedSpells: ['fireball', 'shield'],
  favoriteSpells: ['fireball'],
  customSpells: [],
  spellbookSettings: {
    showOnlyClassSpells: false,
    showOnlyKnownSpells: false,
    preferredSources: [],
    spellbookName: 'Book',
    theme: 'classic',
  },
});

const spell = (id: string) => ({ id, name: id }) as unknown as Spell;

const charmed: EncounterCondition = { id: 'charmed', name: 'Charmed' };

const summon = (
  id: string,
  type: Summon['type'],
  hp: { currentHp: number; maxHp: number; tempHp: number }
): Summon =>
  ({
    id,
    type,
    entity: { id: `${id}-entity`, name: id, ...hp, conditions: [charmed] },
    sourceSpellName: 'Find Familiar',
    requiresConcentration: false,
    createdAt: OLD,
  }) as unknown as Summon;

const owl = summon('owl', 'familiar', { currentHp: 1, maxHp: 1, tempHp: 0 });
const wolf = summon('wolf', 'summon', { currentHp: 8, maxHp: 11, tempHp: 3 });

const creature = (id: string): SavedCreature =>
  ({
    id,
    name: id,
    createdAt: OLD,
    updatedAt: OLD,
  }) as unknown as SavedCreature;

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-spellbook',
    spellbook: spellbook(),
    spells: [spell('a'), spell('b'), spell('c')],
    summons: [owl, wolf],
    savedCreatures: [creature('bear'), creature('hawk')],
  });

const noSummons = (): CharacterState => ({
  ...baseCharacter(),
  summons: undefined,
});

const noSavedCreatures = (): CharacterState => ({
  ...baseCharacter(),
  savedCreatures: undefined,
});

const wolfOf = (c: CharacterState) => c.summons![1].entity;

describeMutateActions(
  'spellbook actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addSpellToSpellbook',
      run: s => s.addSpellToSpellbook('mage-hand'),
      touched: ['spellbook'],
      check: (c, before) => {
        expect(c.spellbook.knownSpells).toEqual([
          'fireball',
          'shield',
          'light',
          'mage-hand',
        ]);
        expect(c.spellbook.preparedSpells).toBe(
          before.spellbook.preparedSpells
        );
      },
    },
    {
      name: 'removeSpellFromSpellbook',
      run: s => s.removeSpellFromSpellbook('fireball'),
      touched: ['spellbook'],
      check: c => {
        expect(c.spellbook.knownSpells).toEqual(['shield', 'light']);
        expect(c.spellbook.preparedSpells).toEqual(['shield']);
        expect(c.spellbook.favoriteSpells).toEqual([]);
      },
    },
    {
      name: 'removeSpellFromSpellbook (unknown spell still writes)',
      run: s => s.removeSpellFromSpellbook('missing'),
      touched: ['spellbook'],
      check: (c, before) => {
        expect(c.spellbook.knownSpells).not.toBe(before.spellbook.knownSpells);
        expect(c.spellbook.knownSpells).toEqual(before.spellbook.knownSpells);
      },
    },
    {
      name: 'toggleSpellFavorite (add)',
      run: s => s.toggleSpellFavorite('shield'),
      touched: ['spellbook'],
      check: (c, before) => {
        expect(c.spellbook.favoriteSpells).toEqual(['fireball', 'shield']);
        expect(c.spellbook.knownSpells).toBe(before.spellbook.knownSpells);
      },
    },
    {
      name: 'toggleSpellFavorite (remove)',
      run: s => s.toggleSpellFavorite('fireball'),
      touched: ['spellbook'],
      check: c => expect(c.spellbook.favoriteSpells).toEqual([]),
    },
    {
      name: 'prepareSpell',
      run: s => s.prepareSpell('light'),
      touched: ['spellbook'],
      check: (c, before) => {
        expect(c.spellbook.preparedSpells).toEqual([
          'fireball',
          'shield',
          'light',
        ]);
        expect(c.spellbook.knownSpells).toBe(before.spellbook.knownSpells);
      },
    },
    {
      name: 'unprepareSpell',
      run: s => s.unprepareSpell('fireball'),
      touched: ['spellbook'],
      check: c => expect(c.spellbook.preparedSpells).toEqual(['shield']),
    },
    {
      name: 'unprepareSpell (not prepared still writes)',
      run: s => s.unprepareSpell('light'),
      touched: ['spellbook'],
      check: c =>
        expect(c.spellbook.preparedSpells).toEqual(['fireball', 'shield']),
    },
    {
      name: 'reorderSpells',
      run: s => s.reorderSpells(0, 2),
      touched: ['spells'],
      check: (c, before) => {
        expect(c.spells.map(sp => sp.id)).toEqual(['b', 'c', 'a']);
        expect(c.spells[2]).toBe(before.spells[0]);
      },
    },
    {
      name: 'reorderSpells (same index still writes)',
      run: s => s.reorderSpells(1, 1),
      touched: ['spells'],
      check: c => expect(c.spells.map(sp => sp.id)).toEqual(['a', 'b', 'c']),
    },
  ],
  [
    {
      name: 'addSpellToSpellbook (already known)',
      run: s => s.addSpellToSpellbook('light'),
    },
    {
      name: 'prepareSpell (already prepared)',
      run: s => s.prepareSpell('shield'),
    },
  ]
);

describeMutateActions(
  'summon actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addSummon',
      run: s =>
        s.addSummon(
          summon('imp', 'summon', { currentHp: 5, maxHp: 5, tempHp: 0 })
        ),
      touched: ['summons'],
      check: (c, before) => {
        expect(c.summons!.map(x => x.id)).toEqual(['owl', 'wolf', 'imp']);
        expect(c.summons![0]).toBe(before.summons![0]);
      },
    },
    {
      name: 'addSummon (familiar replaces familiar)',
      run: s =>
        s.addSummon(
          summon('cat', 'familiar', { currentHp: 2, maxHp: 2, tempHp: 0 })
        ),
      touched: ['summons'],
      check: (c, before) => {
        expect(c.summons!.map(x => x.id)).toEqual(['wolf', 'cat']);
        expect(c.summons![0]).toBe(before.summons![1]);
      },
    },
    {
      name: 'addSummon (no list yet)',
      base: noSummons,
      run: s => s.addSummon(wolf),
      touched: ['summons'],
      check: c => expect(c.summons).toEqual([wolf]),
    },
    {
      name: 'addSummon (familiar, no list yet)',
      base: noSummons,
      run: s => s.addSummon(owl),
      touched: ['summons'],
      check: c => expect(c.summons).toEqual([owl]),
    },
    {
      name: 'removeSummon',
      run: s => s.removeSummon('owl'),
      touched: ['summons'],
      check: c => expect(c.summons!.map(x => x.id)).toEqual(['wolf']),
    },
    {
      name: 'removeSummon (no list yet)',
      base: noSummons,
      run: s => s.removeSummon('owl'),
      touched: ['summons'],
      check: c => expect(c.summons).toEqual([]),
    },
    {
      name: 'damageSummon (temp HP absorbs part)',
      run: s => s.damageSummon('wolf', 5),
      touched: ['summons'],
      check: (c, before) => {
        expect(wolfOf(c)).toMatchObject({ currentHp: 6, tempHp: 0 });
        expect(wolfOf(c).conditions).toBe(wolfOf(before).conditions);
        expect(c.summons![0]).toBe(before.summons![0]);
      },
    },
    {
      name: 'damageSummon (temp HP absorbs all)',
      run: s => s.damageSummon('wolf', 2),
      touched: ['summons'],
      check: c => expect(wolfOf(c)).toMatchObject({ currentHp: 8, tempHp: 1 }),
    },
    {
      name: 'damageSummon (floored at 0)',
      run: s => s.damageSummon('wolf', 50),
      touched: ['summons'],
      check: c => expect(wolfOf(c)).toMatchObject({ currentHp: 0, tempHp: 0 }),
    },
    {
      name: 'damageSummon (unknown id still writes)',
      run: s => s.damageSummon('missing', 2),
      touched: ['summons'],
      check: (c, before) =>
        c.summons!.forEach((x, i) => expect(x).toBe(before.summons![i])),
    },
    {
      name: 'healSummon',
      run: s => s.healSummon('wolf', 2),
      touched: ['summons'],
      check: (c, before) => {
        expect(wolfOf(c)).toMatchObject({ currentHp: 10, tempHp: 3 });
        expect(c.summons![0]).toBe(before.summons![0]);
      },
    },
    {
      name: 'healSummon (capped at max)',
      run: s => s.healSummon('wolf', 20),
      touched: ['summons'],
      check: c => expect(wolfOf(c).currentHp).toBe(11),
    },
    {
      name: 'addSummonTempHp',
      run: s => s.addSummonTempHp('wolf', 5),
      touched: ['summons'],
      check: c => expect(wolfOf(c).tempHp).toBe(5),
    },
    {
      name: 'addSummonTempHp (lower keeps current)',
      run: s => s.addSummonTempHp('wolf', 1),
      touched: ['summons'],
      check: (c, before) => {
        expect(wolfOf(c).tempHp).toBe(3);
        expect(c.summons![1]).not.toBe(before.summons![1]);
      },
    },
    {
      name: 'addSummonCondition',
      run: s => s.addSummonCondition('wolf', { id: 'prone', name: 'Prone' }),
      touched: ['summons'],
      check: c =>
        expect(wolfOf(c).conditions.map(x => x.id)).toEqual([
          'charmed',
          'prone',
        ]),
    },
    {
      name: 'removeSummonCondition',
      run: s => s.removeSummonCondition('wolf', 'charmed'),
      touched: ['summons'],
      check: (c, before) => {
        expect(wolfOf(c).conditions).toEqual([]);
        expect(c.summons![0]).toBe(before.summons![0]);
      },
    },
    {
      name: 'removeSummonCondition (unknown condition still writes)',
      run: s => s.removeSummonCondition('wolf', 'missing'),
      touched: ['summons'],
      check: c => expect(wolfOf(c).conditions).toEqual([charmed]),
    },
  ],
  []
);

describeMutateActions(
  'saved creature actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addSavedCreature',
      run: s => s.addSavedCreature(creature('wolf')),
      touched: ['savedCreatures'],
      check: (c, before) => {
        expect(c.savedCreatures!.map(x => x.id)).toEqual([
          'bear',
          'hawk',
          'wolf',
        ]);
        expect(c.savedCreatures![0]).toBe(before.savedCreatures![0]);
      },
    },
    {
      name: 'addSavedCreature (no list yet)',
      base: noSavedCreatures,
      run: s => s.addSavedCreature(creature('wolf')),
      touched: ['savedCreatures'],
      check: c => expect(c.savedCreatures!.map(x => x.id)).toEqual(['wolf']),
    },
    {
      name: 'updateSavedCreature',
      run: s => s.updateSavedCreature('hawk', { name: 'Giant Hawk' }),
      touched: ['savedCreatures'],
      check: (c, before) => {
        expect(c.savedCreatures![1].name).toBe('Giant Hawk');
        expect(c.savedCreatures![1].updatedAt).not.toBe(OLD);
        expect(c.savedCreatures![0]).toBe(before.savedCreatures![0]);
      },
    },
    {
      name: 'updateSavedCreature (no list yet)',
      base: noSavedCreatures,
      run: s => s.updateSavedCreature('hawk', { name: 'Giant Hawk' }),
      touched: ['savedCreatures'],
      check: c => expect(c.savedCreatures).toEqual([]),
    },
    {
      name: 'removeSavedCreature',
      run: s => s.removeSavedCreature('bear'),
      touched: ['savedCreatures'],
      check: c => expect(c.savedCreatures!.map(x => x.id)).toEqual(['hawk']),
    },
  ],
  []
);
