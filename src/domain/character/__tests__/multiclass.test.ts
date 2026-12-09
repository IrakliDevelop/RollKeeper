import { describe, expect, it } from 'vitest';

import { makeWarlock, makeWizard } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  MulticlassInfo,
  SpellSlots,
} from '@/types/character';
import type { RuleEnv } from '@/domain/character/env';
import {
  addClassLevel,
  getClassDisplayString,
  isMulticlassed,
  removeClassLevel,
  updateClassLevel,
} from '@/domain/character/multiclass';

const env: RuleEnv = {
  now: '2026-01-01T00:00:00.000Z',
  newId: () => 'fixed-id',
};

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

const wizardClass = (level: number): MulticlassInfo => ({
  className: 'Wizard',
  level,
  isCustom: false,
  spellcaster: 'full',
  hitDie: 6,
});

const warlockClass = (level: number): MulticlassInfo => ({
  className: 'Warlock',
  level,
  isCustom: false,
  spellcaster: 'warlock',
  hitDie: 8,
});

// Wizard 5 with some slots and hit dice spent.
const wizard = (): CharacterState =>
  makeWizard({
    classes: [wizardClass(5)],
    level: 5,
    totalLevel: 5,
    hitDicePools: { d6: { max: 5, used: 2 } },
    spellSlots: slots({ 1: [4, 1], 2: [3, 0], 3: [2, 2] }),
  });

// Wizard 2 / Warlock 3 with both pact slots spent.
const wizardWarlock = (): CharacterState =>
  makeWarlock({
    classes: [wizardClass(2), warlockClass(3)],
    level: 5,
    totalLevel: 5,
    hitDicePools: { d6: { max: 2, used: 1 }, d8: { max: 3, used: 3 } },
    spellSlots: slots({ 1: [3, 3] }),
    pactMagic: { slots: { max: 2, used: 2 }, level: 2 },
  });

const addWizard = (character: CharacterState, subclass?: string) =>
  addClassLevel(
    character,
    {
      className: 'Wizard',
      isCustom: false,
      spellcaster: 'full',
      hitDie: 6,
      subclass,
    },
    env
  );

describe('addClassLevel', () => {
  it('levels up an existing class and recomputes what depends on it', () => {
    const after = addWizard(wizard());

    expect(after.classes).toEqual([{ ...wizardClass(6), subclass: undefined }]);
    expect(after.totalLevel).toBe(6);
    expect(after.level).toBe(6);
    expect(after.class).toEqual({
      name: 'Wizard',
      isCustom: false,
      spellcaster: 'full',
      hitDie: 6,
    });
    expect(after.hitDicePools).toEqual({ d6: { max: 6, used: 2 } });
    expect(after.spellSlots[3]).toEqual({ max: 3, used: 2 });
  });

  it('replaces the subclass when one is given and keeps it otherwise', () => {
    const withSchool = addWizard(wizard(), 'Evocation');
    expect(withSchool.classes?.[0].subclass).toBe('Evocation');
    expect(addWizard(withSchool).classes?.[0].subclass).toBe('Evocation');
    expect(addWizard(withSchool, '').classes?.[0].subclass).toBe('Evocation');
  });

  it('adds a new class at level 1', () => {
    const after = addClassLevel(
      wizard(),
      {
        className: 'Fighter',
        isCustom: true,
        spellcaster: 'none',
        hitDie: 10,
        subclass: 'Champion',
      },
      env
    );

    expect(after.classes).toEqual([
      wizardClass(5),
      {
        className: 'Fighter',
        level: 1,
        isCustom: true,
        spellcaster: 'none',
        hitDie: 10,
        subclass: 'Champion',
      },
    ]);
    expect(after.totalLevel).toBe(6);
    expect(after.class.name).toBe('Wizard');
    expect(after.hitDicePools).toEqual({
      d6: { max: 5, used: 2 },
      d10: { max: 1, used: 0 },
    });
    expect(isMulticlassed(after)).toBe(true);
  });

  it('makes the first of two equal-level classes the compatibility class', () => {
    const before = makeWizard({
      classes: [wizardClass(1)],
      level: 1,
      totalLevel: 1,
    });
    const after = addClassLevel(
      before,
      {
        className: 'Fighter',
        isCustom: false,
        spellcaster: 'none',
        hitDie: 10,
      },
      env
    );

    expect(after.class.name).toBe('Wizard');
  });

  it('keeps spent pact slots', () => {
    const after = addClassLevel(
      wizardWarlock(),
      {
        className: 'Warlock',
        isCustom: false,
        spellcaster: 'warlock',
        hitDie: 8,
      },
      env
    );

    expect(after.pactMagic).toEqual({ slots: { max: 2, used: 2 }, level: 2 });
    expect(after.class.name).toBe('Warlock');
  });
});

describe('removeClassLevel', () => {
  it('takes a level off a class', () => {
    const after = removeClassLevel(wizard(), { className: 'Wizard' }, env);

    expect(after.classes?.[0].level).toBe(4);
    expect(after.totalLevel).toBe(4);
    expect(after.hitDicePools).toEqual({ d6: { max: 4, used: 2 } });
    expect(after.spellSlots[3]).toEqual({ max: 0, used: 0 });
    expect(after.spellSlots[1]).toEqual({ max: 4, used: 1 });
  });

  it('drops a class at level 1', () => {
    const before = addWizard(
      makeWarlock({
        classes: [warlockClass(3)],
        level: 3,
        totalLevel: 3,
        hitDicePools: { d8: { max: 3, used: 1 } },
      })
    );
    const after = removeClassLevel(before, { className: 'Wizard' }, env);

    expect(after.classes).toEqual([warlockClass(3)]);
    expect(after.hitDicePools).toEqual({ d8: { max: 3, used: 1 } });
    expect(isMulticlassed(after)).toBe(false);
  });

  it('recomputes pact magic fresh, without the spent slots', () => {
    const after = removeClassLevel(
      wizardWarlock(),
      { className: 'Wizard' },
      env
    );

    expect(after.pactMagic).toEqual({ slots: { max: 2, used: 0 }, level: 2 });
  });

  it('returns the same character when the class is missing', () => {
    const before = wizard();
    expect(removeClassLevel(before, { className: 'Bard' }, env)).toBe(before);
  });

  it('returns the same character when removing the last level of the only class', () => {
    const before = makeWizard({
      classes: [wizardClass(1)],
      level: 1,
      totalLevel: 1,
    });
    expect(removeClassLevel(before, { className: 'Wizard' }, env)).toBe(before);
  });
});

describe('updateClassLevel', () => {
  it('sets one class level in a multiclass character', () => {
    const after = updateClassLevel(
      wizardWarlock(),
      { className: 'Wizard', newLevel: 6 },
      env
    );

    expect(after.classes?.map(c => c.level)).toEqual([6, 3]);
    expect(after.totalLevel).toBe(9);
    expect(after.class.name).toBe('Wizard');
    expect(after.hitDicePools).toEqual({
      d6: { max: 6, used: 1 },
      d8: { max: 3, used: 3 },
    });
    expect(after.spellSlots[1]).toEqual({ max: 4, used: 3 });
  });

  it('clamps the level to 1..20', () => {
    const before = wizard();
    expect(
      updateClassLevel(before, { className: 'Wizard', newLevel: 0 }, env)
        .classes?.[0].level
    ).toBe(1);
    expect(
      updateClassLevel(before, { className: 'Wizard', newLevel: 30 }, env)
        .totalLevel
    ).toBe(20);
  });

  it('caps spent pact slots at the new maximum', () => {
    const after = updateClassLevel(
      wizardWarlock(),
      { className: 'Warlock', newLevel: 1 },
      env
    );

    expect(after.pactMagic).toEqual({ slots: { max: 1, used: 1 }, level: 1 });
    expect(after.hitDicePools?.d8).toEqual({ max: 1, used: 1 });
  });

  it('does not raise XP', () => {
    const before = { ...wizard(), experience: 0 };
    expect(
      updateClassLevel(before, { className: 'Wizard', newLevel: 10 }, env)
        .experience
    ).toBe(0);
  });

  it('returns the same character when the class is missing', () => {
    const before = wizard();
    expect(
      updateClassLevel(before, { className: 'Bard', newLevel: 3 }, env)
    ).toBe(before);
  });
});

describe('multiclass rules do not mutate their input', () => {
  it.each([
    ['addClassLevel', (c: CharacterState) => addWizard(c, 'Evocation')],
    [
      'removeClassLevel',
      (c: CharacterState) => removeClassLevel(c, { className: 'Wizard' }, env),
    ],
    [
      'updateClassLevel',
      (c: CharacterState) =>
        updateClassLevel(c, { className: 'Wizard', newLevel: 1 }, env),
    ],
  ])('%s', (_name, run) => {
    for (const make of [wizard, wizardWarlock]) {
      const before = make();
      const snapshot = structuredClone(before);
      const after = run(before);

      expect(before).toEqual(snapshot);
      expect(after).not.toBe(before);
      // Max HP is not touched by class or level changes.
      expect(after.hitPoints).toBe(before.hitPoints);
    }
  });
});

describe('isMulticlassed', () => {
  it('is true only with more than one class', () => {
    expect(isMulticlassed(wizard())).toBe(false);
    expect(isMulticlassed(wizardWarlock())).toBe(true);
    expect(isMulticlassed(makeWizard({ classes: undefined }))).toBe(false);
  });
});

describe('getClassDisplayString', () => {
  it('formats a single-class character without a class list', () => {
    expect(
      getClassDisplayString(makeWizard({ classes: undefined, level: 3 }))
    ).toBe('Wizard 3');
  });

  it('formats one class', () => {
    expect(getClassDisplayString(wizard())).toBe('Wizard 5');
  });

  it('lists multiple classes highest level first with the total', () => {
    expect(getClassDisplayString(wizardWarlock())).toBe(
      'Warlock 3 / Wizard 2 (Level 5)'
    );
  });
});
