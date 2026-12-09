import { describe, expect, it } from 'vitest';

import { makeWarlock, makeWizard } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  MulticlassInfo,
  SpellSlots,
} from '@/types/character';
import type { RuleEnv } from '@/domain/character/env';
import { updateClass, updateLevel } from '@/domain/character/classLevel';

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

// Wizard 5 with three 1st/2nd/3rd-level slots spent in places.
const wizard = (overrides: Partial<CharacterState> = {}): CharacterState =>
  makeWizard({
    classes: [wizardClass(5)],
    level: 5,
    totalLevel: 5,
    experience: 6500,
    hitDicePools: { d6: { max: 5, used: 2 } },
    spellSlots: slots({ 1: [4, 1], 2: [3, 0], 3: [2, 2] }),
    ...overrides,
  });

// Warlock 3: two 2nd-level pact slots, `pactUsed` spent.
const warlock = (pactUsed = 1): CharacterState =>
  makeWarlock({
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

// Fighter 3 / Wizard 2.
const fighterWizard = (): CharacterState =>
  makeWizard({
    classes: [
      {
        className: 'Fighter',
        level: 3,
        isCustom: false,
        spellcaster: 'none',
        hitDie: 10,
      },
      wizardClass(2),
    ],
    level: 5,
    totalLevel: 5,
    experience: 6500,
    hitDicePools: { d10: { max: 3, used: 1 }, d6: { max: 2, used: 2 } },
    spellSlots: slots({ 1: [3, 2] }),
  });

describe('updateClass', () => {
  it('replaces the primary class and keeps its level', () => {
    const before = wizard();
    const after = updateClass(
      before,
      {
        classInfo: {
          name: 'Sorcerer',
          isCustom: false,
          spellcaster: 'full',
          hitDie: 6,
        },
      },
      env
    );

    expect(after.class.name).toBe('Sorcerer');
    expect(after.classes).toEqual([
      { ...wizardClass(5), className: 'Sorcerer' },
    ]);
    expect(after.spellSlots[1]).toEqual({ max: 4, used: 1 });
    expect(after.spellSlots[3]).toEqual({ max: 2, used: 2 });
    expect(after.pactMagic).toBeUndefined();
  });

  it('caps spent slots at the new class maximum', () => {
    const after = updateClass(
      wizard(),
      {
        classInfo: {
          name: 'Paladin',
          isCustom: false,
          spellcaster: 'half',
          hitDie: 10,
        },
      },
      env
    );

    // Paladin 5 = caster level 2: three 1st-level slots, nothing higher.
    expect(after.spellSlots[1]).toEqual({ max: 3, used: 1 });
    expect(after.spellSlots[3]).toEqual({ max: 0, used: 0 });
  });

  it('leaves hit dice pools and total level as they are', () => {
    const before = wizard();
    const after = updateClass(
      before,
      {
        classInfo: {
          name: 'Fighter',
          isCustom: false,
          spellcaster: 'none',
          hitDie: 10,
        },
      },
      env
    );

    expect(after.hitDicePools).toBe(before.hitDicePools);
    expect(after.totalLevel).toBe(5);
  });

  it('keeps spent pact slots when the class stays a warlock', () => {
    const after = updateClass(
      warlock(1),
      {
        classInfo: {
          name: 'Warlock',
          isCustom: true,
          spellcaster: 'warlock',
          hitDie: 8,
        },
      },
      env
    );

    expect(after.pactMagic).toEqual({ slots: { max: 2, used: 1 }, level: 2 });
  });

  it('turns a single-class character into a class list first', () => {
    const before = makeWizard({ level: 4, classes: undefined });
    const after = updateClass(
      before,
      {
        classInfo: {
          name: 'Cleric',
          isCustom: false,
          spellcaster: 'full',
          hitDie: 8,
        },
      },
      env
    );

    expect(after.classes).toEqual([
      {
        className: 'Cleric',
        level: 4,
        isCustom: false,
        spellcaster: 'full',
        hitDie: 8,
      },
    ]);
    expect(after.totalLevel).toBe(4);
    expect(after.hitDicePools).toEqual({ d6: { max: 4, used: 0 } });
  });
});

describe('updateLevel', () => {
  it('sets a single class to the new level', () => {
    const after = updateLevel(wizard(), { level: 7 }, env);

    expect(after.classes?.[0].level).toBe(7);
    expect(after.level).toBe(7);
    expect(after.totalLevel).toBe(7);
    expect(after.hitDicePools).toEqual({ d6: { max: 7, used: 2 } });
    expect(after.spellSlots[4]).toEqual({ max: 1, used: 0 });
    expect(after.spellSlots[1]).toEqual({ max: 4, used: 1 });
  });

  it('clamps the level to 1..20', () => {
    expect(updateLevel(wizard(), { level: 0 }, env).totalLevel).toBe(1);
    expect(updateLevel(wizard(), { level: -3 }, env).level).toBe(1);
    expect(updateLevel(wizard(), { level: 25 }, env).totalLevel).toBe(20);
    expect(updateLevel(wizard(), { level: 25 }, env).classes?.[0].level).toBe(
      20
    );
  });

  it('raises XP to the new level minimum but never lowers it', () => {
    expect(updateLevel(wizard(), { level: 6 }, env).experience).toBe(14000);
    expect(updateLevel(wizard(), { level: 2 }, env).experience).toBe(6500);
    expect(
      updateLevel(wizard({ experience: undefined }), { level: 1 }, env)
        .experience
    ).toBe(0);
  });

  it('caps spent slots and hit dice on a level drop', () => {
    const after = updateLevel(wizard(), { level: 1 }, env);

    expect(after.spellSlots[1]).toEqual({ max: 2, used: 1 });
    expect(after.spellSlots[3]).toEqual({ max: 0, used: 0 });
    expect(after.hitDicePools).toEqual({ d6: { max: 1, used: 1 } });
  });

  it('caps spent pact slots at the new maximum', () => {
    const after = updateLevel(warlock(2), { level: 1 }, env);

    expect(after.pactMagic).toEqual({ slots: { max: 1, used: 1 }, level: 1 });
  });

  it('moves the difference onto the highest-level class of a multiclass character', () => {
    const after = updateLevel(fighterWizard(), { level: 7 }, env);

    expect(after.classes?.map(c => c.level)).toEqual([5, 2]);
    expect(after.totalLevel).toBe(7);
    expect(after.hitDicePools).toEqual({
      d10: { max: 5, used: 1 },
      d6: { max: 2, used: 2 },
    });
  });

  it('keeps the highest class at level 1 and the total at the clamped value', () => {
    const after = updateLevel(fighterWizard(), { level: 1 }, env);

    // Fighter can only drop to 1; total level still reads 1.
    expect(after.classes?.map(c => c.level)).toEqual([1, 2]);
    expect(after.totalLevel).toBe(1);
    expect(after.level).toBe(1);
  });

  it('leaves the class list alone when the total already matches', () => {
    const before = fighterWizard();
    const after = updateLevel(before, { level: 5 }, env);

    expect(after.classes).toEqual(before.classes);
    expect(after.classes).not.toBe(before.classes);
  });
});

describe('class and level rules do not mutate their input', () => {
  it.each([
    [
      'updateClass',
      (c: CharacterState) =>
        updateClass(
          c,
          {
            classInfo: {
              name: 'Warlock',
              isCustom: false,
              spellcaster: 'warlock',
              hitDie: 8,
            },
          },
          env
        ),
    ],
    [
      'updateLevel up',
      (c: CharacterState) => updateLevel(c, { level: 9 }, env),
    ],
    [
      'updateLevel down',
      (c: CharacterState) => updateLevel(c, { level: 1 }, env),
    ],
  ])('%s', (_name, run) => {
    for (const make of [wizard, () => warlock(2), fighterWizard]) {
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
