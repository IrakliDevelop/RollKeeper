// Initiative, reaction and Armor Class actions of the character store.
import { calculateModifier } from '@/utils/calculations';
import type { CharacterSlice } from '@/store/character/types';

export const createCombatStatsSlice: CharacterSlice<
  | 'updateInitiative'
  | 'resetInitiativeToDefault'
  | 'toggleReaction'
  | 'resetReaction'
  | 'updateTempArmorClass'
  | 'toggleShield'
  | 'setShieldEquipped'
  | 'setTempACActive'
  | 'updateShieldBonus'
> = (set, get, mutate) => ({
  updateInitiative: (value, isOverride) => {
    mutate(character => ({
      ...character,
      initiative: {
        value,
        isOverridden: isOverride,
      },
    }));
  },

  resetInitiativeToDefault: () => {
    mutate(character => ({
      ...character,
      initiative: {
        value: calculateModifier(character.abilities.dexterity),
        isOverridden: false,
      },
    }));
  },

  // Reaction management actions
  toggleReaction: () => {
    mutate(character => ({
      ...character,
      reaction: {
        hasUsedReaction: !character.reaction.hasUsedReaction,
      },
    }));
  },

  resetReaction: () => {
    mutate(character => ({
      ...character,
      reaction: {
        hasUsedReaction: false,
      },
    }));
  },

  // Armor Class management
  updateTempArmorClass: tempAC => {
    mutate(character => ({
      ...character,
      tempArmorClass: tempAC,
    }));
  },

  toggleShield: () => {
    mutate(character => ({
      ...character,
      isWearingShield: !character.isWearingShield,
    }));
  },

  setShieldEquipped: equipped =>
    mutate(character => {
      if (character.isWearingShield === equipped) return character;
      return { ...character, isWearingShield: equipped };
    }),

  setTempACActive: active =>
    mutate(character => {
      if (character.isTempACActive === active) return character;
      return { ...character, isTempACActive: active };
    }),

  updateShieldBonus: bonus => {
    mutate(character => ({
      ...character,
      shieldBonus: bonus,
    }));
  },
});
