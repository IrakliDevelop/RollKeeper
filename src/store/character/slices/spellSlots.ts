// Spell slot and pact magic slot actions of the character store.
import type { SpellSlots } from '@/types/character';
import type { CharacterSlice } from '@/store/character/types';

export const createSpellSlotsSlice: CharacterSlice<
  | 'spendSpellSlot'
  | 'restoreSpellSlot'
  | 'spendPactMagicSlot'
  | 'restorePactMagicSlot'
  | 'resetSpellSlots'
  | 'resetPactMagicSlots'
> = (set, get, mutate) => ({
  spendSpellSlot: (level, amount = 1) =>
    mutate(character => {
      const slot = character.spellSlots[level];
      if (!slot) return character;
      const used = Math.max(0, Math.min(slot.used + amount, slot.max));
      if (used === slot.used) return character;
      return {
        ...character,
        spellSlots: {
          ...character.spellSlots,
          [level]: { ...slot, used },
        },
      };
    }),

  restoreSpellSlot: (level, amount = 1) =>
    mutate(character => {
      const slot = character.spellSlots[level];
      if (!slot) return character;
      const used = Math.max(0, Math.min(slot.used - amount, slot.max));
      if (used === slot.used) return character;
      return {
        ...character,
        spellSlots: {
          ...character.spellSlots,
          [level]: { ...slot, used },
        },
      };
    }),

  spendPactMagicSlot: (amount = 1) =>
    mutate(character => {
      const pact = character.pactMagic;
      if (!pact) return character;
      const used = Math.max(
        0,
        Math.min(pact.slots.used + amount, pact.slots.max)
      );
      if (used === pact.slots.used) return character;
      return {
        ...character,
        pactMagic: { ...pact, slots: { ...pact.slots, used } },
      };
    }),

  restorePactMagicSlot: (amount = 1) =>
    mutate(character => {
      const pact = character.pactMagic;
      if (!pact) return character;
      const used = Math.max(
        0,
        Math.min(pact.slots.used - amount, pact.slots.max)
      );
      if (used === pact.slots.used) return character;
      return {
        ...character,
        pactMagic: { ...pact, slots: { ...pact.slots, used } },
      };
    }),

  resetSpellSlots: () => {
    mutate(character => {
      const resetSlots: SpellSlots = {
        1: { ...character.spellSlots[1], used: 0 },
        2: { ...character.spellSlots[2], used: 0 },
        3: { ...character.spellSlots[3], used: 0 },
        4: { ...character.spellSlots[4], used: 0 },
        5: { ...character.spellSlots[5], used: 0 },
        6: { ...character.spellSlots[6], used: 0 },
        7: { ...character.spellSlots[7], used: 0 },
        8: { ...character.spellSlots[8], used: 0 },
        9: { ...character.spellSlots[9], used: 0 },
      };

      return {
        ...character,
        spellSlots: resetSlots,
      };
    });
  },

  resetPactMagicSlots: () => {
    mutate(character => {
      if (!character.pactMagic) return character;

      return {
        ...character,
        pactMagic: {
          ...character.pactMagic,
          slots: {
            ...character.pactMagic.slots,
            used: 0,
          },
        },
      };
    });
  },
});
