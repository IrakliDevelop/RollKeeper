// Hit dice actions of the character store.
import type { CharacterSlice } from '@/store/character/types';

// resetHalfHitDice is on the store object but not on the CharacterStore
// interface (pre-existing), so it is typed here as an extra action.
type HitDiceSlice = CharacterSlice<
  'useHitDie' | 'restoreHitDice' | 'resetAllHitDice',
  { resetHalfHitDice: () => void }
>;

export const createHitDiceSlice: HitDiceSlice = (set, get, mutate) => ({
  useHitDie: (dieType, count = 1) => {
    mutate(character => {
      const hitDicePools = { ...character.hitDicePools };

      if (hitDicePools[dieType]) {
        const pool = hitDicePools[dieType];
        const actualCount = Math.min(count, pool.max - pool.used);

        if (actualCount > 0) {
          hitDicePools[dieType] = {
            ...pool,
            used: pool.used + actualCount,
          };
        }
      }

      return {
        ...character,
        hitDicePools,
      };
    });
  },

  restoreHitDice: (dieType, count = 1) => {
    mutate(character => {
      const hitDicePools = { ...character.hitDicePools };

      if (hitDicePools[dieType]) {
        const pool = hitDicePools[dieType];
        const actualCount = Math.min(count, pool.used);

        if (actualCount > 0) {
          hitDicePools[dieType] = {
            ...pool,
            used: pool.used - actualCount,
          };
        }
      }

      return {
        ...character,
        hitDicePools,
      };
    });
  },

  resetAllHitDice: () => {
    mutate(character => {
      const hitDicePools = { ...character.hitDicePools };

      // Reset all hit dice pools to 0 used
      Object.keys(hitDicePools).forEach(dieType => {
        hitDicePools[dieType] = {
          ...hitDicePools[dieType],
          used: 0,
        };
      });

      return {
        ...character,
        hitDicePools,
      };
    });
  },

  resetHalfHitDice: () => {
    mutate(character => {
      const hitDicePools = { ...character.hitDicePools };

      // Restore half of used hit dice (rounded down)
      Object.keys(hitDicePools).forEach(dieType => {
        const pool = hitDicePools[dieType];
        const restoreCount = Math.floor(pool.used / 2);

        hitDicePools[dieType] = {
          ...pool,
          used: pool.used - restoreCount,
        };
      });

      return {
        ...character,
        hitDicePools,
      };
    });
  },
});
