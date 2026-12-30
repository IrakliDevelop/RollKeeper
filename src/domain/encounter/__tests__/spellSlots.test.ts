import { describe, expect, it } from 'vitest';

import {
  adjustSpellSlot,
  nextOpenSlotLevel,
  setSpellSlotMax,
} from '@/domain/encounter/spellSlots';
import type { EncounterEntity, MonsterSpellcasting } from '@/types/encounter';
import { makeEntity } from './fixtures';

function caster(slots?: MonsterSpellcasting['slots']): EncounterEntity {
  return makeEntity({
    spellcasting: {
      ability: 'Intelligence',
      dc: 13,
      toHit: 5,
      atWill: [],
      perDay: {},
      slots,
      usedSpells: {},
    },
  });
}

describe('adjustSpellSlot', () => {
  it.each([
    { used: 0, delta: 1, after: 1 },
    { used: 2, delta: 1, after: 3 },
    { used: 3, delta: 1, after: 3 },
    { used: 2, delta: -1, after: 1 },
    { used: 0, delta: -1, after: 0 },
    { used: 1, delta: 5, after: 3 },
  ])('used $used, delta $delta → used $after', ({ used, delta, after }) => {
    const result = adjustSpellSlot(caster({ '1': { max: 3, used } }), 1, delta);
    expect(result.spellcasting?.slots?.['1']).toEqual({ max: 3, used: after });
  });

  it('returns the same entity when nothing changes', () => {
    const full = caster({ '1': { max: 2, used: 2 } });
    expect(adjustSpellSlot(full, 1, 1)).toBe(full);
    expect(adjustSpellSlot(full, 2, -1)).toBe(full);
    expect(adjustSpellSlot(full, 1, 0)).toBe(full);
    expect(adjustSpellSlot(full, 1, NaN)).toBe(full);
    const noCaster = makeEntity();
    expect(adjustSpellSlot(noCaster, 1, 1)).toBe(noCaster);
  });

  it('leaves other levels and spellcasting fields alone', () => {
    const before = caster({
      '1': { max: 4, used: 1 },
      '2': { max: 3, used: 0 },
    });
    const after = adjustSpellSlot(before, 2, 1);
    expect(after.spellcasting?.slots?.['1']).toBe(
      before.spellcasting?.slots?.['1']
    );
    expect(after.spellcasting?.dc).toBe(13);
    expect(before.spellcasting?.slots?.['2']?.used).toBe(0);
  });
});

describe('setSpellSlotMax', () => {
  it('raises a total and keeps spent slots', () => {
    const after = setSpellSlotMax(caster({ '3': { max: 2, used: 2 } }), 3, 3);
    expect(after.spellcasting?.slots?.['3']).toEqual({ max: 3, used: 2 });
  });

  it('clamps spent slots when the total drops', () => {
    const after = setSpellSlotMax(caster({ '3': { max: 3, used: 3 } }), 3, 1);
    expect(after.spellcasting?.slots?.['3']).toEqual({ max: 1, used: 1 });
  });

  it('creates a level the creature had no slots at', () => {
    const after = setSpellSlotMax(caster(), 2, 1);
    expect(after.spellcasting?.slots).toEqual({ '2': { max: 1, used: 0 } });
  });

  it('removes a level set to 0, and the slots record when it empties', () => {
    const two = caster({ '1': { max: 2, used: 0 }, '2': { max: 1, used: 1 } });
    const one = setSpellSlotMax(two, 2, 0);
    expect(one.spellcasting?.slots).toEqual({ '1': { max: 2, used: 0 } });
    expect(setSpellSlotMax(one, 1, 0).spellcasting?.slots).toBeUndefined();
  });

  it('caps the total at 9 and refuses bad levels', () => {
    const before = caster({ '1': { max: 2, used: 0 } });
    expect(setSpellSlotMax(before, 1, 40).spellcasting?.slots?.['1']?.max).toBe(
      9
    );
    expect(setSpellSlotMax(before, 0, 2)).toBe(before);
    expect(setSpellSlotMax(before, 10, 2)).toBe(before);
    expect(setSpellSlotMax(before, 1.5, 2)).toBe(before);
    expect(setSpellSlotMax(before, 4, 0)).toBe(before);
    expect(setSpellSlotMax(before, 1, 2)).toBe(before);
    const noCaster = makeEntity();
    expect(setSpellSlotMax(noCaster, 1, 2)).toBe(noCaster);
  });
});

describe('nextOpenSlotLevel', () => {
  it('finds the lowest level without slots', () => {
    expect(nextOpenSlotLevel(undefined)).toBe(1);
    expect(
      nextOpenSlotLevel({ '1': { max: 1, used: 0 }, '3': { max: 1, used: 0 } })
    ).toBe(2);
    const full = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [String(i + 1), { max: 1, used: 0 }])
    );
    expect(nextOpenSlotLevel(full)).toBeNull();
  });
});
