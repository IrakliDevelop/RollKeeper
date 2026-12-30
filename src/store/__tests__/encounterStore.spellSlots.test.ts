// Spell slot spend/restore and totals through the store.
import { describe, it, expect } from 'vitest';
import type { MonsterSpellcasting } from '@/types/encounter';
import {
  ENC,
  ENT,
  current,
  encounters,
  entity,
  seed,
  store,
} from './encounterStore.rules.harness';

const spellcasting = (
  slots: MonsterSpellcasting['slots']
): MonsterSpellcasting => ({
  ability: 'Wisdom',
  dc: 14,
  toHit: 6,
  atWill: [],
  perDay: {},
  slots,
  usedSpells: {},
});

describe('encounterStore spell slots', () => {
  it('spends and restores one slot, clamped to 0…max', () => {
    seed(entity({ spellcasting: spellcasting({ '1': { max: 2, used: 0 } }) }));
    store().adjustEntitySpellSlot(ENC, ENT, 1, 1);
    store().adjustEntitySpellSlot(ENC, ENT, 1, 1);
    store().adjustEntitySpellSlot(ENC, ENT, 1, 1);
    expect(current().spellcasting?.slots?.['1']).toEqual({ max: 2, used: 2 });
    store().adjustEntitySpellSlot(ENC, ENT, 1, -1);
    expect(current().spellcasting?.slots?.['1']).toEqual({ max: 2, used: 1 });
  });

  it('sets a level total, creating and removing levels', () => {
    seed(entity({ spellcasting: spellcasting(undefined) }));
    store().setEntitySpellSlotMax(ENC, ENT, 3, 2);
    expect(current().spellcasting?.slots).toEqual({ '3': { max: 2, used: 0 } });
    store().adjustEntitySpellSlot(ENC, ENT, 3, 2);
    store().setEntitySpellSlotMax(ENC, ENT, 3, 1);
    expect(current().spellcasting?.slots?.['3']).toEqual({ max: 1, used: 1 });
    store().setEntitySpellSlotMax(ENC, ENT, 3, 0);
    expect(current().spellcasting?.slots).toBeUndefined();
  });

  it('leaves the encounters array untouched when refused', () => {
    seed(entity({ spellcasting: spellcasting({ '1': { max: 1, used: 1 } }) }));
    const before = encounters();
    store().adjustEntitySpellSlot(ENC, ENT, 1, 1);
    store().adjustEntitySpellSlot(ENC, ENT, 5, -1);
    store().setEntitySpellSlotMax(ENC, ENT, 12, 1);
    store().setEntitySpellSlotMax(ENC, 'missing', 1, 3);
    expect(encounters()).toBe(before);
  });

  it('casts a spell with the lowest slot left at or above its level', () => {
    seed(
      entity({
        spellcasting: spellcasting({
          '3': { max: 1, used: 0 },
          '5': { max: 1, used: 0 },
        }),
      })
    );
    const cast = { kind: 'slot' as const, spellName: 'fireball', level: 3 };
    store().castEntitySpell(ENC, ENT, cast);
    expect(current().spellcasting?.slots?.['3']).toEqual({ max: 1, used: 1 });
    store().castEntitySpell(ENC, ENT, cast);
    expect(current().spellcasting?.slots?.['5']).toEqual({ max: 1, used: 1 });
    const before = encounters();
    store().castEntitySpell(ENC, ENT, cast);
    expect(encounters()).toBe(before);
  });

  it('spends per-day uses and refuses past the limit', () => {
    seed(
      entity({
        spellcasting: {
          ...spellcasting(undefined),
          perDay: { '1': ['darkness'] },
        },
      })
    );
    const cast = { kind: 'perDay' as const, spellName: 'darkness' };
    store().castEntitySpell(ENC, ENT, cast);
    expect(current().spellcasting?.usedSpells).toEqual({ darkness: 1 });
    const before = encounters();
    store().castEntitySpell(ENC, ENT, cast);
    expect(encounters()).toBe(before);
  });

  it('restores a per-day use and refuses at zero', () => {
    seed(
      entity({
        spellcasting: {
          ...spellcasting(undefined),
          perDay: { '2': ['darkness'] },
          usedSpells: { darkness: 1 },
        },
      })
    );
    store().restoreEntitySpellUse(ENC, ENT, 'darkness');
    expect(current().spellcasting?.usedSpells).toEqual({});
    const before = encounters();
    store().restoreEntitySpellUse(ENC, ENT, 'darkness');
    expect(encounters()).toBe(before);
  });
});
