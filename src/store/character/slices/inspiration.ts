// Heroic inspiration actions of the character store.
import type { CharacterSlice } from '@/store/character/types';

export const createInspirationSlice: CharacterSlice<
  | 'updateHeroicInspiration'
  | 'addHeroicInspiration'
  | 'setStackableInspiration'
  | 'useHeroicInspiration'
  | 'resetHeroicInspiration'
> = (set, get, mutate) => ({
  // Heroic inspiration management actions
  updateHeroicInspiration: updates => {
    mutate(character => {
      const merged = {
        ...character.heroicInspiration,
        ...updates,
      };
      const stackable = character.stackableInspiration ?? false;
      if (!stackable) {
        merged.count = Math.min(merged.count, 1);
      }
      return { ...character, heroicInspiration: merged };
    });
  },

  addHeroicInspiration: (amount = 1) => {
    mutate(character => {
      const current = character.heroicInspiration.count;
      const stackable = character.stackableInspiration ?? false;
      const userMax = character.heroicInspiration.maxCount;
      // Classic rules cap at 1; stacking respects the optional user max.
      const hardMax = stackable ? userMax : 1;
      const target = current + amount;
      const newCount = hardMax != null ? Math.min(target, hardMax) : target;

      return {
        ...character,
        heroicInspiration: {
          ...character.heroicInspiration,
          count: Math.max(0, newCount),
        },
      };
    });
  },

  setStackableInspiration: enabled => {
    mutate(character => {
      const insp = character.heroicInspiration;
      const count = enabled ? insp.count : Math.min(insp.count, 1);
      return {
        ...character,
        stackableInspiration: enabled,
        heroicInspiration: { ...insp, count },
      };
    });
  },

  useHeroicInspiration: () => {
    mutate(character => ({
      ...character,
      heroicInspiration: {
        ...character.heroicInspiration,
        count: Math.max(0, character.heroicInspiration.count - 1),
      },
    }));
  },

  resetHeroicInspiration: () => {
    mutate(character => ({
      ...character,
      heroicInspiration: {
        ...character.heroicInspiration,
        count: 0,
      },
    }));
  },
});
